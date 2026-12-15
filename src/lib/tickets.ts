/**
 * Kanban de tickets para leads CON web (02/12/2026). Piezas puras: etapas,
 * columnas, movimientos permitidos, el comando para Claude y el cálculo de
 * días laborables. Sin E/S: lo importa el cliente y se prueba en
 * `__tests__/tickets.test.ts`. Las consultas están en `tickets-db.ts`.
 *
 * ⚠️ La fuente de verdad es la base de datos
 *    (`supabase/migrations/20261202000000_tickets.sql`): `transicion_permitida`
 *    decide qué movimientos valen y se aplican solo con sus funciones. Esto es
 *    un espejo para pintar los botones; si cambia allí, cambia aquí (y la
 *    prueba que cuenta las transiciones avisa). El tablero, además, mueve
 *    libremente con `mover_ticket_libre` (0003; `destinosLibres`).
 *
 * Decisiones de Ysst (02/12/2026):
 *   · Antes del interés, Claude solo escribe un BRIEF corto para el email; el
 *     informe completo y la web, tras «Interesado».
 *   · Email sin respuesta en 2 días laborables (lunes a viernes, sin festivos)
 *     → «Llamar» automático, con alerta en la app.
 *   · «Descartado» y «No interesado» son definitivos: el ticket se cierra
 *     (nunca se borra), el lead queda en «no llamar» y no puede tener otro.
 *   · Arranque de Claude, versión de pegar: «Nuevo» copia `/analizar-web
 *     <lead_key>` y Ysst lo pega en Claude Code.
 *   · Las webs se enseñan solo en videollamada; la URL no se manda salvo que el
 *     negocio la pida y no pueda conectarse.
 */

// ───────────────────────── Etapas ─────────────────────────

export const ETAPAS_ABIERTAS = [
  'nuevo',
  'analizando',
  'web_analizada',
  'email_enviado',
  'llamar',
  'interesado',
  'web_construida',
  'web_ensenada',
] as const

export const ETAPAS_CERRADAS = ['cliente', 'descartado', 'no_interesado'] as const

export type EtapaAbierta = (typeof ETAPAS_ABIERTAS)[number]
export type EtapaCerrada = (typeof ETAPAS_CERRADAS)[number]
export type Etapa = EtapaAbierta | EtapaCerrada

export const ETAPAS: readonly Etapa[] = [...ETAPAS_ABIERTAS, ...ETAPAS_CERRADAS]

/** Quién mueve un ticket A esa etapa. La base lo impone: `mover_ticket` solo acepta ETAPAS_MANUALES y el resto tiene su función (cola, `marcar_email_enviado`, `pasar_a_llamar`). */
export type QuienMueve = 'ysst' | 'claude' | 'sistema'

export type InfoEtapa = {
  etiqueta: string
  /** Una línea para la cabecera de la columna o el tooltip. */
  ayuda: string
  quien: QuienMueve
}

export const INFO_ETAPA: Record<Etapa, InfoEtapa> = {
  nuevo:          { etiqueta: 'Nuevo',          quien: 'ysst',    ayuda: 'Esperando a que Claude tome el análisis.' },
  analizando:     { etiqueta: 'Analizando',     quien: 'claude',  ayuda: 'Claude está revisando la web y escribiendo el brief.' },
  web_analizada:  { etiqueta: 'Web analizada',  quien: 'claude',  ayuda: 'Brief y borrador de email listos. Envíalo desde tu correo.' },
  email_enviado:  { etiqueta: 'Email enviado',  quien: 'ysst',    ayuda: 'Esperando respuesta. A los 2 días laborables pasa a «Llamar».' },
  llamar:         { etiqueta: 'Llamar',         quien: 'sistema', ayuda: 'Sin respuesta al email: toca llamar.' },
  interesado:     { etiqueta: 'Interesado',     quien: 'ysst',    ayuda: 'Claude prepara el informe completo y la web.' },
  web_construida: { etiqueta: 'Web construida', quien: 'claude',  ayuda: 'Lista para enseñarla en videollamada.' },
  web_ensenada:   { etiqueta: 'Web enseñada',   quien: 'ysst',    ayuda: 'Enseñada en la videollamada. Falta el sí.' },
  cliente:        { etiqueta: 'Cliente',        quien: 'ysst',    ayuda: 'Cerrado: es cliente.' },
  descartado:     { etiqueta: 'Descartado',     quien: 'ysst',    ayuda: 'Cerrado para siempre. No se le vuelve a llamar ni escribir.' },
  no_interesado:  { etiqueta: 'No interesado',  quien: 'ysst',    ayuda: 'Cerrado para siempre. No se le vuelve a llamar ni escribir.' },
}

