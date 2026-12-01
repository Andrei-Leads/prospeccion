/**
 * Lectura y escritura de `data/webs-mejorables/<lead_key>.json` (ver
 * `web-mejorable.ts`). Solo servidor: usa `node:fs`.
 *
 * 🔴 No toca la base de datos. La marca vive solo en disco.
 */

import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { normalizarWebMejorable, type WebMejorable } from './web-mejorable'

/** La app se arranca desde `web/`; el repo es el padre. */
const CARPETA = path.resolve(process.cwd(), '..', 'data', 'webs-mejorables')

/** place_id de Google. Además de validar, impide salir de la carpeta con `../`. */
export const RE_LEAD_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/

const archivo = (leadKey: string) => path.join(CARPETA, `${leadKey}.json`)

export async function getWebMejorable(leadKey: string): Promise<WebMejorable | null> {
  if (!RE_LEAD_KEY.test(leadKey)) return null
  try {
    return normalizarWebMejorable(JSON.parse(await readFile(archivo(leadKey), 'utf8')))
  } catch {
    // Sin archivo es lo normal: el lead no está marcado.
    return null
  }
}

/** Todas las marcas, más recientes primero. */
export async function listarWebsMejorables(): Promise<{ leadKey: string; marca: WebMejorable }[]> {
  let nombres: string[]
  try {
    nombres = await readdir(CARPETA)
  } catch {
    return []
  }
  const todas = await Promise.all(
    nombres
      .filter((n) => n.endsWith('.json'))
      .map(async (n) => {
        const leadKey = n.slice(0, -5)
        const marca = await getWebMejorable(leadKey)
        return marca ? { leadKey, marca } : null
      }),
  )
  return todas
    .filter((x): x is { leadKey: string; marca: WebMejorable } => x !== null)
    .sort((a, b) => b.marca.fecha.localeCompare(a.marca.fecha) || a.leadKey.localeCompare(b.leadKey))
}

/** Qué leads de esta lista están marcados. Un `readdir` y solo se leen los
 *  que tienen archivo: uno inválido no cuenta, igual que en la ficha. */
export async function marcadosEntre(leadKeys: string[]): Promise<Set<string>> {
  let presentes: Set<string>
  try {
    presentes = new Set(await readdir(CARPETA))
  } catch {
    return new Set()
  }
  const candidatos = leadKeys.filter((k) => presentes.has(`${k}.json`))
  const validos = await Promise.all(candidatos.map(async (k) => ((await getWebMejorable(k)) ? k : null)))
  return new Set(validos.filter((k): k is string => k !== null))
}

/** Escritura atómica: a un temporal y `rename`, para no dejar nunca un JSON a medias. */
export async function guardarWebMejorable(leadKey: string, marca: WebMejorable): Promise<void> {
  if (!RE_LEAD_KEY.test(leadKey)) throw new Error('lead_key inválido')
  await mkdir(CARPETA, { recursive: true })
  const tmp = path.join(CARPETA, `.${leadKey}.${process.pid}.tmp`)
  await writeFile(tmp, JSON.stringify({ lead_key: leadKey, ...marca }, null, 1) + '\n', 'utf8')
  await rename(tmp, archivo(leadKey))
}

export async function quitarWebMejorable(leadKey: string): Promise<void> {
  if (!RE_LEAD_KEY.test(leadKey)) throw new Error('lead_key inválido')
  try {
    await unlink(archivo(leadKey))
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
  }
}
