/**
 * «Hoy» (rediseño v2, opción 2A «lista», 12/12/2026): la pantalla de entrada.
 * La cola de llamadas Sin web pasó a `/llamar`.
 */

import { redirect } from 'next/navigation'
import { hayUsuario } from '@/lib/supabase/servidor'
import { cargarHoy } from '@/lib/hoy'
import { PantallaHoy } from '@/components/v2/hoy'

export const dynamic = 'force-dynamic'

export default async function PaginaHoy() {
  if (!(await hayUsuario())) redirect('/login')
  const hoy = await cargarHoy()
  return <PantallaHoy datos={hoy} ahora={new Date().toISOString()} />
}
