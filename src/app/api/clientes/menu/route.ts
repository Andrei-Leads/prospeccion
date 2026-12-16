/**
 * GET /api/clientes/menu → los contadores de la barra de Clientes (y el punto
 * rojo del selector en el CRM: `alerta`). La barra los pide al cambiar de
 * pantalla: el layout no se vuelve a pintar al navegar.
 */

import { hayUsuario } from '@/lib/supabase/servidor'
import { contadoresMenu } from '@/lib/clientes/consultas'

export const dynamic = 'force-dynamic'

export async function GET() {
  if (!(await hayUsuario())) return Response.json({ error: 'Sin sesión. Vuelve a entrar.' }, { status: 401 })
  try {
    return Response.json(await contadoresMenu(), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (e) {
    console.error('[clientes/menu]', e)
    return Response.json({ error: 'No se han podido leer los contadores.' }, { status: 500 })
  }
}
