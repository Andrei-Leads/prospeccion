/**
 * «Añadir nota…» del panel del tablero (v2, 12/12/2026): una nota escrita en
 * `notas` (origen 'texto', estado 'lista'), igual que las que guarda Claude
 * por chat. Nunca escribe en `leads`.
 */

import { NextResponse } from 'next/server'
import { consulta } from '@/lib/db'
import { exigirSesion, leerCuerpo, malaPeticion } from '@/lib/tickets-api'

export async function POST(peticion: Request) {
  const sin = await exigirSesion()
  if (sin) return sin
  const c = await leerCuerpo(peticion)
  const leadKey = typeof c?.leadKey === 'string' ? c.leadKey : ''
  const texto = typeof c?.texto === 'string' ? c.texto.trim() : ''
  if (!leadKey || !texto) return malaPeticion('Falta el lead o el texto.')
  if (texto.length > 5000) return malaPeticion('La nota es demasiado larga.')
  const [l] = await consulta<{ n: number }>('SELECT 1 AS n FROM leads WHERE lead_key = $1', [leadKey])
  if (!l) return NextResponse.json({ error: 'El lead no existe.' }, { status: 404 })
  await consulta("INSERT INTO notas (lead_key, origen, texto, estado) VALUES ($1, 'texto', $2, 'lista')", [leadKey, texto])
  return NextResponse.json({ ok: true })
}
