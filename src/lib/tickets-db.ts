/**
 * Consultas del kanban de tickets (02/12/2026). SOLO SERVIDOR: usa el pool de
 * `db.ts`. Las piezas puras y los tipos están en `tickets.ts`.
 *
 * Todo cambio de etapa pasa por las funciones de la base
 * (`supabase/migrations/20261202000000_tickets.sql`), que comprueban el
 * movimiento y la versión y escriben el historial en la misma transacción.
 * Aquí no hay ni un UPDATE a mano sobre `tickets`.
 *
 * ⚠️ Excepción a la regla de `db.ts` («sobre `leads` no se escribe»), decidida
 *    por Ysst el 02/12/2026: al cerrar un ticket como «No interesado» o
 *    «Descartado», la función de la base pone `leads.no_llamar = true` e
 *    inserta el toque en `interacciones`. Ese es el único cambio en `leads`, y
 *    lo hace la base, no este archivo.
 *
 * Los errores de las funciones llegan como excepciones de `pg` con SQLSTATE
 * propio (TK001…); las rutas los traducen con `traducirErrorTicket`.
 */

import { consulta, pool } from './db'
import { partesEmail, tieneLineaDeBaja } from './tickets'
import type {
  Actor,
  DetalleTicket,
  Etapa,
  EtapaManual,
  EventoTicket,
  FilaTablero,
  Informe,
  TareaResumen,
  Ticket,
  TipoTarea,
} from './tickets'

// ───────────────────────── Conversión de filas ─────────────────────────

const iso = (v: unknown): string | null => (v == null ? null : new Date(v as string | Date).toISOString())
const num = (v: unknown): number | null => (v == null ? null : Number(v))

type FilaCruda = Record<string, unknown>

function aTicket(f: FilaCruda): Ticket {
  return {
    id: Number(f.id),
    leadKey: String(f.lead_key),
    etapa: f.etapa as Etapa,
    abierto: Boolean(f.abierto),
    creadoAt: iso(f.creado_at)!,
    actualizadoAt: iso(f.actualizado_at)!,
    cerradoAt: iso(f.cerrado_at),
    motivoCierre: (f.motivo_cierre as string | null) ?? null,
    emailEnviadoAt: iso(f.email_enviado_at),
    version: Number(f.version),
    avisoVisto: Boolean(f.aviso_visto),
    emailContacto: (f.email_contacto as string | null) ?? null,
    emailEstado: (f.email_estado as Ticket['emailEstado']) ?? null,
    emailFuente: (f.email_fuente as string | null) ?? null,
    emailActualizadoAt: iso(f.email_actualizado_at),
  }
}

function aTarea(f: FilaCruda | null | undefined): TareaResumen | null {
  if (!f) return null
  return {
    id: Number(f.id),
    tipo: f.tipo as TareaResumen['tipo'],
    estado: f.estado as TareaResumen['estado'],
    tomadaPor: (f.tomada_por as string | null) ?? null,
    tomadaAt: iso(f.tomada_at),
    intentos: Number(f.intentos),
    error: (f.error as string | null) ?? null,
    creadoAt: iso(f.creado_at)!,
  }
}

function aFila(f: FilaCruda): FilaTablero {
  return {
    ...aTicket(f),
    lead: {
      title: (f.title as string | null) ?? null,
      nicho: (f.nicho as string | null) ?? null,
      ciudad: (f.ciudad as string | null) ?? null,
      website: (f.website as string | null) ?? null,
      phone: (f.phone as string | null) ?? null,
      reviewCount: num(f.review_count),
      reviewRating: num(f.review_rating),
    },
    tarea: aTarea(f.tarea as FilaCruda | null),
    informes: (f.informes as FilaTablero['informes'] | null) ?? [],
    ultimoEvento: aUltimoEvento(f.ultimo_evento as FilaCruda | null),
  }
}

function aUltimoEvento(f: FilaCruda | null | undefined): FilaTablero['ultimoEvento'] {
  if (!f) return null
  return { a: f.a as Etapa, actor: String(f.actor), fecha: iso(f.fecha)! }
}

/**
 * Ticket + datos del lead + su última tarea + qué informes tiene. `to_jsonb`
 * en la tarea para traerla en la misma consulta sin una columna por campo.
 */
