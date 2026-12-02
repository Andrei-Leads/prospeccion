/**
 * Captura del móvil de la web de un lead (`data/metricas-web/capturas/`), la
 * que hace `scripts/metricas_web.py`. Solo lectura; el lead_key se valida antes
 * de tocar el disco, así que no se puede salir de esa carpeta.
 *
 * Solo funciona en la app local: las imágenes no se suben a la nube. En Vercel
 * no existe la carpeta y responde 404 (la ficha lo trata como «sin captura»).
 */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { RE_LEAD_KEY } from '@/lib/metricas-web-disco'
import { hayUsuario } from '@/lib/supabase/servidor'

const CARPETA_CAPTURAS = path.resolve(process.cwd(), '..', 'data', 'metricas-web', 'capturas')

export async function GET(_peticion: Request, { params }: { params: Promise<{ leadKey: string }> }) {
  if (!(await hayUsuario())) return Response.json({ error: 'Sin sesión. Vuelve a entrar.' }, { status: 401 })
  const { leadKey } = await params
  if (!RE_LEAD_KEY.test(leadKey)) return new Response('lead_key inválido', { status: 400 })
  try {
    const imagen = await readFile(path.join(CARPETA_CAPTURAS, `${leadKey}.jpg`))
    return new Response(new Uint8Array(imagen), {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=300' },
    })
  } catch {
    return new Response('Sin captura', { status: 404 })
  }
}
