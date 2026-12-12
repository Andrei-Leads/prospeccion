/**
 * GET /api/menu → los números de la barra lateral (rediseño v2). La barra los
 * pide al cambiar de pantalla: el layout no se vuelve a pintar al navegar.
 */

import { hayUsuario } from '@/lib/supabase/servidor'
import { contadores } from '@/lib/menu'
import { cargarHoy } from '@/lib/hoy'

export const dynamic = 'force-dynamic'

export async function GET() {
  if (!(await hayUsuario())) return Response.json({ error: 'Sin sesión. Vuelve a entrar.' }, { status: 401 })
  const [c, h] = await Promise.all([contadores(), cargarHoy()])
  return Response.json(
    { ...c, hoy: h.vencido.length + h.deHoy.length, vencidos: h.vencido.length },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
