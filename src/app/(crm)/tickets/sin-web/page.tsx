/** Tablero «Tickets · Sin web» (rediseño v2, 12/12/2026). */

import { redirect } from 'next/navigation'
import { TableroSinWeb } from '@/components/v2/tablero-sw'
import { listarSinWeb } from '@/lib/sin-web-db'
import { hayUsuario } from '@/lib/supabase/servidor'

export const dynamic = 'force-dynamic'

export const metadata = { title: 'Tickets · Sin web · Prospección' }

export default async function PaginaTicketsSinWeb() {
  if (!(await hayUsuario())) redirect('/login')
  const tickets = await listarSinWeb()
  return <TableroSinWeb tickets={tickets} />
}
