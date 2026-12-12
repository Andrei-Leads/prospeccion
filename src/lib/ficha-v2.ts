/**
 * Datos nuevos de la ficha v2 (12/12/2026): el ticket del lead (cualquier
 * embudo), el brief y la línea de tiempo. Solo servidor.
 *
 * La línea de tiempo junta cuatro fuentes en una sola lista, de lo más nuevo
 * a lo más viejo: `interacciones` (llamadas, WhatsApp, videollamadas, emails),
 * `notas` (notas de voz o escritas por chat con Claude), `ticket_eventos`
 * (cambios de etapa) e `informes` (lo que escribe Claude).
 */

import { consulta } from './db'
import { INFO_ETAPA, esEtapa } from './tickets'
import { ETAPAS_SW, INFO_SW, esCierreSw, esEtapaSw } from './sin-web'
import { etiquetaResultado, tonoResultado } from './resultados'

const DIA = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' })
const HORA = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/Madrid' })
const ISO = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' })

/** «10 dic 18:02». */
export const cuandoCorto = (d: Date) => `${DIA.format(d).replace('.', '')} ${HORA.format(d)}`

/* ─────────────────────────────── Ticket ─────────────────────────────── */

export type TicketLead = {
  id: number
  pipeline: 'con_web' | 'sin_web'
  etapa: string
  etiqueta: string
  abierto: boolean
  version: number
  /** Etapas del embudo con los días que pasó en cada una (para el brief). */
  pasos: { etiqueta: string; dias: number | null; estado: 'hecho' | 'ahora' | 'falta' }[]
  /** Días en la etapa actual. */
  diasEtapa: number
  /** Próximo paso legible y su tono. */
  proximo: { texto: string; tono: 'si' | 'no' | 'ojo' } | null
}

const SIN = [...ETAPAS_SW, 'cliente'] as const
const CON = ['nuevo', 'analizando', 'web_analizada', 'email_enviado', 'llamar', 'interesado', 'web_construida', 'web_ensenada'] as const

export function etiquetaEtapaTicket(etapa: string): string {
  if (esEtapaSw(etapa) || esCierreSw(etapa)) return INFO_SW[etapa].etiqueta
  if (esEtapa(etapa)) return INFO_ETAPA[etapa].etiqueta
  return etapa
}

type FilaTicket = {
  id: number
  pipeline: 'con_web' | 'sin_web'
  etapa: string
  abierto: boolean
  version: number
  videollamada_at: Date | null
  oferta_enviada_at: Date | null
  seguimientos: number
}

export async function ticketDeLead(leadKey: string): Promise<TicketLead | null> {
  const [t] = await consulta<FilaTicket>(
    `SELECT id, pipeline, etapa, abierto, version, videollamada_at, oferta_enviada_at, seguimientos
       FROM tickets WHERE lead_key = $1
      ORDER BY abierto DESC, creado_at DESC LIMIT 1`,
    [leadKey],
  )
  if (!t) return null
  const eventos = await consulta<{ a: string; fecha: Date }>(
    'SELECT a, fecha FROM ticket_eventos WHERE ticket_id = $1 ORDER BY fecha, id',
    [t.id],
  )
  const ahora = Date.now()
  const dias = (desde: Date, hasta: number) => Math.max(0, Math.floor((hasta - desde.getTime()) / 86_400_000))
  // Entrada (la última) en cada etapa y cuánto duró.
  const duracion = new Map<string, number>()
  eventos.forEach((e, i) => {
    const fin = eventos[i + 1]?.fecha.getTime() ?? ahora
    if (eventos[i + 1]?.a === e.a) return
    duracion.set(e.a, dias(e.fecha, fin))
  })
  const orden: readonly string[] = t.pipeline === 'sin_web' ? SIN : CON
  const actual = orden.indexOf(t.etapa)
  const pasos = orden.map((e, i) => ({
    etiqueta: etiquetaEtapaTicket(e),
    dias: duracion.get(e) ?? null,
    estado: (actual < 0 ? 'falta' : i < actual ? 'hecho' : i === actual ? 'ahora' : 'falta') as 'hecho' | 'ahora' | 'falta',
  }))
  let proximo: TicketLead['proximo'] = null
  if (t.pipeline === 'sin_web' && t.abierto) {
    if (t.etapa === 'interesado') proximo = { texto: 'agendar la videollamada', tono: 'no' }
    else if ((t.etapa === 'videollamada_agendada' || t.etapa === 'demo_lista') && t.videollamada_at)
      proximo = {
        texto: `videollamada ${DIA.format(t.videollamada_at).replace('.', '')} ${HORA.format(t.videollamada_at)}`,
        tono: 'si',
      }
    else if (t.etapa === 'videollamada_hecha') proximo = { texto: 'enviar la oferta hoy', tono: 'ojo' }
    else if (t.etapa === 'oferta_enviada' || t.etapa === 'seguimiento')
      proximo = { texto: `seguimiento (${t.seguimientos + 1}.º)`, tono: 'ojo' }
  }
  return {
    id: t.id,
    pipeline: t.pipeline,
    etapa: t.etapa,
    etiqueta: etiquetaEtapaTicket(t.etapa),
    abierto: t.abierto,
    version: t.version,
    pasos,
    diasEtapa: duracion.get(t.etapa) ?? 0,
    proximo,
  }
}

