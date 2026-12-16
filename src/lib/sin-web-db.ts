/**
 * Tickets Sin web (rediseño v2, 12/12/2026). SOLO SERVIDOR.
 *
 * Toda escritura pasa por las funciones de la migración
 * `20261212000000_crm_v2.sql` (versión optimista, historial y toque en
 * `interacciones` en la misma transacción). Aquí no hay UPDATE a mano.
 */

import { consulta } from './db'
import {
  ETIQUETA_PLATAFORMA,
  INFO_SW,
  PUNTOS_SEGUIMIENTO,
  diaCorto,
  diaMadrid,
  diasEntre,
  horaMadrid,
  proximoSeguimiento,
  type Plataforma,
} from './sin-web'

export type FilaSw = {
  id: number
  leadKey: string
  etapa: string
  abierto: boolean
  version: number
  nombre: string
  ciudad: string | null
  nicho: string | null
  telefono: string | null
  telefonoE164: string | null
  nota: number | null
  resenas: number | null
  videollamadaAt: string | null
  plataforma: Plataforma | null
  enlace: string | null
  confirmadoAt: string | null
  recordatorioAt: string | null
  noVino: number
  ofertaAlta: number | null
  ofertaCuota: number | null
  ofertaNotas: string | null
  ofertaCanal: 'whatsapp' | 'email' | null
  ofertaEnviadaAt: string | null
  seguimientos: number
  ultimoSeguimientoAt: string | null
  motivoPerdida: string | null
  pausaHasta: string | null
  clienteAlta: number | null
  clienteCuota: number | null
  clienteInicio: string | null
  cerradoAt: string | null
  creadoAt: string
  /** Cuándo entró en la etapa actual. */
  etapaDesde: string
  /** Quién hizo el último movimiento: Ysst, Claude o Sistema. */
  actor: string
  /** Lo que se pinta en la tarjeta (calculado aquí para que servidor y cliente coincidan). */
  tarjeta: {
    siguiente: string | null
    punto: 'si' | 'ojo' | 'no' | null
    sinPaso: boolean
    claude: { texto: string; clase: string } | null
    dias: string
    estancado: boolean
  }
}

const iso = (v: unknown): string | null => (v == null ? null : new Date(v as string | Date).toISOString())
const num = (v: unknown): number | null => (v == null ? null : Number(v))

const SELECT = `
  SELECT t.*, l.title, COALESCE(l.ciudad_real, l.ciudad) AS ciudad, l.nicho,
         -- Robinson (14/12/2026): sin teléfono, no hay botón de llamar.
         CASE WHEN EXISTS (SELECT 1 FROM robinson_consultas c WHERE c.lead_key = l.lead_key AND c.figura) THEN NULL ELSE l.phone END AS phone,
         CASE WHEN EXISTS (SELECT 1 FROM robinson_consultas c WHERE c.lead_key = l.lead_key AND c.figura) THEN NULL ELSE l.phone_normalizado END AS phone_normalizado,
         l.review_rating, l.review_count,
         (SELECT jsonb_build_object('fecha', e.fecha, 'actor', e.actor) FROM ticket_eventos e
           WHERE e.ticket_id = t.id AND e.a = t.etapa AND e.de IS DISTINCT FROM e.a
           ORDER BY e.fecha DESC, e.id DESC LIMIT 1) AS entrada,
         (SELECT e.actor FROM ticket_eventos e WHERE e.ticket_id = t.id ORDER BY e.fecha DESC, e.id DESC LIMIT 1) AS ultimo_actor
    FROM tickets t JOIN leads l ON l.lead_key = t.lead_key
   WHERE t.pipeline = 'sin_web'`

function actorVisible(a: string | null): string {
  if (!a) return 'Ysst'
  if (a.startsWith('claude')) return 'Claude'
  return a === 'sistema' ? 'Sistema' : 'Ysst'
}

function tarjeta(f: Omit<FilaSw, 'tarjeta'>, hoy: string): FilaSw['tarjeta'] {
  const dias = diasEntre(diaMadrid(f.etapaDesde), hoy)
  let siguiente: string | null = null
  let punto: FilaSw['tarjeta']['punto'] = null
  let claude: FilaSw['tarjeta']['claude'] = null
  switch (f.etapa) {
    case 'interesado':
      siguiente = dias >= 1 ? 'Agendar videollamada · vencido' : 'Agendar videollamada'
      punto = dias >= 1 ? 'no' : 'ojo'
      break
    case 'videollamada_agendada':
    case 'demo_lista':
      if (f.videollamadaAt) {
        const dia = diaMadrid(f.videollamadaAt)
        const d = diasEntre(hoy, dia)
        siguiente = `Videollamada ${d === 0 ? 'hoy' : diaCorto(dia).split(' ')[0]} ${horaMadrid(f.videollamadaAt)}`
        punto = d < 0 ? 'no' : d === 0 ? 'ojo' : 'si'
        if (d < 0) siguiente += ' · pasada'
      }
      if (f.etapa === 'videollamada_agendada') claude = { texto: 'Sin empezar: construir la demo', clase: 'chip' }
      break
    case 'videollamada_hecha':
      siguiente = 'Enviar la oferta hoy'
      punto = dias >= 1 ? 'no' : 'ojo'
      break
    case 'oferta_enviada':
    case 'seguimiento': {
      const prox = proximoSeguimiento(f.ofertaEnviadaAt, f.seguimientos)
      if (prox) {
        const d = diasEntre(hoy, prox)
        const n = `${f.seguimientos + 1}.º`
        siguiente = d <= 0 ? `Seguimiento hoy (${n})` : `Seguimiento (${n}) ${diaCorto(prox)}`
        punto = d < 0 ? 'no' : d === 0 ? 'ojo' : 'si'
      }
      break
    }
  }
  return {
    siguiente,
    punto,
    sinPaso: f.abierto && !siguiente,
    claude,
    dias: dias === 0 ? 'hoy' : `${dias} ${dias === 1 ? 'día' : 'días'}`,
    estancado: punto === 'no',
  }
}

