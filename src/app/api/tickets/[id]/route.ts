/** Un ticket con su historial, todas las versiones de sus informes y sus tareas. */

import { NextResponse } from 'next/server'
import { obtenerTicket } from '@/lib/tickets-db'
import { exigirSesion, idDeRuta, malaPeticion, responderError } from '@/lib/tickets-api'

export async function GET(_peticion: Request, { params }: { params: Promise<{ id: string }> }) {
  const sin = await exigirSesion()
  if (sin) return sin
  const id = await idDeRuta(params)
  if (!id) return malaPeticion('Ticket inválido.')
  try {
    const ticket = await obtenerTicket(id)
    if (!ticket) return NextResponse.json({ error: 'El ticket no existe.' }, { status: 404 })
    return NextResponse.json({ ticket })
  } catch (e) {
    return responderError(e, 'detalle')
  }
}