const SELECT_FILA = `
  SELECT t.*,
         l.title, l.nicho, COALESCE(l.ciudad_real, l.ciudad) AS ciudad, l.website,
         -- Robinson (14/12/2026): sin teléfono, no hay botón de llamar.
         CASE WHEN EXISTS (SELECT 1 FROM robinson_consultas c WHERE c.lead_key = l.lead_key AND c.figura)
              THEN NULL ELSE l.phone END AS phone,
         l.review_count, l.review_rating,
         (SELECT to_jsonb(c) FROM tareas_claude c
           WHERE c.ticket_id = t.id ORDER BY c.id DESC LIMIT 1) AS tarea,
         ARRAY(SELECT DISTINCT i.tipo FROM informes i WHERE i.ticket_id = t.id) AS informes,
         (SELECT jsonb_build_object('a', e.a, 'actor', e.actor, 'fecha', e.fecha) FROM ticket_eventos e
           WHERE e.ticket_id = t.id ORDER BY e.fecha DESC, e.id DESC LIMIT 1) AS ultimo_evento
    FROM tickets t
    JOIN leads l ON l.lead_key = t.lead_key`

// ───────────────────────── Lecturas ─────────────────────────

/**
 * Tablero: tickets abiertos, del más antiguo al más nuevo dentro de cada
 * etapa. Antes, aplica el paso automático a «Llamar» (sin pg_cron: se hace al
 * cargar). `movidos` sirve para el aviso «N tickets pasaron a Llamar».
 */
export async function listarTablero(): Promise<{ movidos: number; tickets: FilaTablero[] }> {
  const movidos = await pasarALlamar()
  const filas = await consulta<FilaCruda>(`${SELECT_FILA} WHERE t.abierto AND t.pipeline = 'con_web' ORDER BY t.actualizado_at, t.id`)
  return { movidos, tickets: filas.map(aFila) }
}

/** Tickets cerrados (cliente, descartado, no interesado), el más reciente primero. */
export async function listarCerrados(): Promise<FilaTablero[]> {
  const filas = await consulta<FilaCruda>(`${SELECT_FILA} WHERE NOT t.abierto AND t.pipeline = 'con_web' ORDER BY t.cerrado_at DESC, t.id DESC`)
  return filas.map(aFila)
}

/** Ticket con historial, todas las versiones de sus informes y sus tareas. null si no existe. */
export async function obtenerTicket(id: number): Promise<DetalleTicket | null> {
  const [fila] = await consulta<FilaCruda>(`${SELECT_FILA} WHERE t.id = $1`, [id])
  if (!fila) return null
  const [eventos, informes, tareas] = await Promise.all([
    consulta<FilaCruda>(
      'SELECT id, de, a, actor, nota, fecha FROM ticket_eventos WHERE ticket_id = $1 ORDER BY fecha, id',
      [id],
    ),
    consulta<FilaCruda>(
      `SELECT id, tipo, version, contenido_md, datos, creado_por, creado_at
         FROM informes WHERE ticket_id = $1 ORDER BY tipo, version DESC`,
      [id],
    ),
    consulta<FilaCruda>('SELECT * FROM tareas_claude WHERE ticket_id = $1 ORDER BY id DESC', [id]),
  ])
  return {
    ...aFila(fila),
    eventos: eventos.map(
      (e): EventoTicket => ({
        id: Number(e.id),
        de: (e.de as Etapa | null) ?? null,
        a: e.a as Etapa,
        actor: String(e.actor),
        nota: (e.nota as string | null) ?? null,
        fecha: iso(e.fecha)!,
      }),
    ),
    informesCompletos: informes.map(
      (i): Informe => ({
        id: Number(i.id),
        tipo: i.tipo as Informe['tipo'],
        version: Number(i.version),
        contenidoMd: String(i.contenido_md),
        datos: i.datos ?? null,
        creadoPor: String(i.creado_por),
        creadoAt: iso(i.creado_at)!,
      }),
    ),
    tareas: tareas.map((t) => aTarea(t)!),
  }
}

/** Ticket abierto de un lead, o null (para la ficha del lead). */
export async function ticketAbiertoDeLead(leadKey: string): Promise<Ticket | null> {
  const [f] = await consulta<FilaCruda>("SELECT * FROM tickets WHERE lead_key = $1 AND abierto AND pipeline = 'con_web'", [leadKey])
  return f ? aTicket(f) : null
}

