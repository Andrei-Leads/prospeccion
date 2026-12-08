/**
 * «Enviar» (08/12/2026): POST { version, versionEmail, robinson }. Envía el
 * último borrador del email del ticket, tal cual, por la API de Zoho Mail
 * (`lib/zoho.ts`) a `tickets.email_contacto`, y pasa el ticket a «Email
 * enviado» con una nota en el historial. Si Zoho falla, nada cambia.
 *
 * «Marcar como enviado» (`email-enviado`) sigue para cuando Ysst lo envía a
 * mano desde Zoho.
 */

import { NextResponse } from 'next/server'
import { EnviadoSinMarcar, EnvioRechazado, enviarEmailDelTicket } from '@/lib/tickets-db'
import { textoParaEnviar } from '@/lib/tickets'
import { ErrorZoho, enviarEmail, zohoConfigurado } from '@/lib/zoho'
import { esVersion, exigirSesion, idDeRuta, leerCuerpo, malaPeticion, responderError } from '@/lib/tickets-api'

export async function POST(peticion: Request, { params }: { params: Promise<{ id: string }> }) {
  const sin = await exigirSesion()
  if (sin) return sin
  const id = await idDeRuta(params)
  if (!id) return malaPeticion('Ticket inválido.')
  const c = await leerCuerpo(peticion)
  if (!c || !esVersion(c.version)) return malaPeticion('Falta la versión del ticket.')
  if (!esVersion(c.versionEmail)) return malaPeticion('Falta la versión del email.')
  if (!zohoConfigurado())
    return NextResponse.json(
      { error: 'El envío desde la app aún no está configurado (faltan las claves de Zoho en Vercel).' },
      { status: 503 },
    )
  try {
    const ticket = await enviarEmailDelTicket(
      id,
      { version: c.version, versionEmail: c.versionEmail, robinson: c.robinson === true },
      ({ para, asunto, cuerpo }) => enviarEmail({ para, asunto, texto: textoParaEnviar(cuerpo) }),
    )
    return NextResponse.json({ ok: true, ticket })
  } catch (e) {
    if (e instanceof EnviadoSinMarcar)
      return NextResponse.json({ error: e.message, tipo: 'enviado_sin_marcar', recargar: false }, { status: 500 })
    if (e instanceof EnvioRechazado)
      return NextResponse.json({ error: e.message, recargar: e.recargar }, { status: e.status })
    if (e instanceof ErrorZoho) return NextResponse.json({ error: e.message }, { status: 502 })
    if ((e as { code?: unknown })?.code === '55P03')
      return NextResponse.json({ error: 'Este email ya se está enviando. Espera unos segundos.' }, { status: 409 })
    return responderError(e, 'enviar-email')
  }
}
