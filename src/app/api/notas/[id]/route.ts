/**
 * Una nota: PATCH { texto } la corrige a mano, PATCH { reintentar: true } la
 * devuelve a la cola del PC tras un error, DELETE la borra (con su audio).
 */

import { NextResponse } from 'next/server'
import { hayUsuario } from '@/lib/supabase/servidor'
import { borrarNota, editarNota, MAX_TEXTO, reintentarNota } from '@/lib/notas'

type Ctx = { params: Promise<{ id: string }> }

async function idDe(params: Ctx['params']): Promise<number | null> {
  const { id } = await params
  const n = Number(id)
  return Number.isSafeInteger(n) && n > 0 ? n : null
}

export async function PATCH(peticion: Request, { params }: Ctx) {
  if (!(await hayUsuario())) return NextResponse.json({ error: 'Sin sesión. Vuelve a entrar.' }, { status: 401 })
  const id = await idDe(params)
  if (!id) return NextResponse.json({ error: 'Nota inválida.' }, { status: 400 })
  let cuerpo: { texto?: unknown; reintentar?: unknown }
  try {
    cuerpo = await peticion.json()
  } catch {
    return NextResponse.json({ error: 'Cuerpo ilegible.' }, { status: 400 })
  }

  if (cuerpo.reintentar === true) {
    const nota = await reintentarNota(id)
    if (!nota) return NextResponse.json({ error: 'Esta nota no se puede reintentar.' }, { status: 409 })
    return NextResponse.json({ nota })
  }

  const texto = typeof cuerpo.texto === 'string' ? cuerpo.texto.trim() : ''
  if (!texto) return NextResponse.json({ error: 'La nota está vacía.' }, { status: 400 })
  if (texto.length > MAX_TEXTO) return NextResponse.json({ error: 'La nota es demasiado larga.' }, { status: 400 })
  const nota = await editarNota(id, texto)
  if (!nota) {
    return NextResponse.json({ error: 'Aún se está transcribiendo: espera a que termine para corregirla.' }, { status: 409 })
  }
  return NextResponse.json({ nota })
}

export async function DELETE(_peticion: Request, { params }: Ctx) {
  if (!(await hayUsuario())) return NextResponse.json({ error: 'Sin sesión. Vuelve a entrar.' }, { status: 401 })
  const id = await idDe(params)
  if (!id) return NextResponse.json({ error: 'Nota inválida.' }, { status: 400 })
  if (!(await borrarNota(id))) return NextResponse.json({ error: 'La nota ya no existe.' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
