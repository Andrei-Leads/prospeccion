/** La alerta «pasó a Llamar» ya se vio: POST sin cuerpo. No cambia la versión. */

import { NextResponse } from 'next/server'
import { marcarAvisoVisto } from '@/lib/tickets-db'
import { exigirSesion, idDeRuta, malaPeticion, responderError } from '@/lib/tickets-api'

export async function POST(_peticion: Request, { params }: { params: Promise<{ id: string }> }) {
  const sin = await exigirSesion()
  if (sin) return sin
  const id = await idDeRuta(params)
  if (!id) return malaPeticion('Ticket inválido.')
  try {
    await marcarAvisoVisto(id)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return responderError(e, 'aviso-visto')
  }
}
