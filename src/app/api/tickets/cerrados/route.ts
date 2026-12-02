/** Tickets cerrados (cliente, descartado, no interesado). Solo lectura. */

import { NextResponse } from 'next/server'
import { listarCerrados } from '@/lib/tickets-db'
import { exigirSesion, responderError } from '@/lib/tickets-api'

export async function GET() {
  const sin = await exigirSesion()
  if (sin) return sin
  try {
    return NextResponse.json({ tickets: await listarCerrados() })
  } catch (e) {
    return responderError(e, 'cerrados')
  }
}
