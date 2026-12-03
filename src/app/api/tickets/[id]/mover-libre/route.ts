/**
 * Arrastrar una tarjeta del tablero: POST { a, version, nota? }.
 *
 * A diferencia de `/mover` (botones del detalle, solo etapas manuales), aquí
 * vale cualquier etapa: de una columna abierta a cualquier otra, o a un cierre
 * («Cliente», «No interesado», «Descartado»; la app pide confirmación antes).
 * La base (`mover_ticket_libre`, migración 0003) comprueba la versión (409,
 * `recargar: true`), no reabre un cerrado y con el lead en «no llamar» solo
 * deja cerrar (422).
 */

import { NextResponse } from 'next/server'
import { esEtapa } from '@/lib/tickets'
import { moverTicketLibre } from '@/lib/tickets-db'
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
  if (!esVersion(version)) return malaPeticion('Falta la versión del ticket.')
  const nota = typeof cuerpo.nota === 'string' ? cuerpo.nota.trim().slice(0, 2000) || null : null
  try {
    return NextResponse.json({ ok: true, ticket: await moverTicketLibre(id, a, version, nota) })
  } catch (e) {
    return responderError(e, 'mover-libre')
  }
}