/** Columnas del tablero, en orden. Las cerradas viven en /tickets/cerrados. */
export const COLUMNAS: readonly { etapa: EtapaAbierta; etiqueta: string }[] = ETAPAS_ABIERTAS.map((etapa) => ({
  etapa,
  etiqueta: INFO_ETAPA[etapa].etiqueta,
}))

export const esEtapa = (v: unknown): v is Etapa => typeof v === 'string' && (ETAPAS as readonly string[]).includes(v)
export const estaAbierta = (e: Etapa): e is EtapaAbierta => (ETAPAS_ABIERTAS as readonly string[]).includes(e)

// ───────────────────────── Movimientos ─────────────────────────

/** Movimientos de la lista (sin los cierres definitivos, que valen desde cualquier abierta). */
export const TRANSICIONES: Readonly<Record<EtapaAbierta, readonly Etapa[]>> = {
  nuevo:          ['analizando'],
  analizando:     ['web_analizada', 'nuevo'],
  web_analizada:  ['email_enviado'],
  email_enviado:  ['llamar', 'interesado'],
  llamar:         ['interesado'],
  interesado:     ['web_construida'],
  web_construida: ['web_ensenada'],
  web_ensenada:   ['cliente'],
}

/** Cierres definitivos: desde cualquier etapa abierta, nunca se reabren. */
export const CIERRES_DEFINITIVOS = ['no_interesado', 'descartado'] as const

/** Espejo de `public.transicion_permitida`. */
export function transicionPermitida(de: Etapa, a: Etapa): boolean {
  if (!estaAbierta(de) || de === a) return false
  if ((CIERRES_DEFINITIVOS as readonly string[]).includes(a)) return true
  return TRANSICIONES[de].includes(a)
}

/** A dónde se puede mover un ticket desde su etapa (cierres al final). */
export function movimientosDesde(de: Etapa): Etapa[] {
  return ETAPAS.filter((a) => transicionPermitida(de, a)).sort(
    (x, y) => Number(!estaAbierta(x) && x !== 'cliente') - Number(!estaAbierta(y) && y !== 'cliente'),
  )
}

/**
 * Etapas que Ysst pone a mano (botones y `POST /api/tickets/[id]/mover`).
 * Espejo de `public.etapa_manual`: `mover_ticket` rechaza las demás. Las de
 * Claude (analizando, web_analizada, web_construida y la vuelta a nuevo) las
 * pone la cola; «llamar», el sistema; «email_enviado», su propio botón
 * (`marcar_email_enviado`).
 */
export const ETAPAS_MANUALES = ['interesado', 'web_ensenada', 'cliente', 'no_interesado', 'descartado'] as const
export type EtapaManual = (typeof ETAPAS_MANUALES)[number]
export const esEtapaManual = (v: unknown): v is EtapaManual =>
  typeof v === 'string' && (ETAPAS_MANUALES as readonly string[]).includes(v)

/** Movimientos que hace Ysst a mano con un botón desde la etapa `de`. */
export function movimientosManuales(de: Etapa): Etapa[] {
  return movimientosDesde(de).filter(esEtapaManual)
}

// ───────────────────────── Arrastrar en el tablero ─────────────────────────

/**
 * Movimiento libre del tablero (03/12/2026, migración 0003,
 * `mover_ticket_libre`): Ysst arrastra una tarjeta de cualquier columna
 * abierta a cualquier otra, o a un cierre. Un cerrado nunca se reabre y un
 * lead en «no llamar» solo se puede cerrar (lo impone la base).
 */
export const CIERRES_TABLERO = ['cliente', 'no_interesado', 'descartado'] as const
export type CierreTablero = (typeof CIERRES_TABLERO)[number]
export const esCierreTablero = (v: unknown): v is CierreTablero =>
  typeof v === 'string' && (CIERRES_TABLERO as readonly string[]).includes(v)

