/**
 * Encolar una tarea para Claude: POST { tipo }.
 *
 *   · `analizar`: reintento de un análisis fallido (solo en «Nuevo»).
 *   · `informe_completo` / `construir`: solo con el negocio interesado.
 *
 * Devuelve el comando para pegar en Claude Code cuando es un análisis (v1 es
 * la versión de pegar; la cola ya está lista para automatizarlo).
 */

import { NextResponse } from 'next/server'
import { comandoAnalizar, esTipoTarea } from '@/lib/tickets'
import { crearTarea, obtenerTicket } from '@/lib/tickets-db'
import { exigirSesion, idDeRuta, leerCuerpo, malaPeticion, responderError } from '@/lib/tickets-api'

export async function POST(peticion: Request, { params }: { params: Promise<{ id: string }> }) {
  const sin = await exigirSesion()
  if (sin) return sin
  const id = await idDeRuta(params)
  if (!id) return malaPeticion('Ticket inválido.')
  const cuerpo = await leerCuerpo(peticion)
  if (!cuerpo || !esTipoTarea(cuerpo.tipo)) return malaPeticion('Tipo de tarea desconocido.')
  try {
    const tarea = await crearTarea(id, cuerpo.tipo)
    let comando: string | null = null
    if (tarea.tipo === 'analizar') {
      const t = await obtenerTicket(id)
      comando = t ? comandoAnalizar(t.leadKey) : null
    }
    return NextResponse.json({ ok: true, tarea, comando }, { status: 201 })
  } catch (e) {
    return responderError(e, 'tareas')
  }
}