/* ─────────────────────────────── Brief ─────────────────────────────── */

export const CAMPOS_BRIEF = [
  ['quien', 'Quién'],
  ['ultimo', 'Último'],
  ['le_gusto', 'Le gustó'],
  ['objeciones', 'Objeciones'],
  ['objetivo', 'Objetivo'],
  ['no_hacer', 'No hacer'],
] as const
export type CampoBrief = (typeof CAMPOS_BRIEF)[number][0]

export type Brief = Record<CampoBrief, string | null> & {
  /** «Resumen de Claude · actualizado 10 dic 18:02» o «Editado a mano · …». */
  pie: string
}

export async function briefDeLead(leadKey: string): Promise<Brief | null> {
  const [b] = await consulta<Record<CampoBrief, string | null> & { actualizado_at: Date; actualizado_por: string }>(
    `SELECT quien, ultimo, le_gusto, objeciones, objetivo, no_hacer, actualizado_at, actualizado_por
       FROM briefs WHERE lead_key = $1`,
    [leadKey],
  )
  if (!b) return null
  const quien = b.actualizado_por.startsWith('claude') ? 'Resumen de Claude' : 'Editado a mano'
  return {
    quien: b.quien,
    ultimo: b.ultimo,
    le_gusto: b.le_gusto,
    objeciones: b.objeciones,
    objetivo: b.objetivo,
    no_hacer: b.no_hacer,
    pie: `${quien} · actualizado ${cuandoCorto(b.actualizado_at)}`,
  }
}

/* ─────────────────────────── Línea de tiempo ─────────────────────────── */

export type CategoriaEvento = 'Llamadas' | 'WhatsApp' | 'Notas' | 'Cambios de etapa' | 'Claude' | 'Email'

export type Evento = {
  id: string
  cat: CategoriaEvento
  /** Nombre del icono de `Ic`. */
  icono: string
  tipo: string
  cabeza: string
  cuando: string
  cuerpo: string
  punto: 'si' | 'no' | 'neutro' | null
  proximo: string | null
  /** Para ordenar; no se pinta. */
  ts: number
}

export type Quedaste = {
  fecha: string
  relativo: string
  resultado: string
  punto: 'si' | 'no' | 'neutro'
  proximo: string | null
  texto: string
}

const CANAL: Record<string, { cat: CategoriaEvento; icono: string; tipo: string }> = {
  llamada: { cat: 'Llamadas', icono: 'phone', tipo: 'Llamada' },
  whatsapp: { cat: 'WhatsApp', icono: 'wa', tipo: 'WhatsApp' },
  videollamada: { cat: 'Llamadas', icono: 'video', tipo: 'Videollamada' },
  email: { cat: 'Email', icono: 'mail', tipo: 'Email' },
  ticket: { cat: 'Cambios de etapa', icono: 'arrow', tipo: 'Ticket' },
}

function relativo(dia: string, hoy: string): string {
  const n = Math.round((Date.parse(hoy) - Date.parse(dia)) / 86_400_000)
  return n <= 0 ? 'hoy' : n === 1 ? 'ayer' : `hace ${n} días`
}

