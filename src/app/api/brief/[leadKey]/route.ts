/**
 * «Editar» del brief (ficha v2, 12/12/2026): guarda los seis campos a mano.
 * Solo escribe en `briefs` (migración 20261212010000), nunca en `leads`.
 */

import { NextResponse } from 'next/server'
import { consulta } from '@/lib/db'
import { CAMPOS_BRIEF } from '@/lib/ficha-v2'
import { exigirSesion, leerCuerpo, malaPeticion } from '@/lib/tickets-api'

export async function PUT(peticion: Request, { params }: { params: Promise<{ leadKey: string }> }) {
  const sin = await exigirSesion()
  if (sin) return sin
  const { leadKey } = await params
  const clave = decodeURIComponent(leadKey)
  const cuerpo = await leerCuerpo(peticion)
  if (!cuerpo) return malaPeticion('Cuerpo ilegible.')

  const valores: (string | null)[] = []
  for (const [campo] of CAMPOS_BRIEF) {
    const v = cuerpo[campo]
    if (v != null && typeof v !== 'string') return malaPeticion(`Campo inválido: ${campo}.`)
    const t = (v ?? '').trim()
    if (t.length > 300) return malaPeticion('Cada campo, 300 caracteres como mucho.')
    valores.push(t || null)
  }

  const [existe] = await consulta<{ n: number }>('SELECT 1 AS n FROM leads WHERE lead_key = $1', [clave])
  if (!existe) return NextResponse.json({ error: 'El lead no existe.' }, { status: 404 })

  await consulta(
    `INSERT INTO briefs (lead_key, quien, ultimo, le_gusto, objeciones, objetivo, no_hacer, actualizado_at, actualizado_por)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now(), 'ysst')
     ON CONFLICT (lead_key) DO UPDATE SET
       quien = EXCLUDED.quien, ultimo = EXCLUDED.ultimo, le_gusto = EXCLUDED.le_gusto,
       objeciones = EXCLUDED.objeciones, objetivo = EXCLUDED.objetivo, no_hacer = EXCLUDED.no_hacer,
       actualizado_at = now(), actualizado_por = 'ysst'`,
    [clave, ...valores],
  )
  return NextResponse.json({ ok: true })
}
