/**
 * «Email de contacto» (0005, 07/12/2026): POST { email }. Ysst corrige o pone
 * a mano el email del negocio. Vacío = sin email. Queda «Robinson sin
 * comprobar» hasta que alguien lo mire. No es un movimiento: no lleva versión.
 */

import { NextResponse } from 'next/server'
import { normalizarEmailContacto } from '@/lib/tickets'
import { guardarEmailContacto } from '@/lib/tickets-db'
import { exigirSesion, idDeRuta, leerCuerpo, malaPeticion, responderError } from '@/lib/tickets-api'

export async function POST(peticion: Request, { params }: { params: Promise<{ id: string }> }) {
  const sin = await exigirSesion()
  if (sin) return sin
  const id = await idDeRuta(params)
  if (!id) return malaPeticion('Ticket inválido.')
  const cuerpo = await leerCuerpo(peticion)
  if (!cuerpo) return malaPeticion('Petición inválida.')
  const v = normalizarEmailContacto(cuerpo.email)
  if (!v) return malaPeticion('Ese email no tiene forma de email.')
  try {
    const ticket = await guardarEmailContacto(id, v.email)
    return NextResponse.json({ ok: true, ticket })
  } catch (e) {
    return responderError(e, 'email-contacto')
  }
}
