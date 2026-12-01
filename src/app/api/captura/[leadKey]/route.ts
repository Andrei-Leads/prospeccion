/**
 * Captura del móvil de la web de un lead (`data/metricas-web/capturas/`), la
 * que hace `scripts/metricas_web.py`. Solo lectura; el lead_key se valida antes
 * de tocar el disco, así que no se puede salir de esa carpeta.
 */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { CARPETA_METRICAS, RE_LEAD_KEY } from '@/lib/metricas-web-disco'

export async function GET(_peticion: Request, { params }: { params: Promise<{ leadKey: string }> }) {
  const { leadKey } = await params
  if (!RE_LEAD_KEY.test(leadKey)) return new Response('lead_key inválido', { status: 400 })
  try {
    const imagen = await readFile(path.join(CARPETA_METRICAS, 'capturas', `${leadKey}.jpg`))
    return new Response(new Uint8Array(imagen), {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=300' },
    })
  } catch {
    return new Response('Sin captura', { status: 404 })
  }
}
