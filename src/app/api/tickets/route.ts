/**
 * Tablero de tickets (leads CON web).
 *
 *   GET  → tickets abiertos. Antes aplica el paso automático a «Llamar»
 *          (`movidos`: cuántos acaban de pasar, para el aviso).
 *   POST { leadKey } → «Nuevo»: crea el ticket y la tarea `analizar`
 *          pendiente, y devuelve el comando que hay que pegar en Claude Code.
 *
 * Ver `lib/tickets.ts` y `lib/tickets-db.ts`.
 */

import { NextResponse } from 'next/server'
import { comandoAnalizar } from '@/lib/tickets'
import { crearTicket, listarTablero } from '@/lib/tickets-db'
import { exigirSesion, leerCuerpo, malaPeticion, responderError } from '@/lib/tickets-api'

const RE_LEAD_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/

export async function GET() {
  const sin = await exigirSesion()
  if (sin) return sin
  try {
    return NextResponse.json(await listarTablero())
  } catch (e) {
    return responderError(e, 'tablero')
  }
}

export async function POST(peticion: Request) {
  const sin = await exigirSesion()
  if (sin) return sin
  const cuerpo = await leerCuerpo(peticion)
  if (!cuerpo) return malaPeticion('Cuerpo ilegible.')
  const { leadKey } = cuerpo
  if (typeof leadKey !== 'string' || !RE_LEAD_KEY.test(leadKey)) return malaPeticion('lead_key inválido.')
  try {
    const ticket = await crearTicket(leadKey)
    return NextResponse.json({ ok: true, ticket, comando: comandoAnalizar(leadKey) }, { status: 201 })
  } catch (e) {
    return responderError(e, 'crear')
  }
}