/** A dónde se puede arrastrar un ticket desde `de`: cualquier otra etapa si está abierto. */
export function destinosLibres(de: Etapa): Etapa[] {
  if (!estaAbierta(de)) return []
  return ETAPAS.filter((a) => a !== de)
}

/**
 * ¿Tiene sentido una tarea de Claude en esta etapa? Espejo de
 * `public.tarea_encaja`: al mover a mano, la base cancela las que no encajan
 * (y el tablero no las pinta).
 */
export function tareaEncaja(tipo: TipoTarea, etapa: Etapa): boolean {
  if (tipo === 'analizar') return etapa === 'nuevo' || etapa === 'analizando'
  return etapa === 'interesado' || etapa === 'web_construida' || etapa === 'web_ensenada'
}

// ───────────────────────── Actores ─────────────────────────

/** 'ysst', 'sistema' o 'claude:<sesión>'. Mismo patrón que la base. */
export type Actor = 'ysst' | 'sistema' | `claude:${string}`

const RE_ACTOR = /^(ysst|sistema|claude:[A-Za-z0-9_.:-]{1,200})$/
export const actorValido = (v: unknown): v is Actor => typeof v === 'string' && RE_ACTOR.test(v)

/** «Ysst», «Sistema» o «Claude (sesión abc)». */
export function etiquetaActor(actor: string): string {
  if (actor === 'ysst') return 'Ysst'
  if (actor === 'sistema') return 'Sistema'
  if (actor.startsWith('claude:')) return `Claude (${actor.slice(7)})`
  return actor
}

// ───────────────────────── Tareas e informes ─────────────────────────

export const TIPOS_TAREA = ['analizar', 'informe_completo', 'construir'] as const
export type TipoTarea = (typeof TIPOS_TAREA)[number]
export const ESTADOS_TAREA = ['pendiente', 'en_curso', 'hecho', 'error'] as const
export type EstadoTarea = (typeof ESTADOS_TAREA)[number]

export const ETIQUETA_TAREA: Record<TipoTarea, string> = {
  analizar: 'Analizar la web',
  informe_completo: 'Informe completo',
  construir: 'Construir la web',
}

export const ETIQUETA_ESTADO_TAREA: Record<EstadoTarea, string> = {
  pendiente: 'Pendiente',
  en_curso: 'En curso',
  hecho: 'Hecho',
  error: 'Error',
}

export const TIPOS_INFORME = ['brief', 'email', 'construccion', 'web'] as const
export type TipoInforme = (typeof TIPOS_INFORME)[number]

export const ETIQUETA_INFORME: Record<TipoInforme, string> = {
  brief: 'Brief',
  email: 'Borrador de email',
  construccion: 'Informe completo',
  web: 'Web construida',
}

export const esTipoTarea = (v: unknown): v is TipoTarea =>
  typeof v === 'string' && (TIPOS_TAREA as readonly string[]).includes(v)

// ───────────────────────── Filas ─────────────────────────
// Fechas como ISO 8601 (las convierte `tickets-db.ts`).

export type Ticket = {
  id: number
  leadKey: string
  etapa: Etapa
  abierto: boolean
  creadoAt: string
  actualizadoAt: string
  cerradoAt: string | null
  motivoCierre: string | null
  emailEnviadoAt: string | null
  version: number
  avisoVisto: boolean
  /** Email de contacto del negocio (0005, 07/12/2026). Lo rellena `/analizar-web`; Ysst lo corrige. */
  emailContacto: string | null
  emailEstado: EstadoEmail | null
  emailFuente: string | null
  emailActualizadoAt: string | null
}

/** Mismos estados que `/analizar-web` y `guardar_email_contacto`. */
export type EstadoEmail = 'apto' | 'sin_email' | 'en_robinson' | 'sin_consultar'

export const ETIQUETA_ESTADO_EMAIL: Record<EstadoEmail, string> = {
  apto: 'Listo para enviar',
  sin_email: 'Sin email: toca llamar',
  en_robinson: 'En la Lista Robinson: no se envía',
  sin_consultar: 'Robinson sin comprobar',
}

const RE_EMAIL_CONTACTO = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i

