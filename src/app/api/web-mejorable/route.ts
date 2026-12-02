/**
 * Marca «🌐 Web mejorable» de la ficha: POST la pone (o la reescribe), DELETE
 * la quita. Escribe en `data/webs-mejorables/`, NUNCA en la base de datos.
 * Ver `lib/web-mejorable.ts`.
 */

import { NextResponse } from 'next/server'
import { normalizarWebMejorable } from '@/lib/web-mejorable'
import { guardarWebMejorable, quitarWebMejorable, RE_LEAD_KEY } from '@/lib/web-mejorable-disco'
import { hayUsuario } from '@/lib/supabase/servidor'

const hoyISO = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())

async function leer(peticion: Request): Promise<Record<string, unknown> | null> {
  try {
    const c = await peticion.json()
    return c && typeof c === 'object' ? (c as Record<string, unknown>) : null
  } catch {
    return null
  }
}

export async function POST(peticion: Request) {
  if (!(await hayUsuario())) return Response.json({ error: 'Sin sesión. Vuelve a entrar.' }, { status: 401 })
  const cuerpo = await leer(peticion)
  if (!cuerpo) return NextResponse.json({ error: 'Cuerpo ilegible.' }, { status: 400 })
  const { leadKey } = cuerpo
  if (typeof leadKey !== 'string' || !RE_LEAD_KEY.test(leadKey)) {
    return NextResponse.json({ error: 'lead_key inválido.' }, { status: 400 })
  }
  if (typeof cuerpo.url === 'string' && cuerpo.url.trim() && !normalizarWebMejorable({ ...cuerpo, fecha: hoyISO() })?.url) {
    return NextResponse.json({ error: 'La URL no parece válida.' }, { status: 400 })
  }

  // La fecha es siempre la de hoy: al editar una marca se actualiza.
  const marca = normalizarWebMejorable({ ...cuerpo, fecha: hoyISO() })
  if (!marca) return NextResponse.json({ error: 'Elige un motivo.' }, { status: 400 })

  await guardarWebMejorable(leadKey, marca)
  return NextResponse.json({ ok: true, marca })
}

export async function DELETE(peticion: Request) {
  if (!(await hayUsuario())) return Response.json({ error: 'Sin sesión. Vuelve a entrar.' }, { status: 401 })
  const cuerpo = await leer(peticion)
  const leadKey = cuerpo?.leadKey
  if (typeof leadKey !== 'string' || !RE_LEAD_KEY.test(leadKey)) {
    return NextResponse.json({ error: 'lead_key inválido.' }, { status: 400 })
  }
  await quitarWebMejorable(leadKey)
  return NextResponse.json({ ok: true })
}
