/**
 * Kanban de tickets (leads CON web, 02/12/2026). Al cargar se aplica el paso
 * automático a «Llamar» (`pasar_a_llamar()` dentro de `listarTablero`): no hay
 * pg_cron, así que es esta pantalla la que lo dispara.
 *
 * Los leads SIN web siguen en la cola de llamadas de siempre (`/`).
 */

import { redirect } from 'next/navigation'
import { Tablero } from '@/components/tickets/tablero'
import { listarTablero } from '@/lib/tickets-db'
import { hayUsuario } from '@/lib/supabase/servidor'

export const dynamic = 'force-dynamic'

export const metadata = { title: 'Tickets · Prospección' }

export default async function PaginaTickets() {
  if (!(await hayUsuario())) redirect('/login')
  const { movidos, tickets } = await listarTablero()
  // La hora del servidor viaja como dato: «días en la columna» sale igual en
  // el HTML y en la hidratación.
  return <Tablero tickets={tickets} movidos={movidos} ahora={new Date().toISOString()} />
}