/**
 * Para el botón «Nuevo» de la ficha: el ticket más reciente del lead (abierto
 * primero; si no, el último cerrado) y si se le puede crear uno. Mismas reglas
 * que `crear_ticket`: con web (`sin_web = false` y `website` no vacío), sin
 * «no llamar» y sin ningún ticket antes (uno cerrado como «Cliente» tampoco
 * deja crear otro). La base vuelve a comprobarlo al crear.
 */
export async function situacionTicketDeLead(
  leadKey: string,
): Promise<{ ticket: Ticket | null; puedeCrear: boolean; noLlamar: boolean }> {
  const [f] = await consulta<FilaCruda>(
    `SELECT l.sin_web, l.website, l.no_llamar,
            (SELECT to_jsonb(t) FROM tickets t
              WHERE t.lead_key = l.lead_key AND t.pipeline = 'con_web' ORDER BY t.abierto DESC, t.id DESC LIMIT 1) AS ticket
       FROM leads l WHERE l.lead_key = $1`,
    [leadKey],
  )
  if (!f) return { ticket: null, puedeCrear: false, noLlamar: false }
  const ticket = f.ticket ? aTicket(f.ticket as FilaCruda) : null
  const noLlamar = Boolean(f.no_llamar)
  const conWeb = f.sin_web === false && typeof f.website === 'string' && f.website.trim() !== ''
  return { ticket, puedeCrear: !ticket && !noLlamar && conWeb, noLlamar }
}

// ───────────────────────── Escrituras (solo por funciones) ─────────────────────────

/** «Nuevo»: ticket + tarea `analizar` pendiente. Rechaza «no llamar», sin web o ya abierto. */
export async function crearTicket(leadKey: string, actor: Actor = 'ysst'): Promise<Ticket> {
  const [f] = await consulta<FilaCruda>('SELECT * FROM crear_ticket($1, $2)', [leadKey, actor])
  return aTicket(f)
}

/** Mueve a mano con la versión que vio la pantalla (conflicto → TK001). Solo etapas manuales. */
export async function moverTicket(
  id: number,
  a: EtapaManual,
  version: number,
  nota: string | null = null,
  actor: Actor = 'ysst',
): Promise<Ticket> {
  const [f] = await consulta<FilaCruda>('SELECT * FROM mover_ticket($1, $2, $3, $4, $5)', [id, a, actor, version, nota])
  return aTicket(f)
}

/**
 * Arrastre del tablero (0003): de cualquier abierta a cualquier otra etapa,
 * con la versión que vio la pantalla. Mismos efectos que un movimiento normal
 * (email_enviado_at, tarea de informe completo, cierres definitivos) y la cola
 * de Claude sigue al ticket. Un cerrado no se reabre (TK002).
 */
export async function moverTicketLibre(
  id: number,
  a: Etapa,
  version: number,
  nota: string | null = null,
  actor: Actor = 'ysst',
): Promise<Ticket> {
  const [f] = await consulta<FilaCruda>('SELECT * FROM mover_ticket_libre($1, $2, $3, $4, $5)', [
    id,
    a,
    actor,
    version,
    nota,
  ])
  return aTicket(f)
}

/** «Marcar como enviado»: web_analizada → email_enviado. */
export async function marcarEmailEnviado(id: number, version: number, actor: Actor = 'ysst'): Promise<Ticket> {
  const [f] = await consulta<FilaCruda>('SELECT * FROM marcar_email_enviado($1, $2, $3)', [id, version, actor])
  return aTicket(f)
}

/** La alerta de «pasó a Llamar» ya se vio. No sube la versión. */
export async function marcarAvisoVisto(id: number): Promise<void> {
  await consulta('SELECT marcar_aviso_visto($1)', [id])
}

/** Email sin respuesta en 2 días laborables → «Llamar». Devuelve cuántos movió. */
export async function pasarALlamar(): Promise<number> {
  const [f] = await consulta<{ n: number }>('SELECT pasar_a_llamar() AS n')
  return Number(f?.n ?? 0)
}