/** Email que escribe Ysst a mano: vacío = sin email. null si no tiene forma de email. */
export function normalizarEmailContacto(v: unknown): { email: string | null } | null {
  if (typeof v !== 'string') return null
  const e = v.trim().toLowerCase()
  if (e === '') return { email: null }
  return e.length <= 254 && RE_EMAIL_CONTACTO.test(e) ? { email: e } : null
}

export type LeadDelTicket = {
  title: string | null
  nicho: string | null
  ciudad: string | null
  website: string | null
  phone: string | null
  reviewCount: number | null
  reviewRating: number | null
}

export type TareaResumen = {
  id: number
  tipo: TipoTarea
  estado: EstadoTarea
  tomadaPor: string | null
  tomadaAt: string | null
  intentos: number
  error: string | null
  creadoAt: string
}

/** Una tarjeta del tablero (o una fila de /tickets/cerrados). */
export type FilaTablero = Ticket & {
  lead: LeadDelTicket
  /** La tarea más reciente del ticket (sea cual sea su estado), o null. */
  tarea: TareaResumen | null
  /** Tipos de informe que tiene guardados, al menos en una versión. */
  informes: TipoInforme[]
  /** El último movimiento (quién lo dejó en su etapa y cuándo), o null. */
  ultimoEvento: { a: Etapa; actor: string; fecha: string } | null
}

export type EventoTicket = {
  id: number
  de: Etapa | null
  a: Etapa
  actor: string
  nota: string | null
  fecha: string
}

export type Informe = {
  id: number
  tipo: TipoInforme
  version: number
  contenidoMd: string
  datos: unknown
  creadoPor: string
  creadoAt: string
}

export type DetalleTicket = FilaTablero & {
  eventos: EventoTicket[]
  /** Todas las versiones, la más nueva primero dentro de cada tipo. */
  informesCompletos: Informe[]
  tareas: TareaResumen[]
}

// ───────────────────────── Claude: versión de pegar ─────────────────────────

const RE_LEAD_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/

/** El comando que se copia al pulsar «Nuevo» y se pega en Claude Code. */
export function comandoAnalizar(leadKey: string): string {
  if (!RE_LEAD_KEY.test(leadKey)) throw new Error(`lead_key inválido: ${leadKey}`)
  return `/analizar-web ${leadKey}`
}

// ───────────────────────── Días laborables ─────────────────────────

/** Días que hay que esperar sin respuesta antes de pasar a «Llamar». */
export const DIAS_LABORABLES_ESPERA = 2

const RE_DIA = /^\d{4}-\d{2}-\d{2}$/
const aMs = (dia: string) => Date.parse(`${dia}T12:00:00Z`)
const aDia = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const esLaborable = (ms: number) => {
  const d = new Date(ms).getUTCDay()
  return d !== 0 && d !== 6
}

/**
 * Días laborables (lunes a viernes, sin festivos) YA TERMINADOS entre dos
 * fechas `AAAA-MM-DD`: los de (desde, hasta), sin el día del envío (no está
 * entero) ni hoy (aún no ha pasado). Espejo de `public.dias_laborables_entre`.
 * Enviado el viernes: el martes cuenta 1 (lunes); el miércoles, 2.
 */
export function diasLaborablesEntre(desde: string, hasta: string): number {
  if (!RE_DIA.test(desde) || !RE_DIA.test(hasta)) return 0
  let n = 0
  for (let ms = aMs(desde) + 86_400_000; ms < aMs(hasta); ms += 86_400_000) if (esLaborable(ms)) n++
  return n
}

/**
 * Día (`AAAA-MM-DD`) en que un email enviado el día `enviado` pasa a «Llamar»:
 * el siguiente al último de los `espera` laborables completos.
 */
export function diaLlamar(enviado: string, espera = DIAS_LABORABLES_ESPERA): string {
  if (!RE_DIA.test(enviado)) throw new Error(`Fecha inválida: ${enviado}`)
  let ms = aMs(enviado)
  let n = 0
  while (n < espera) {
    ms += 86_400_000
    if (esLaborable(ms)) n++
  }
  return aDia(ms + 86_400_000)
}

/** `AAAA-MM-DD` de un instante, en hora de Madrid (como la base). */
export function diaMadrid(instante: string | Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date(instante))
}

