/**
 * Lectura de `data/metricas-web/` (ver `metricas-web.ts`). Solo servidor.
 * Que falte el archivo es lo normal (web sin medir): se devuelve null.
 */

import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { normalizarMetricas, resumirMetricas, type MetricasWeb, type ResumenMetricas } from './metricas-web'

/** La app se arranca desde `web/`; el repo es el padre. */
export const CARPETA_METRICAS = path.resolve(process.cwd(), '..', 'data', 'metricas-web')

/** place_id de Google. Además de validar, impide salir de la carpeta con `../`. */
export const RE_LEAD_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/

export async function getMetricas(leadKey: string): Promise<MetricasWeb | null> {
  if (!RE_LEAD_KEY.test(leadKey)) return null
  try {
    return normalizarMetricas(JSON.parse(await readFile(path.join(CARPETA_METRICAS, `${leadKey}.json`), 'utf8')))
  } catch {
    return null
  }
}

export async function resumenesMetricas(leadKeys: string[]): Promise<Map<string, ResumenMetricas>> {
  const resultado = new Map<string, ResumenMetricas>()
  let presentes: Set<string>
  try {
    presentes = new Set(await readdir(CARPETA_METRICAS))
  } catch {
    return resultado
  }
  await Promise.all(
    leadKeys
      .filter((k) => presentes.has(`${k}.json`))
      .map(async (k) => {
        const m = await getMetricas(k)
        if (m) resultado.set(k, resumirMetricas(m))
      }),
  )
  return resultado
}
