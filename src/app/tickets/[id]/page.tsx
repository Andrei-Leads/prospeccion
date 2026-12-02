/**
 * Detalle de un ticket: qué toca ahora (comando para Claude, email, llamada),
 * los movimientos permitidos, los informes con todas sus versiones y el
 * historial. Página propia, no un panel lateral: se abre desde el móvil y se
 * comparte el enlace.
 */

import { notFound, redirect } from 'next/navigation'
import { DetalleTicket } from '@/components/tickets/detalle'
import { obtenerTicket } from '@/lib/tickets-db'
import { hayUsuario } from '@/lib/supabase/servidor'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return { title: `Ticket ${id} · Prospección` }
}

export default async function PaginaTicket({ params }: { params: Promise<{ id: string }> }) {
  if (!(await hayUsuario())) redirect('/login')
  const { id } = await params
  if (!/^\d{1,12}$/.test(id) || Number(id) < 1) notFound()
  const ticket = await obtenerTicket(Number(id))
  if (!ticket) notFound()
  return <DetalleTicket key={`${ticket.id}-${ticket.version}`} ticket={ticket} ahora={new Date().toISOString()} />
}