// ───────────────────────── Errores de la base ─────────────────────────

/**
 * SQLSTATE propios de las funciones de la migración → estado HTTP. El mensaje
 * en español ya viene de la base; aquí solo se decide el código.
 */
export const ERRORES_TICKET: Record<string, { status: number; tipo: string }> = {
  TK001: { status: 409, tipo: 'conflicto_version' },
  TK002: { status: 422, tipo: 'movimiento_no_permitido' },
  TK003: { status: 422, tipo: 'no_llamar' },
  TK004: { status: 422, tipo: 'sin_web' },
  TK005: { status: 409, tipo: 'ya_abierto' },
  TK006: { status: 404, tipo: 'no_existe' },
  TK007: { status: 422, tipo: 'ticket_cerrado' },
  TK008: { status: 409, tipo: 'tarea_no_en_curso' },
  TK009: { status: 422, tipo: 'falta_informe' },
  TK010: { status: 422, tipo: 'etapa_no_permite' },
  TK011: { status: 409, tipo: 'tarea_duplicada' },
  TK012: { status: 422, tipo: 'dato_invalido' },
  // Del propio Postgres: carrera con el índice único y bloqueo mutuo.
  '23505': { status: 409, tipo: 'ya_abierto' },
  '40P01': { status: 409, tipo: 'reintentar' },
}

export type ErrorTicket = { status: number; tipo: string; error: string }

/** Traduce un error de `pg` a respuesta, o null si no es uno conocido (→ 500). */
export function traducirErrorTicket(e: unknown): ErrorTicket | null {
  if (!e || typeof e !== 'object') return null
  const { code, message } = e as { code?: unknown; message?: unknown }
  if (typeof code !== 'string' || !(code in ERRORES_TICKET)) return null
  const { status, tipo } = ERRORES_TICKET[code]
  const error =
    code === '23505'
      ? 'Este lead ya tiene un ticket abierto.'
      : code === '40P01'
        ? 'Otra operación tocaba este ticket a la vez. Vuelve a intentarlo.'
        : typeof message === 'string' && message
          ? message
          : 'No se pudo completar la operación.'
  return { status, tipo, error }
}

// ───────────────────────── Email editado por Ysst (3/12/2026) ─────────────────────────
// Ysst reescribe el borrador de Claude con su estilo. Se guarda como versión
// nueva del informe `email` (autor `ysst`); el original de Claude no se toca.
// `/analizar-web` lee los pares «original de Claude → versión de Ysst» (y la
// nota de por qué) antes de escribir el siguiente email.

export const LIMITES_EMAIL = { asunto: 200, cuerpo: 5000, nota: 1000 } as const

/** El borrador viene como «**Asunto:** …» + cuerpo. Se separan y sin asteriscos. */
export function partesEmail(i: Pick<Informe, 'contenidoMd' | 'datos'>): { asunto: string | null; cuerpo: string } {
  const datos = (i.datos ?? {}) as { asunto?: unknown }
  const linea = i.contenidoMd.match(/^\s*\**\s*Asunto:?\s*\**:?\s*(.+)$/im)
  const asunto = typeof datos.asunto === 'string' ? datos.asunto : (linea?.[1]?.replace(/\*\*/g, '').trim() ?? null)
  const cuerpo = (linea ? i.contenidoMd.replace(linea[0], '') : i.contenidoMd).replace(/\*\*(.+?)\*\*/g, '$1').trim()
  return { asunto, cuerpo }
}

/**
 * ¿El email lleva la línea de baja («contesta "no"…»)? Sin ella, la app no lo
 * envía (08/12/2026): la API de Zoho no añade la firma, y la baja es
 * obligatoria en cada email de prospección.
 */
