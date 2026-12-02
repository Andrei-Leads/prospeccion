/**
 * «Marcar como enviado»: POST { version }. Claude solo redacta el borrador;
 * Ysst lo envía desde su correo y pulsa aquí. Pasa el ticket de «Web
 * analizada» a «Email enviado» y arranca la cuenta de 2 días laborables.
 */

import { NextResponse } from 'next/server'
import { marcarEmailEnviado } from '@/lib/tickets-db'
import { esVersion, exigirSesion, idDeRuta, leerCuerpo, malaPeticion, responderError } from '@/lib/tickets-api'

export async function POST(peticion: Request, { params }: { params: Promise<{ id: string }> }) {
  const sin = await exigirSesion()
  if (sin) return sin
  const id = await idDeRuta(params)
  if (!id) return malaPeticion('Ticket inválido.')
  const cuerpo = await leerCuerpo(peticion)
  if (!cuerpo || !esVersion(cuerpo.version)) return malaPeticion('Falta la versión del ticket.')
  try {
    return NextResponse.json({ ok: true, ticket: await marcarEmailEnviado(id, cuerpo.version) })
  } catch (e) {
    return responderError(e, 'email-enviado')
  }
}
