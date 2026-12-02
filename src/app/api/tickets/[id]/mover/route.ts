/**
 * Mover un ticket: POST { a, version, nota? }.
 *
 * `version` es la que tenía el ticket cuando se pintó la pantalla: si otra
 * pestaña (o el paso automático a «Llamar») lo movió entre medias, la base lo
 * rechaza (409, `recargar: true`). Un movimiento no permitido, o reabrir un
 * cerrado, es 422. «No interesado» y «Descartado» son definitivos: la base
 * marca el lead como «no llamar» y apunta el toque en `interacciones`.
 *
 * Solo las etapas que Ysst pone a mano (`ETAPAS_MANUALES`, las mismas que
 * pintan los botones): las de Claude y «Llamar» las pone la cola o el
 * sistema, y «Email enviado» va por `/email-enviado`. Cualquier otra → 422
 * (la base también lo rechaza en `mover_ticket`).
 */

import { NextResponse } from 'next/server'
import { esEtapa, esEtapaManual, INFO_ETAPA } from '@/lib/tickets'
import { moverTicket } from '@/lib/tickets-db'
import { esVersion, exigirSesion, idDeRuta, leerCuerpo, malaPeticion, responderError } from '@/lib/tickets-api'

export async function POST(peticion: Request, { params }: { params: Promise<{ id: string }> }) {
  const sin = await exigirSesion()
  if (sin) return sin
  const id = await idDeRuta(params)
  if (!id) return malaPeticion('Ticket inválido.')
  const cuerpo = await leerCuerpo(peticion)
  if (!cuerpo) return malaPeticion('Cuerpo ilegible.')
  const { a, version } = cuerpo
  if (!esEtapa(a)) return malaPeticion(`Etapa desconocida: ${String(a)}`)
  if (!esEtapaManual(a)) {
    return NextResponse.json(
      {
        error: `«${INFO_ETAPA[a].etiqueta}» no se pone a mano: lo hace Claude, el sistema o su propio botón.`,
        tipo: 'movimiento_no_permitido',
      },
      { status: 422 },
    )
  }
  if (!esVersion(version)) return malaPeticion('Falta la versión del ticket.')
  const nota = typeof cuerpo.nota === 'string' ? cuerpo.nota.trim().slice(0, 2000) || null : null
  try {
    return NextResponse.json({ ok: true, ticket: await moverTicket(id, a, version, nota) })
  } catch (e) {
    return responderError(e, 'mover')
  }
}
