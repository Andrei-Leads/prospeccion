/**
 * Lectura de `data/fichas/<lead_key>.json` (ver `investigacion.ts`). Solo
 * servidor: usa `node:fs`.
 *
 * Que falte el archivo es lo normal (el lead aún no se ha investigado), no un
 * error: se devuelve `null` y la ficha dice «sin investigar».
 */

import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import {
  normalizarInvestigacion,
  resumir,
  type Investigacion,
  type ResumenInvestigacion,
} from './investigacion'

/** La app se arranca desde `web/`; el repo es el padre. */
const CARPETA = path.resolve(process.cwd(), '..', 'data', 'fichas')

/** place_id de Google. Además de validar, impide salir de la carpeta con `../`. */
const RE_LEAD_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/

export async function getInvestigacion(leadKey: string): Promise<Investigacion | null> {
  if (!RE_LEAD_KEY.test(leadKey)) return null
  try {
    const crudo = await readFile(path.join(CARPETA, `${leadKey}.json`), 'utf8')
    return normalizarInvestigacion(JSON.parse(crudo))
  } catch {
    // Sin archivo (lo normal) o JSON a medio escribir por un agente: «sin investigar».
    return null
  }
}

/** Resúmenes de los leads que tienen archivo. Un `readdir` y solo se leen los que existen. */
export async function resumenesInvestigacion(
  leadKeys: string[],
): Promise<Map<string, ResumenInvestigacion>> {
  const resultado = new Map<string, ResumenInvestigacion>()
  let presentes: Set<string>
  try {
    presentes = new Set(await readdir(CARPETA))
  } catch {
    return resultado
  }

  await Promise.all(
    leadKeys
      .filter((k) => presentes.has(`${k}.json`))
      .map(async (k) => {
        const inv = await getInvestigacion(k)
        if (inv) resultado.set(k, resumir(inv))
      }),
  )
  return resultado
}
