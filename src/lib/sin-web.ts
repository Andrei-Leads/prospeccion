/**
 * Tickets de leads SIN web (rediseño v2, 12/12/2026; migración 0007).
 * Espejo de `supabase/migrations/20261212000000_crm_v2.sql`. Sin E/S: lo
 * importan también los componentes de cliente.
 */

export const ETAPAS_SW = [
  'interesado',
  'videollamada_agendada',
  'demo_lista',
  'videollamada_hecha',
  'oferta_enviada',
  'seguimiento',
] as const
export type EtapaSw = (typeof ETAPAS_SW)[number]

export const CIERRES_SW = ['cliente', 'perdido', 'en_pausa'] as const
export type CierreSw = (typeof CIERRES_SW)[number]

export const esEtapaSw = (v: unknown): v is EtapaSw => typeof v === 'string' && (ETAPAS_SW as readonly string[]).includes(v)
export const esCierreSw = (v: unknown): v is CierreSw => typeof v === 'string' && (CIERRES_SW as readonly string[]).includes(v)

/** Nombre y ayuda de cada columna (textos del lienzo). */
export const INFO_SW: Record<EtapaSw | CierreSw, { etiqueta: string; ayuda: string }> = {
  interesado: { etiqueta: 'Interesado', ayuda: 'Ha dicho que sí a ver una demo. Agenda la videollamada en la misma llamada.' },
  videollamada_agendada: { etiqueta: 'Videollamada agendada', ayuda: 'Fecha puesta. Construye la demo antes de la llamada.' },
  demo_lista: { etiqueta: 'Demo lista', ayuda: 'Demo hecha. Solo se enseña en la videollamada.' },
  videollamada_hecha: { etiqueta: 'Videollamada hecha', ayuda: 'Demo enseñada. Manda la oferta hoy.' },
  oferta_enviada: { etiqueta: 'Oferta enviada', ayuda: 'Esperando respuesta a la oferta.' },
  seguimiento: { etiqueta: 'Seguimiento', ayuda: 'Ofertas con seguimiento en curso.' },
  cliente: { etiqueta: 'Cliente', ayuda: 'Cerrado: es cliente.' },
  perdido: { etiqueta: 'Perdido', ayuda: 'Cerrado: dijo que no.' },
  en_pausa: { etiqueta: 'En pausa', ayuda: 'Vuelve a «Hoy» el día elegido.' },
}

/** Botones «Mover» de la página del ticket (los del lienzo). */
export const MOVER_SW: Record<EtapaSw, EtapaSw[]> = {
  interesado: ['videollamada_agendada'],
  videollamada_agendada: ['demo_lista', 'interesado'],
  demo_lista: ['videollamada_hecha', 'videollamada_agendada'],
  videollamada_hecha: ['oferta_enviada', 'demo_lista'],
  oferta_enviada: ['seguimiento', 'videollamada_hecha'],
  seguimiento: ['oferta_enviada'],
}

/** Motivos de un «no» (lista fija; Números · «Por qué dicen que no»). */
export const MOTIVOS_NO = [
  ['ya_tiene_web', 'Ya tiene web o un conocido'],
  ['no_ve_valor', 'No le ve valor'],
  ['precio', 'Precio'],
  ['sin_tiempo', 'No tiene tiempo'],
  ['cierra', 'Cierra o se jubila'],
  ['no_responde', 'No responde'],
  ['no_contactar', 'No quiere que le contactemos'],
  ['otro', 'Otro'],
] as const
export type MotivoNo = (typeof MOTIVOS_NO)[number][0]
export const ETIQUETA_MOTIVO = Object.fromEntries(MOTIVOS_NO) as Record<MotivoNo, string>
export const esMotivoNo = (v: unknown): v is MotivoNo => typeof v === 'string' && v in ETIQUETA_MOTIVO

export const PLATAFORMAS = [
  ['meet', 'Google Meet'],
  ['zoom', 'Zoom'],
  ['whatsapp', 'WhatsApp vídeo'],
] as const
export type Plataforma = (typeof PLATAFORMAS)[number][0]
export const ETIQUETA_PLATAFORMA = Object.fromEntries(PLATAFORMAS) as Record<Plataforma, string>

/** Seguimientos sugeridos tras la oferta: +2, +5 y +10 días. */
export const PUNTOS_SEGUIMIENTO = [2, 5, 10] as const

/** Día (AAAA-MM-DD, Madrid) del próximo seguimiento, o null si ya se hicieron los tres. */
export function proximoSeguimiento(ofertaEnviadaAt: string | null, hechos: number): string | null {
  if (!ofertaEnviadaAt || hechos >= PUNTOS_SEGUIMIENTO.length) return null
  const d = new Date(ofertaEnviadaAt)
  d.setDate(d.getDate() + PUNTOS_SEGUIMIENTO[hechos])
  return diaMadrid(d)
}

const DIA = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' })
const HORA = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export const diaMadrid = (d: Date | string) => DIA.format(new Date(d))
export const horaMadrid = (d: Date | string) => HORA.format(new Date(d))

const DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** «jue 17 dic» a partir de AAAA-MM-DD. */
export function diaCorto(dia: string): string {
  const [a, m, d] = dia.split('-').map(Number)
  const f = new Date(Date.UTC(a, m - 1, d))
  return `${DIAS_CORTOS[f.getUTCDay()]} ${d} ${MESES_CORTOS[m - 1]}`
}

/** «12 dic» a partir de AAAA-MM-DD. */
export function fechaCorta(dia: string): string {
  const [, m, d] = dia.split('-').map(Number)
  return `${d} ${MESES_CORTOS[m - 1]}`
}

/** Días entre dos AAAA-MM-DD (b − a). */
export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000)
}

export function sumarDias(dia: string, n: number): string {
  const d = new Date(dia + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
