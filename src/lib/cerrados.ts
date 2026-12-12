/**
 * «Tickets cerrados» (lienzo «Cerrados», 12/12/2026): Sin web y Con web en
 * una tabla. SOLO SERVIDOR. Solo lectura.
 */

import { consulta } from './db'
import { ETIQUETA_MOTIVO, esMotivoNo } from './sin-web'

export type Cierre = 'cliente' | 'perdido' | 'en_pausa' | 'descartado' | 'no_interesado'
export const CIERRES: [Cierre, string, string][] = [
  ['cliente', 'Cliente', 'chip si'],
  ['perdido', 'Perdido', 'chip no'],
  ['en_pausa', 'En pausa', 'chip solid'],
  ['descartado', 'Descartado', 'chip no'],
  ['no_interesado', 'No interesado', 'chip no'],
]

export type FilaCerrada = {
  id: number
  pipeline: 'sin_web' | 'con_web'
  etapa: Cierre
  nombre: string
  lugar: string
  web: string | null
  motivo: string
  peligro: boolean
  cerradoAt: string | null
  pausaHasta: string | null
}

const euros = (v: unknown) =>
  v == null ? '—' : `${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 }).format(Number(v))} €`

const dominio = (url: string | null) => {
  if (!url) return null
  try {
    return new URL(url.startsWith('http') ? url : `https://${url}`).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export async function listarCerradosTodos(): Promise<FilaCerrada[]> {
  const filas = await consulta<Record<string, unknown>>(
    `SELECT t.id, t.pipeline, t.etapa, t.lead_key, t.cerrado_at, t.motivo_cierre, t.motivo_perdida,
            t.pausa_hasta::text AS pausa_hasta, t.cliente_alta, t.cliente_cuota,
            l.title, l.nicho, COALESCE(l.ciudad_real, l.ciudad) AS ciudad, l.website
       FROM tickets t JOIN leads l ON l.lead_key = t.lead_key
      WHERE NOT t.abierto
      ORDER BY t.cerrado_at DESC NULLS LAST, t.id DESC`,
  )
  return filas.map((f) => {
    const etapa = f.etapa as Cierre
    const nota = typeof f.motivo_cierre === 'string' && f.motivo_cierre !== etapa ? f.motivo_cierre : null
    const motivoNo = esMotivoNo(f.motivo_perdida) ? f.motivo_perdida : null
    let motivo: string
    if (etapa === 'cliente') motivo = `Alta ${euros(f.cliente_alta)} · ${euros(f.cliente_cuota)}/mes`
    else if (motivoNo) motivo = nota ? `${ETIQUETA_MOTIVO[motivoNo]}: ${nota}` : ETIQUETA_MOTIVO[motivoNo]
    else motivo = nota ?? '—'
    const pipeline = f.pipeline === 'sin_web' ? 'sin_web' : 'con_web'
    return {
      id: Number(f.id),
      pipeline,
      etapa,
      nombre: (f.title as string | null) ?? String(f.lead_key),
      lugar: [f.ciudad, f.nicho].filter(Boolean).join(' · '),
      web: pipeline === 'con_web' ? dominio((f.website as string | null) ?? null) : null,
      motivo: pipeline === 'con_web' && etapa === 'cliente' && f.cliente_alta == null ? (nota ?? '—') : motivo,
      peligro: motivoNo === 'no_contactar',
      cerradoAt: f.cerrado_at ? new Date(f.cerrado_at as string).toISOString() : null,
      pausaHasta: (f.pausa_hasta as string | null) ?? null,
    }
  })
}
