/** El audio de una nota de voz, para el reproductor de la ficha. */

import { hayUsuario } from '@/lib/supabase/servidor'
import { getAudio } from '@/lib/notas'

export async function GET(_peticion: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await hayUsuario())) return Response.json({ error: 'Sin sesión. Vuelve a entrar.' }, { status: 401 })
  const n = Number((await params).id)
  if (!Number.isSafeInteger(n) || n <= 0) return Response.json({ error: 'Nota inválida.' }, { status: 400 })
  const audio = await getAudio(n)
  if (!audio) return Response.json({ error: 'El audio ya no está (se borra a los 60 días).' }, { status: 404 })
  return new Response(new Uint8Array(audio.datos), {
    headers: {
      'Content-Type': audio.tipo,
      'Content-Length': String(audio.datos.length),
      'Cache-Control': 'private, max-age=3600',
    },
  })
}