export async function lineaDeTiempo(leadKey: string): Promise<{ eventos: Evento[]; quedaste: Quedaste | null }> {
  const [inter, notas, cambios, informes] = await Promise.all([
    consulta<{
      id: number
      fecha: Date
      canal: string | null
      resultado: string | null
      notas: string | null
      proxima_fecha: Date | null
      proxima_hora: string | null
      proxima_accion: string | null
    }>(
      `SELECT id, fecha, canal, resultado, notas, proxima_fecha, proxima_hora::text, proxima_accion
         FROM interacciones WHERE lead_key = $1 AND fecha IS NOT NULL ORDER BY fecha DESC, id DESC LIMIT 200`,
      [leadKey],
    ),
    consulta<{ id: number; creado_at: Date; origen: string; texto: string | null; estado: string }>(
      `SELECT id, creado_at, origen, texto, estado FROM notas WHERE lead_key = $1 ORDER BY creado_at DESC LIMIT 100`,
      [leadKey],
    ),
    consulta<{ id: number; fecha: Date; de: string | null; a: string; nota: string | null }>(
      `SELECT e.id, e.fecha, e.de, e.a, e.nota FROM ticket_eventos e JOIN tickets t ON t.id = e.ticket_id
        WHERE t.lead_key = $1 AND (e.de IS DISTINCT FROM e.a) ORDER BY e.fecha DESC LIMIT 100`,
      [leadKey],
    ),
    consulta<{ id: number; creado_at: Date; tipo: string; version: number; ticket_id: number }>(
      `SELECT i.id, i.creado_at, i.tipo, i.version, i.ticket_id FROM informes i JOIN tickets t ON t.id = i.ticket_id
        WHERE t.lead_key = $1 ORDER BY i.creado_at DESC LIMIT 50`,
      [leadKey],
    ),
  ])

  const eventos: Evento[] = []
  for (const i of inter) {
    const c = CANAL[i.canal ?? 'llamada'] ?? CANAL.llamada
    const prox = i.proxima_fecha
      ? `próximo: ${DIA.format(i.proxima_fecha).replace('.', '')}${i.proxima_hora ? ` ${i.proxima_hora.slice(0, 5)}` : ''}`
      : null
    eventos.push({
      id: `i${i.id}`,
      ...c,
      cabeza: i.resultado ? etiquetaResultado(i.resultado, 1) : '',
      cuando: cuandoCorto(i.fecha),
      cuerpo: i.notas ?? '',
      punto: i.resultado ? tonoResultado(i.resultado) : null,
      proximo: prox,
      ts: i.fecha.getTime(),
    })
  }
  for (const n of notas) {
    eventos.push({
      id: `n${n.id}`,
      cat: 'Notas',
      icono: n.origen === 'voz' ? 'mic' : 'file',
      tipo: n.origen === 'voz' ? 'Nota de voz' : 'Nota',
      cabeza: n.estado === 'lista' ? '' : n.estado,
      cuando: cuandoCorto(n.creado_at),
      cuerpo: n.texto ?? '',
      punto: null,
      proximo: null,
      ts: n.creado_at.getTime(),
    })
  }
  for (const c of cambios) {
    eventos.push({
      id: `e${c.id}`,
      cat: 'Cambios de etapa',
      icono: 'arrow',
      tipo: c.de ? 'Cambio de etapa' : 'Ticket creado',
      cabeza: c.de ? `${etiquetaEtapaTicket(c.de)} → ${etiquetaEtapaTicket(c.a)}` : etiquetaEtapaTicket(c.a),
      cuando: cuandoCorto(c.fecha),
      cuerpo: c.nota ?? '',
      punto: null,
      proximo: null,
      ts: c.fecha.getTime(),
    })
  }
  const TIPO_INFORME: Record<string, string> = { brief: 'Brief', email: 'Borrador de email', construccion: 'Informe completo', web: 'Web' }
  for (const f of informes) {
    eventos.push({
      id: `f${f.id}`,
      cat: 'Claude',
      icono: 'spark',
      tipo: 'Informe de Claude',
      cabeza: `${TIPO_INFORME[f.tipo] ?? f.tipo} v${f.version} · abrir`,
      cuando: cuandoCorto(f.creado_at),
      cuerpo: '',
      punto: null,
      proximo: `/tickets/${f.ticket_id}`,
      ts: f.creado_at.getTime(),
    })
  }
  eventos.sort((a, b) => b.ts - a.ts)

  // «Quedaste en»: el último toque con algo dicho (no los apuntes automáticos).
  const ultimo = inter.find((i) => !(i.notas ?? '').startsWith('Ticket #'))
  const hoy = ISO.format(new Date())
  const quedaste: Quedaste | null = ultimo
    ? {
        fecha: DIA.format(ultimo.fecha).replace('.', ''),
        relativo: relativo(ISO.format(ultimo.fecha), hoy),
        resultado: ultimo.resultado ? etiquetaResultado(ultimo.resultado, 1) : '—',
        punto: ultimo.resultado ? tonoResultado(ultimo.resultado) : 'neutro',
        proximo: ultimo.proxima_fecha
          ? `próximo: ${DIA.format(ultimo.proxima_fecha).replace('.', '')}${ultimo.proxima_hora ? ` ${ultimo.proxima_hora.slice(0, 5)}` : ''}`
          : null,
        texto: ultimo.notas || ultimo.proxima_accion || 'Sin nota.',
      }
    : null

  return { eventos, quedaste }
}
