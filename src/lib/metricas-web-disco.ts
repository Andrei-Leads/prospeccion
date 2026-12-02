/**
 * Métricas de la web de un lead (ver `metricas-web.ts`). Solo servidor.
 *
 * Desde el 01/12/2026 viven en la tabla `metricas_web` (jsonb) de Supabase,
 * no en `data/metricas-web/`. Las capturas (imágenes) NO van a la base: siguen
 * en `data/metricas-web/capturas/` y solo se ven en la app local.
 */

import { consulta } from './db'
import { normalizarMetricas, resumirMetricas, type MetricasWeb, type ResumenMetricas } from './metricas-web'

/** place_id de Google. */
export const RE_LEAD_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/

export async function getMetricas(leadKey: string): Promise<MetricasWeb | null> {
  if (!RE_LEAD_KEY.test(leadKey)) return null
  const [fila] = await consulta<{ datos: unknown }>('SELECT datos FROM metricas_web WHERE lead_key = $1', [leadKey])
  return fila ? normalizarMetricas(fila.datos) : null
}

export async function resumenesMetricas(leadKeys: string[]): Promise<Map<string, ResumenMetricas>> {
  const resultado = new Map<string, ResumenMetricas>()
  if (leadKeys.length === 0) return resultado
  const filas = await consulta<{ lead_key: string; datos: unknown }>(
    'SELECT lead_key, datos FROM metricas_web WHERE lead_key = ANY($1::text[])',
    [leadKeys],
  )
  for (const f of filas) {
    const m = normalizarMetricas(f.datos)
    if (m) resultado.set(f.lead_key, resumirMetricas(m))
  }
  return resultado
}
