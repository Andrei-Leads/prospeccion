/**
 * Notas de un lead (04/12/2026).
 *
 *   GET  ?leadKey=…                      → las notas (la ficha las refresca mientras hay alguna pendiente)
 *   POST multipart { leadKey, audio, duracion } → nota de voz «pendiente»; la transcribe el PC
 *   POST JSON { leadKey, texto }          → nota escrita
 */

import { NextResponse } from 'next/server'
import { hayUsuario } from '@/lib/supabase/servidor'
import {
  crearNotaTexto,
  crearNotaVoz,
  getNotas,
  MAX_AUDIO_BYTES,
  MAX_TEXTO,
  RE_LEAD_KEY,
  tipoAudioValido,
} from '@/lib/notas'

const sinSesion = () => NextResponse.json({ error: 'Sin sesión. Vuelve a entrar.' }, { status: 401 })
const mala = (error: string) => NextResponse.json({ error }, { status: 400 })

export async function GET(peticion: Request) {
  if (!(await hayUsuario())) return sinSesion()
  const leadKey = new URL(peticion.url).searchParams.get('leadKey') ?? ''
  if (!RE_LEAD_KEY.test(leadKey)) return mala('lead_key inválido.')
  return NextResponse.json({ notas: await getNotas(leadKey) })
}

export async function POST(peticion: Request) {
  if (!(await hayUsuario())) return sinSesion()
  const tipoCuerpo = peticion.headers.get('content-type') ?? ''

  // Nota escrita.
  if (tipoCuerpo.includes('application/json')) {
    let cuerpo: { leadKey?: unknown; texto?: unknown }
    try {
      cuerpo = await peticion.json()
    } catch {
      return mala('Cuerpo ilegible.')
    }
    const { leadKey } = cuerpo
    const texto = typeof cuerpo.texto === 'string' ? cuerpo.texto.trim() : ''
    if (typeof leadKey !== 'string' || !RE_LEAD_KEY.test(leadKey)) return mala('lead_key inválido.')
    if (!texto) return mala('La nota está vacía.')
    if (texto.length > MAX_TEXTO) return mala('La nota es demasiado larga.')
    return NextResponse.json({ nota: await crearNotaTexto(leadKey, texto) })
  }

  // Nota de voz.
  let form: FormData
  try {
    form = await peticion.formData()
  } catch {
    return mala('Cuerpo ilegible.')
  }
  const leadKey = form.get('leadKey')
  const audio = form.get('audio')
  const duracion = Number(form.get('duracion'))
  if (typeof leadKey !== 'string' || !RE_LEAD_KEY.test(leadKey)) return mala('lead_key inválido.')
  if (!(audio instanceof Blob) || audio.size === 0) return mala('Falta el audio.')
  if (audio.size > MAX_AUDIO_BYTES) return mala('El audio es demasiado largo (máximo 4 MB).')
  const tipo = tipoAudioValido(audio.type)
  if (!tipo) return mala(`Formato de audio no admitido: ${audio.type || 'desconocido'}`)

  const nota = await crearNotaVoz(
    leadKey,
    Buffer.from(await audio.arrayBuffer()),
    tipo,
    Number.isFinite(duracion) && duracion > 0 ? Math.min(Math.round(duracion * 10) / 10, 99999) : null,
  )
  return NextResponse.json({ nota })
}
