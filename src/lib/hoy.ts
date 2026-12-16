/**
 * «Hoy» (rediseño v2, 12/12/2026): todo lo que toca hacer, de las dos
 * secciones, en una lista. SOLO SERVIDOR.
 *
 * De dónde sale cada fila:
 *   - Leads sin ticket abierto con un próximo paso (`lead_estado.proxima`), y
 *     su hora si se puso (`interacciones.proxima_hora`, 0007).
 *   - Tickets Con web: «Llamar» (el email no tuvo respuesta) y «Web
 *     analizada» (enviar el email).
 *   - Tickets Sin web: el paso que toca según la etapa (agendar, confirmar,
 *     videollamada, oferta, seguimiento a +2/+5/+10 días).
 */

import { consulta } from './db'
import { POR_CODIGO } from './resultados'
import { INFO_ETAPA, type Etapa } from './tickets'
import { INFO_SW, diaMadrid, horaMadrid, proximoSeguimiento, sumarDias, type EtapaSw } from './sin-web'

export type FilaHoy = {
  clave: string
  href: string
  nombre: string
  sub: string
  conWeb: boolean
  etapa: string
  /** El chip de la etapa en naranja («Llamar» de Con web). */
  aviso: boolean
  accion: string
  fecha: string
  hora: string | null
}

export type Hoy = {
  hoy: string
  vencido: FilaHoy[]
  deHoy: FilaHoy[]
  proximos: FilaHoy[]
  llamadasHoy: number
  videollamadasHoy: number
  ofertasEsperando: number
}

const ETIQUETA_RESULTADO: Record<string, string> = {
  filtro: 'Filtro',
  aplazado: 'Contactado',
  lo_pensara: 'Lo pensará',
}

const sub = (ciudad: string | null, nicho: string | null) => [ciudad, nicho?.toLowerCase()].filter(Boolean).join(' · ')
const ficha = (k: string) => `/negocio/${encodeURIComponent(k)}`

type Fila = Record<string, unknown>
const s = (v: unknown) => (v == null ? null : String(v))

