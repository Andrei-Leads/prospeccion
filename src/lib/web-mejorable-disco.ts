/**
 * Marca manual «🌐 Web mejorable» (ver `web-mejorable.ts`). Solo servidor.
 *
 * Desde el 01/12/2026 vive en la tabla `webs_mejorables` (jsonb) de Supabase,
 * no en `data/webs-mejorables/`. El jsonb guarda lo mismo que el JSON de antes
 * (`lead_key`, `motivo`, `url`, `nota`, `fecha`).
 */

import { consulta } from './db'
import { normalizarWebMejorable, type WebMejorable } from './web-mejorable'

/** place_id de Google. */
export const RE_LEAD_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/

export async function getWebMejorable(leadKey: string): Promise<WebMejorable | null> {
  if (!RE_LEAD_KEY.test(leadKey)) return null
  const [fila] = await consulta<{ datos: unknown }>('SELECT datos FROM webs_mejorables WHERE lead_key = $1', [leadKey])
  return fila ? normalizarWebMejorable(fila.datos) : null
}

/** Todas las marcas, más recientes primero. */
export async function listarWebsMejorables(): Promise<{ leadKey: string; marca: WebMejorable }[]> {
  const filas = await consulta<{ lead_key: string; datos: unknown }>('SELECT lead_key, datos FROM webs_mejorables')
  return filas
    .map((f) => {
      const marca = normalizarWebMejorable(f.datos)
      return marca ? { leadKey: f.lead_key, marca } : null
    })
    .filter((x): x is { leadKey: string; marca: WebMejorable } => x !== null)
    .sort((a, b) => b.marca.fecha.localeCompare(a.marca.fecha) || a.leadKey.localeCompare(b.leadKey))
}

/** De estos leads, los que están marcados. */
export async function marcadosEntre(leadKeys: string[]): Promise<Set<string>> {
  if (leadKeys.length === 0) return new Set()
  const filas = await consulta<{ lead_key: string; datos: unknown }>(
    'SELECT lead_key, datos FROM webs_mejorables WHERE lead_key = ANY($1::text[])',
    [leadKeys],
  )
  return new Set(filas.filter((f) => normalizarWebMejorable(f.datos)).map((f) => f.lead_key))
}

export async function guardarWebMejorable(leadKey: string, marca: WebMejorable): Promise<void> {
  if (!RE_LEAD_KEY.test(leadKey)) throw new Error('lead_key inválido')
  await consulta(
    `INSERT INTO webs_mejorables (lead_key, datos) VALUES ($1, $2::jsonb)
     ON CONFLICT (lead_key) DO UPDATE SET datos = EXCLUDED.datos, actualizado_at = now()`,
    [leadKey, JSON.stringify({ lead_key: leadKey, ...marca })],
  )
}

export async function quitarWebMejorable(leadKey: string): Promise<void> {
  if (!RE_LEAD_KEY.test(leadKey)) throw new Error('lead_key inválido')
  await consulta('DELETE FROM webs_mejorables WHERE lead_key = $1', [leadKey])
}