/** Reintento de un análisis fallido o «Construir la web». */
export async function crearTarea(id: number, tipo: TipoTarea): Promise<TareaResumen> {
  const [f] = await consulta<FilaCruda>('SELECT * FROM crear_tarea($1, $2)', [id, tipo])
  return aTarea(f)!
}

/**
 * Email de contacto escrito a mano por Ysst (0005). Queda `sin_consultar`
 * (Robinson se mira otra vez) o `sin_email` si lo deja vacío. No sube la versión.
 */
export async function guardarEmailContacto(id: number, email: string | null): Promise<Ticket> {
  const [f] = await consulta<FilaCruda>(`SELECT * FROM guardar_email_contacto($1, $2, $3, $4, 'ysst')`, [
    id,
    email,
    email ? 'sin_consultar' : 'sin_email',
    'escrito a mano en la app',
  ])
  return aTicket(f)
}

// ───────────────────────── Email editado por Ysst (3/12/2026) ─────────────────────────

/** Última versión del email del ticket, la última de Claude y la etapa del ticket. */
export async function emailParaEditar(id: number): Promise<{
  etapa: Etapa
  ultimo: { version: number; contenidoMd: string; datos: unknown } | null
  versionClaude: number | null
} | null> {
  const [f] = await consulta<FilaCruda>(
    `SELECT t.etapa,
            (SELECT to_jsonb(x) FROM (SELECT version, contenido_md, datos FROM informes
               WHERE ticket_id = t.id AND tipo = 'email' ORDER BY version DESC LIMIT 1) x) AS ultimo,
            (SELECT max(version) FROM informes
              WHERE ticket_id = t.id AND tipo = 'email' AND creado_por LIKE 'claude:%') AS version_claude
       FROM tickets t WHERE t.id = $1`,
    [id],
  )
  if (!f) return null
  const u = f.ultimo as { version: number; contenido_md: string; datos: unknown } | null
  return {
    etapa: f.etapa as Etapa,
    ultimo: u ? { version: Number(u.version), contenidoMd: String(u.contenido_md), datos: u.datos ?? null } : null,
    versionClaude: f.version_claude == null ? null : Number(f.version_claude),
  }
}

/**
 * Guarda la versión de Ysst como informe `email` nuevo (autor `ysst`) con
 * `guardar_informe`, que ya rechaza tickets cerrados y leads «no llamar».
 * `datos` deja el rastro para `/analizar-web`: de qué versión partió, cuál era
 * la última de Claude, la nota y la etapa en la que se editó.
 */
export async function guardarEmailEditado(
  id: number,
  md: string,
  datos: { asunto: string; editado_de: number; original_claude: number | null; nota: string | null; etapa: Etapa },
): Promise<Informe> {
  const [i] = await consulta<FilaCruda>(
    `SELECT id, tipo, version, contenido_md, datos, creado_por, creado_at
       FROM guardar_informe($1, 'email', $2, $3::jsonb, 'ysst')`,
    [id, md, JSON.stringify({ ...datos, autor: 'ysst' })],
  )
  return {
    id: Number(i.id),
    tipo: 'email',
    version: Number(i.version),
    contenidoMd: String(i.contenido_md),
    datos: i.datos ?? null,
    creadoPor: String(i.creado_por),
    creadoAt: iso(i.creado_at)!,
  }
}

// ───────────────────────── Enviar el email desde la app (8/12/2026) ─────────────────────────

/** Error de una comprobación antes de enviar: nada salió. */
export class EnvioRechazado extends Error {
  readonly status: number
  readonly recargar: boolean
  constructor(message: string, status: number, recargar = false) {
    super(message)
    this.status = status
    this.recargar = recargar
  }
}

/** Zoho lo envió, pero el ticket no se pudo mover. Hay que pulsar «Marcar como enviado». */
export class EnviadoSinMarcar extends Error {}

/**
 * «Enviar»: comprueba, envía por Zoho y mueve el ticket, todo con la fila del
 * ticket bloqueada (`FOR UPDATE NOWAIT`). Así un doble clic u otra pestaña no
 * pueden enviar el mismo email dos veces: la segunda petición encuentra la
 * fila ocupada y se rechaza sin enviar.
 *
 *   · Falla algo antes de Zoho, o Zoho no lo envía → ROLLBACK: nada cambia.
 *   · Zoho lo envía y falla el movimiento → `EnviadoSinMarcar`.
 *
 * `versionEmail` es la versión del borrador que Ysst tenía en pantalla: se
 * envía exactamente esa o ninguna. `robinson` = Ysst marcó «comprobado en la
 * Lista Robinson»; se guarda como estado `apto` del email.
 */
