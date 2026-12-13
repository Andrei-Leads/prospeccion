/**
 * Detalle de un ticket. Con web: la página de siempre (`DetalleTicket`).
 * Sin web (rediseño v2, 12/12/2026): `TicketSinWeb`, con la acción de cada
 * etapa (agendar, construir la demo, videollamada, oferta, seguimiento).
 */

import { notFound, redirect } from 'next/navigation'
import { DetalleTicket } from '@/components/tickets/detalle'
import { TicketSinWeb, type InformeResumen, type TareaResumenSw } from '@/components/v2/ticket-sw'
import { obtenerTicket } from '@/lib/tickets-db'
import { mensajeConfirmacion, pipelineDeTicket, ticketSinWeb } from '@/lib/sin-web-db'
import { briefDeLead, lineaDeTiempo, ticketDeLead } from '@/lib/ficha-v2'
import { consulta } from '@/lib/db'
import { hayUsuario } from '@/lib/supabase/servidor'
// Cerrado como «Cliente»: «Cliente en Clientes ›» (fase 4). Nunca falla.
import { clienteDeLead } from '@/lib/clientes/crm'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return { title: `Ticket ${id} · Prospección` }
}

export default async function PaginaTicket({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ agendar?: string }>
}) {
  if (!(await hayUsuario())) redirect('/login')
  const [{ id }, { agendar }] = await Promise.all([params, searchParams])
  if (!/^\d{1,12}$/.test(id) || Number(id) < 1) notFound()
  const n = Number(id)

  if ((await pipelineDeTicket(n)) === 'sin_web') {
    const t = await ticketSinWeb(n)
    if (!t) notFound()
    const [brief, ticketLead, tiempo, informes, tareas, pila, cliente] = await Promise.all([
      briefDeLead(t.leadKey),
      ticketDeLead(t.leadKey),
      lineaDeTiempo(t.leadKey),
      consulta<{ tipo: string; version: number; creado_at: Date; creado_por: string; contenido_md: string }>(
        'SELECT tipo, version, creado_at, creado_por, contenido_md FROM informes WHERE ticket_id = $1 ORDER BY tipo, version DESC',
        [n],
      ),
      consulta<{ tipo: string; estado: string; intentos: number; creado_at: Date; error: string | null }>(
        'SELECT tipo, estado, intentos, creado_at, error FROM tareas_claude WHERE ticket_id = $1 ORDER BY id DESC LIMIT 5',
        [n],
      ),
      // Nombre de pila para el mensaje de confirmación: el dueño de la investigación, si lo hay.
      consulta<{ nombre: string | null }>(
        "SELECT split_part(datos->'posible_dueno'->>'nombre', ' ', 1) AS nombre FROM fichas WHERE lead_key = $1",
        [t.leadKey],
      ).catch(() => []),
      t.etapa === 'cliente' ? clienteDeLead(t.leadKey) : null,
    ])
    const inf: InformeResumen[] = informes.map((i) => ({
      tipo: i.tipo,
      version: Number(i.version),
      creadoAt: new Date(i.creado_at).toISOString(),
      creadoPor: i.creado_por,
      contenido: i.contenido_md,
    }))
    const tar: TareaResumenSw[] = tareas.map((x) => ({
      tipo: x.tipo,
      estado: x.estado,
      intentos: Number(x.intentos),
      creadoAt: new Date(x.creado_at).toISOString(),
      error: x.error,
    }))
    return (
      <TicketSinWeb
        key={`${t.id}-${t.version}`}
        t={t}
        brief={brief}
        ticketLead={ticketLead}
        eventos={tiempo.eventos}
        quedaste={tiempo.quedaste}
        informes={inf}
        tareas={tar}
        mensaje={mensajeConfirmacion(pila[0]?.nombre || null, t)}
        ahora={new Date().toISOString()}
        agendar={agendar === '1'}
        clienteId={cliente?.id ?? null}
      />
    )
  }

  const ticket = await obtenerTicket(n)
  if (!ticket) notFound()
  const cliente = ticket.etapa === 'cliente' ? await clienteDeLead(ticket.leadKey) : null
  return (
    <DetalleTicket
      key={`${ticket.id}-${ticket.version}`}
      ticket={ticket}
      ahora={new Date().toISOString()}
      clienteId={cliente?.id ?? null}
    />
  )
}