export function tieneLineaDeBaja(cuerpo: string): boolean {
  return /cont[eé]st(a|ame)\s*[«"“']?\s*no\b/i.test(cuerpo)
}

/**
 * Pie de protección de datos (15/12/2026, RGPD art. 14): en el primer email a
 * alguien cuyos datos no nos dio él hay que decir quién trata sus datos, de
 * dónde salen, para qué, con qué base legal y cómo ejercer sus derechos. Base:
 * interés legítimo para contacto profesional (art. 19 LOPDGDD). No hace legal
 * el email comercial no pedido (LSSI art. 21): solo cumple el deber de informar.
 *
 * La app lo añade sola al enviar (`textoParaEnviar`): el borrador no lo lleva.
 * Si Claude envía desde el chat, añade este mismo texto al final.
 */
export const PIE_PROTECCION_DATOS = [
  '—',
  'Protección de datos: el responsable es Andrei Leads (andrei@andreileads.com; datos completos en andreileads.com/privacidad). ' +
    'Su email profesional procede de una fuente pública (la web del negocio o su ficha de Google) y se usa solo para ' +
    'este contacto comercial con su empresa, por interés legítimo (art. 6.1.f RGPD y art. 19 LOPDGDD). No se cede a ' +
    'terceros. Si contesta «no», se borra y solo se guarda lo imprescindible para no volver a escribirle. Puede ejercer ' +
    'sus derechos de acceso, rectificación, supresión, oposición, limitación y portabilidad respondiendo a este email, ' +
    'y reclamar ante la AEPD (aepd.es). Más información: andreileads.com/privacidad',
].join('\n')

/** ¿El texto ya lleva el pie? (por si Ysst lo pegó a mano en el borrador). */
export function tienePieProteccionDatos(cuerpo: string): boolean {
  return /LOPDGDD/i.test(cuerpo)
}

/**
 * El texto plano que sale por Zoho: el borrador tal cual (sin corregir), con
 * saltos de línea \n y el pie de protección de datos al final.
 */
export function textoParaEnviar(cuerpo: string): string {
  const texto = cuerpo.replace(/\r\n/g, '\n').trim()
  return (tienePieProteccionDatos(texto) ? texto : `${texto}\n\n\n${PIE_PROTECCION_DATOS}`) + '\n'
}

/** Mismo formato que escribe la skill: `**Asunto:** …`, línea en blanco y cuerpo. */
export function componerEmailMd(asunto: string, cuerpo: string): string {
  return `**Asunto:** ${asunto.trim()}\n\n${cuerpo.trim()}\n`
}

const normalizar = (s: string) => s.replace(/\r\n/g, '\n').trim()

export type EdicionEmail = { asunto: string; cuerpo: string; nota: string | null; base: number }

/**
 * Valida lo que llega de la pantalla. Devuelve la edición limpia o el error en
 * español. `anterior` es la versión sobre la que editó Ysst: si no cambió ni el
 * asunto ni el cuerpo, no hay nada que aprender y no se guarda.
 */
export function validarEdicionEmail(
  c: Record<string, unknown>,
  anterior: { asunto: string | null; cuerpo: string } | null,
): { ok: true; edicion: EdicionEmail } | { ok: false; error: string } {
  const { asunto, cuerpo, nota, base } = c
  if (typeof base !== 'number' || !Number.isInteger(base) || base < 1)
    return { ok: false, error: 'Falta la versión del email que editaste.' }
  if (typeof asunto !== 'string' || !normalizar(asunto)) return { ok: false, error: 'Falta el asunto.' }
  if (typeof cuerpo !== 'string' || !normalizar(cuerpo)) return { ok: false, error: 'Falta el texto del email.' }
  if (nota != null && typeof nota !== 'string') return { ok: false, error: 'La nota no es válida.' }
  const a = normalizar(asunto)
  const b = normalizar(cuerpo)
  const n = typeof nota === 'string' && normalizar(nota) ? normalizar(nota) : null
  if (a.includes('\n')) return { ok: false, error: 'El asunto va en una sola línea.' }
  if (a.length > LIMITES_EMAIL.asunto) return { ok: false, error: `El asunto pasa de ${LIMITES_EMAIL.asunto} caracteres.` }
  if (b.length > LIMITES_EMAIL.cuerpo) return { ok: false, error: `El email pasa de ${LIMITES_EMAIL.cuerpo} caracteres.` }
  if (n && n.length > LIMITES_EMAIL.nota) return { ok: false, error: `La nota pasa de ${LIMITES_EMAIL.nota} caracteres.` }
  if (anterior && normalizar(anterior.asunto ?? '') === a && normalizar(anterior.cuerpo) === b)
    return { ok: false, error: 'No has cambiado nada del email.' }
  return { ok: true, edicion: { asunto: a, cuerpo: b, nota: n, base } }
}