export async function enviarEmailDelTicket(
  id: number,
  p: { version: number; versionEmail: number; robinson: boolean },
  enviar: (e: { para: string; asunto: string; cuerpo: string }) => Promise<string | null>,
): Promise<Ticket> {
  const cliente = await pool.connect()
  let enviado = false
  try {
    await cliente.query('BEGIN')
    const { rows } = await cliente.query<FilaCruda>(
      `SELECT t.*, public.lead_no_llamar(t.lead_key) AS no_llamar,
              (SELECT to_jsonb(x) FROM (SELECT version, contenido_md, datos FROM informes
                 WHERE ticket_id = t.id AND tipo = 'email' ORDER BY version DESC LIMIT 1) x) AS ultimo
         FROM tickets t WHERE t.id = $1 FOR UPDATE OF t NOWAIT`,
      [id],
    )
    const f = rows[0]
    if (!f) throw new EnvioRechazado('El ticket no existe.', 404)
    const t = aTicket(f)
    if (t.version !== p.version)
      throw new EnvioRechazado('Este ticket ha cambiado desde que lo abriste. Se recarga la pantalla.', 409, true)
    if (!t.abierto || t.etapa !== 'web_analizada')
      throw new EnvioRechazado('Solo se envía el email con el ticket en «Web analizada».', 422, true)
    if (f.no_llamar) throw new EnvioRechazado('Este lead está marcado como «no llamar»: no se le escribe.', 422)
    if (!t.emailContacto) throw new EnvioRechazado('El ticket no tiene email de contacto. Añádelo arriba.', 422)
    if (t.emailEstado === 'en_robinson')
      throw new EnvioRechazado('Este email está en la Lista Robinson: no se le escribe.', 422)
    if (t.emailEstado !== 'apto' && !p.robinson)
      throw new EnvioRechazado('Marca que has comprobado el email en la Lista Robinson.', 400)

    const u = f.ultimo as { version: number; contenido_md: string; datos: unknown } | null
    if (!u) throw new EnvioRechazado('Este ticket no tiene borrador de email.', 422)
    if (Number(u.version) !== p.versionEmail)
      throw new EnvioRechazado('Hay una versión más nueva del email. Se recarga la pantalla.', 409, true)
    const { asunto, cuerpo } = partesEmail({ contenidoMd: String(u.contenido_md), datos: u.datos ?? null })
    if (!asunto?.trim()) throw new EnvioRechazado('El email no tiene asunto. Edítalo y añádelo.', 422)
    if (!tieneLineaDeBaja(cuerpo))
      throw new EnvioRechazado('Falta la línea de baja («Si no te interesa, contesta «no»…»). Edítalo y añádela.', 422)

    const robinsonAhora = t.emailEstado !== 'apto'
    if (robinsonAhora)
      await cliente.query(`SELECT 1 FROM guardar_email_contacto($1, $2, 'apto', $3, 'ysst')`, [
        id,
        t.emailContacto,
        t.emailFuente,
      ])

    const idZoho = await enviar({ para: t.emailContacto, asunto: asunto.trim(), cuerpo })
    enviado = true

    const nota = [
      `Enviado desde la app a ${t.emailContacto} (email v${u.version})`,
      robinsonAhora ? 'Lista Robinson comprobada por Ysst' : null,
      idZoho ? `Zoho ${idZoho}` : null,
    ]
      .filter(Boolean)
      .join(' · ')
    const { rows: movido } = await cliente.query<FilaCruda>(
      'SELECT * FROM registrar_email_enviado($1, $2, $3, $4)',
      [id, p.version, 'ysst', nota],
    )
    await cliente.query('COMMIT')
    return aTicket(movido[0])
  } catch (e) {
    await cliente.query('ROLLBACK').catch(() => {})
    if (enviado) {
      console.error('[tickets] enviado pero sin marcar:', e)
      throw new EnviadoSinMarcar('El email SÍ se envió, pero el ticket no se movió. Pulsa «Marcar como enviado».')
    }
    throw e
  } finally {
    cliente.release()
  }
}
