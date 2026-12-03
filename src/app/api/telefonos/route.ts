/**
 * Búsqueda por teléfono (3/12/2026).
 *
 *   GET /api/telefonos          → índice completo `{ filas: FilaTelefono[] }`.
 *   GET /api/telefonos?tel=…    → coincidencias exactas en la base (respaldo).
 *
 * El índice lleva `ETag`: el navegador lo revalida y, si nada cambió, la
 * respuesta es un 304 sin cuerpo. `private, no-cache`: datos personales, nunca
 * en una caché compartida, y siempre se pregunta antes de reutilizarlo.
 */

import { createHash } from 'node:crypto'
import { hayUsuario } from '@/lib/supabase/servidor'
import { buscarTelefonoEnBase, indiceTelefonos } from '@/lib/telefonos-db'

export const dynamic = 'force-dynamic'

const CABECERAS = { 'Cache-Control': 'private, no-cache' }

export async function GET(peticion: Request) {
  if (!(await hayUsuario())) return Response.json({ error: 'Sin sesión. Vuelve a entrar.' }, { status: 401 })

  const tel = new URL(peticion.url).searchParams.get('tel')
  if (tel !== null) {
    return Response.json({ filas: await buscarTelefonoEnBase(tel) }, { headers: { 'Cache-Control': 'private, no-store' } })
  }

  const cuerpo = JSON.stringify({ filas: await indiceTelefonos() })
  const etag = `"${createHash('sha1').update(cuerpo).digest('base64url')}"`
  if (peticion.headers.get('if-none-match') === etag) {
    return new Response(null, { status: 304, headers: { ...CABECERAS, ETag: etag } })
  }
  return new Response(cuerpo, {
    headers: { ...CABECERAS, ETag: etag, 'Content-Type': 'application/json; charset=utf-8' },
  })
}