export async function cargarHoy(): Promise<Hoy> {
  const hoy = diaMadrid(new Date())
  const limite = sumarDias(hoy, 7)

  const [leads, tickets, llamadas] = await Promise.all([
    consulta<Fila>(
      `SELECT e.lead_key, l.title, COALESCE(l.ciudad_real, l.ciudad) AS ciudad, l.nicho, l.sin_web,
              e.proxima::text AS fecha, e.proxima_accion, e.ultimo_resultado,
              (SELECT to_char(i.proxima_hora, 'HH24:MI') FROM interacciones i
                WHERE i.lead_key = e.lead_key AND i.proxima_fecha IS NOT NULL
                ORDER BY i.fecha DESC, i.id DESC LIMIT 1) AS hora
         FROM lead_estado e
         JOIN leads l ON l.lead_key = e.lead_key
        WHERE e.proxima IS NOT NULL AND e.proxima <= $1::date
          AND e.etapa NOT IN ('descartado', 'no_llamar')
          AND NOT EXISTS (SELECT 1 FROM tickets t WHERE t.lead_key = e.lead_key AND t.abierto)
          -- Robinson: los que figuran no salen ni con compromiso (docs/robinson.md).
          AND NOT EXISTS (SELECT 1 FROM robinson_consultas c WHERE c.lead_key = e.lead_key AND c.figura)`,
      [limite],
    ),
    consulta<Fila>(
      `SELECT t.id, t.lead_key, t.pipeline, t.etapa, t.creado_at, t.actualizado_at, t.aviso_visto,
              t.videollamada_at, t.confirmado_at, t.videollamada_hecha_at, t.oferta_enviada_at, t.seguimientos,
              l.title, COALESCE(l.ciudad_real, l.ciudad) AS ciudad, l.nicho,
              (SELECT max(e.fecha) FROM ticket_eventos e WHERE e.ticket_id = t.id AND e.a = t.etapa) AS desde
         FROM tickets t JOIN leads l ON l.lead_key = t.lead_key
        WHERE t.abierto`,
    ),
    consulta<{ n: string }>(
      `SELECT count(*) AS n FROM interacciones
        WHERE canal = 'llamada' AND (fecha AT TIME ZONE 'Europe/Madrid')::date = (now() AT TIME ZONE 'Europe/Madrid')::date`,
    ),
  ])

  const filas: FilaHoy[] = []

  for (const f of leads) {
    const res = s(f.ultimo_resultado)
    filas.push({
      clave: `l-${f.lead_key}`,
      href: ficha(String(f.lead_key)),
      nombre: s(f.title) ?? '(sin nombre)',
      sub: sub(s(f.ciudad), s(f.nicho)),
      conWeb: f.sin_web === false,
      etapa: (res && (ETIQUETA_RESULTADO[res] ?? POR_CODIGO.get(res)?.etiqueta)) || 'Llamar',
      aviso: false,
      accion: s(f.proxima_accion) ?? 'Llamar',
      fecha: String(f.fecha),
      hora: s(f.hora),
    })
  }

  let videollamadasHoy = 0
  let ofertasEsperando = 0
  for (const t of tickets) {
    const base = {
      href: `/tickets/${t.id}`,
      nombre: s(t.title) ?? '(sin nombre)',
      sub: sub(s(t.ciudad), s(t.nicho)),
    }
    const desde = diaMadrid(String(t.desde ?? t.actualizado_at))
    if (t.pipeline === 'con_web') {
      const etapa = t.etapa as Etapa
      if (etapa === 'llamar') {
        filas.push({ ...base, clave: `t-${t.id}`, href: ficha(String(t.lead_key)), conWeb: true, etapa: 'Llamar', aviso: true, accion: 'Llamar', fecha: desde, hora: null })
      } else if (etapa === 'web_analizada') {
        filas.push({ ...base, clave: `t-${t.id}`, conWeb: true, etapa: INFO_ETAPA[etapa].etiqueta, aviso: false, accion: 'Enviar email', fecha: desde, hora: null })
      }
      continue
    }
    const etapa = t.etapa as EtapaSw
    const fila = (accion: string, fecha: string, hora: string | null, sufijo = '') =>
      filas.push({ ...base, clave: `t-${t.id}${sufijo}`, conWeb: false, etapa: INFO_SW[etapa].etiqueta, aviso: false, accion, fecha, hora })
    const vl = t.videollamada_at ? String(t.videollamada_at) : null
    if (vl && diaMadrid(vl) === hoy && (etapa === 'videollamada_agendada' || etapa === 'demo_lista')) videollamadasHoy++
    if (etapa === 'oferta_enviada' || etapa === 'seguimiento') ofertasEsperando++

    if (etapa === 'interesado') fila('Agendar videollamada', diaMadrid(String(t.creado_at)), null)
    else if (etapa === 'videollamada_agendada' || etapa === 'demo_lista') {
      if (vl && !t.confirmado_at && diaMadrid(vl) >= hoy) fila('Confirmar por WhatsApp', hoy, null, '-c')
      if (vl) fila(`Videollamada ${horaMadrid(vl)}`, diaMadrid(vl), horaMadrid(vl))
    } else if (etapa === 'videollamada_hecha') {
      fila('Enviar la oferta', diaMadrid(String(t.videollamada_hecha_at ?? desde)), null)
    } else {
      const n = Number(t.seguimientos)
      const dia = proximoSeguimiento(s(t.oferta_enviada_at), n)
      if (dia) fila(`Seguimiento de la oferta (${n + 1}.º)`, dia, null)
    }
  }

  const orden = (a: FilaHoy, b: FilaHoy) =>
    a.fecha.localeCompare(b.fecha) || (a.hora ?? '99').localeCompare(b.hora ?? '99') || a.nombre.localeCompare(b.nombre, 'es')
  filas.sort(orden)
  return {
    hoy,
    vencido: filas.filter((f) => f.fecha < hoy),
    deHoy: filas.filter((f) => f.fecha === hoy),
    proximos: filas.filter((f) => f.fecha > hoy && f.fecha <= limite),
    llamadasHoy: Number(llamadas[0]?.n ?? 0),
    videollamadasHoy,
    ofertasEsperando,
  }
}
