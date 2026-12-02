/**
 * Fichas de investigación (ver `investigacion.ts`). Solo servidor.
 *
 * Desde el 01/12/2026 viven en la tabla `fichas` (jsonb) de Supabase, no en
 * `data/fichas/`. El nombre del archivo se mantiene para no tocar a quien lo
 * importa. Los agentes siguen escribiendo los JSON en `data/fichas/`: las
 * fichas nuevas NO llegan a la app hasta que exista un script que las suba
 * (solo INSERT/UPDATE en `fichas`). 🔴 No usar `scripts/copiar-a-supabase.ts`
 * para eso: es de uso único.
 */

import { consulta } from './db'
import {
  normalizarInvestigacion,
  resumir,
  type Investigacion,
  type ResumenInvestigacion,
} from './investigacion'

/** place_id de Google. */
const RE_LEAD_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/

export async function getInvestigacion(leadKey: string): Promise<Investigacion | null> {
  if (!RE_LEAD_KEY.test(leadKey)) return null
  const [fila] = await consulta<{ datos: unknown }>('SELECT datos FROM fichas WHERE lead_key = $1', [leadKey])
  return fila ? normalizarInvestigacion(fila.datos) : null
}

/** Resúmenes de los leads que tienen ficha. Una sola consulta. */
export async function resumenesInvestigacion(
  leadKeys: string[],
): Promise<Map<string, ResumenInvestigacion>> {
  const resultado = new Map<string, ResumenInvestigacion>()
  if (leadKeys.length === 0) return resultado
  const filas = await consulta<{ lead_key: string; datos: unknown }>(
    'SELECT lead_key, datos FROM fichas WHERE lead_key = ANY($1::text[])',
    [leadKeys],
  )
  for (const f of filas) {
    const inv = normalizarInvestigacion(f.datos)
    if (inv) resultado.set(f.lead_key, resumir(inv))
  }
  return resultado
}