function aFila(r: Record<string, unknown>, hoy: string): FilaSw {
  const entrada = r.entrada as { fecha: string; actor: string } | null
  const base: Omit<FilaSw, 'tarjeta'> = {
    id: Number(r.id),
    leadKey: String(r.lead_key),
    etapa: String(r.etapa),
    abierto: Boolean(r.abierto),
    version: Number(r.version),
    nombre: (r.title as string | null) ?? String(r.lead_key),
    ciudad: (r.ciudad as string | null) ?? null,
    nicho: (r.nicho as string | null) ?? null,
    telefono: (r.phone as string | null) ?? null,
    telefonoE164: (r.phone_normalizado as string | null) ?? null,
    nota: num(r.review_rating),
    resenas: num(r.review_count),
    videollamadaAt: iso(r.videollamada_at),
    plataforma: (r.videollamada_plataforma as Plataforma | null) ?? null,
    enlace: (r.videollamada_enlace as string | null) ?? null,
    confirmadoAt: iso(r.confirmado_at),
    recordatorioAt: iso(r.recordatorio_at),
    noVino: Number(r.no_vino ?? 0),
    ofertaAlta: num(r.oferta_alta),
    ofertaCuota: num(r.oferta_cuota),
    ofertaNotas: (r.oferta_notas as string | null) ?? null,
    ofertaCanal: (r.oferta_canal as FilaSw['ofertaCanal']) ?? null,
    ofertaEnviadaAt: iso(r.oferta_enviada_at),
    seguimientos: Number(r.seguimientos ?? 0),
    ultimoSeguimientoAt: iso(r.ultimo_seguimiento_at),
    motivoPerdida: (r.motivo_perdida as string | null) ?? null,
    pausaHasta: r.pausa_hasta ? diaMadrid(r.pausa_hasta as Date) : null,
    clienteAlta: num(r.cliente_alta),
    clienteCuota: num(r.cliente_cuota),
    clienteInicio: r.cliente_inicio ? diaMadrid(r.cliente_inicio as Date) : null,
    cerradoAt: iso(r.cerrado_at),
    creadoAt: iso(r.creado_at)!,
    etapaDesde: iso(entrada?.fecha ?? r.actualizado_at ?? r.creado_at)!,
    actor: actorVisible((r.ultimo_actor as string | null) ?? entrada?.actor ?? null),
  }
  return { ...base, tarjeta: tarjeta(base, hoy) }
}

export async function listarSinWeb(): Promise<FilaSw[]> {
  const hoy = diaMadrid(new Date())
  const filas = await consulta<Record<string, unknown>>(`${SELECT} AND t.abierto ORDER BY t.creado_at`)
  return filas.map((r) => aFila(r, hoy))
}

export async function ticketSinWeb(id: number): Promise<FilaSw | null> {
  const hoy = diaMadrid(new Date())
  const [r] = await consulta<Record<string, unknown>>(`${SELECT} AND t.id = $1`, [id])
  return r ? aFila(r, hoy) : null
}

/** Pipeline de un ticket, para que `/tickets/[id]` elija la página. */
export async function pipelineDeTicket(id: number): Promise<'con_web' | 'sin_web' | null> {
  const [r] = await consulta<{ pipeline: 'con_web' | 'sin_web' }>('SELECT pipeline FROM tickets WHERE id = $1', [id])
  return r?.pipeline ?? null
}

/** Texto del mensaje de confirmación de la videollamada (lienzo «TicketDemo»). */
export function mensajeConfirmacion(nombrePila: string | null, f: FilaSw): string | null {
  if (!f.videollamadaAt || !f.plataforma) return null
  const dia = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Madrid' }).format(
    new Date(f.videollamadaAt),
  )
  const diaSemana = new Intl.DateTimeFormat('es-ES', { weekday: 'long', timeZone: 'Europe/Madrid' }).format(new Date(f.videollamadaAt))
  const plataforma = ETIQUETA_PLATAFORMA[f.plataforma]
  return [
    `Hola${nombrePila ? `, ${nombrePila}` : ''}:`,
    `Te confirmo la videollamada del ${dia.replace(/^(\w+) /, '$1 ')} a las ${horaMadrid(f.videollamadaAt)} por ${plataforma}.${f.enlace ? ' Este es el enlace para entrar:' : ''}`,
    ...(f.enlace ? [f.enlace.replace(/^https?:\/\//, '')] : []),
    `Serán unos 15 minutos. ¡Hasta el ${diaSemana}!`,
    'Andrei',
  ].join('\n')
}

export { PUNTOS_SEGUIMIENTO, INFO_SW }
