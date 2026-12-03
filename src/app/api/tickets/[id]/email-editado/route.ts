/**
 * «Editar el email»: POST { asunto, cuerpo, nota?, base }. Ysst reescribe el
 * borrador con su estilo (antes o después de enviarlo) y se guarda como
 * versión nueva del informe `email`, firmada por él. El original de Claude no
 * se toca: `/analizar-web` aprende de los pares «Claude → Ysst» y de la nota.
 *
 * `base` es la versión que Ysst tenía en pantalla: si hay otra más nueva
 * (otra pestaña, Claude rehízo el análisis), 409 y la pantalla se recarga.
 */

import { NextResponse } from 'next/server'
import { componerEmailMd, partesEmail, validarEdicionEmail } from '@/lib/tickets'
import { emailParaEditar, guardarEmailEditado } from '@/lib/tickets-db'
import { exigirSesion, idDeRuta, leerCuerpo, malaPeticion, responderError } from '@/lib/tickets-api'

export async function POST(peticion: Request, { params }: { params: Promise<{ id: string }> }) {
  const sin = await exigirSesion()
  if (sin) return sin
  const id = await idDeRuta(params)
  if (!id) return malaPeticion('Ticket inválido.')
  const cuerpo = await leerCuerpo(peticion)
  if (!cuerpo) return malaPeticion('Petición inválida.')
  try {
    const actual = await emailParaEditar(id)
    if (!actual) return NextResponse.json({ error: 'El ticket no existe.' }, { status: 404 })
    if (!actual.ultimo) return NextResponse.json({ error: 'Este ticket aún no tiene borrador de email.' }, { status: 422 })
    if (cuerpo.base !== actual.ultimo.version)
      return NextResponse.json(
        { error: 'Hay una versión más nueva del email. Se recarga la pantalla.', tipo: 'conflicto_version', recargar: true },
        { status: 409 },
      )
    const v = validarEdicionEmail(cuerpo, partesEmail(actual.ultimo))
    if (!v.ok) return malaPeticion(v.error)
    const { asunto, cuerpo: texto, nota, base } = v.edicion
    const informe = await guardarEmailEditado(id, componerEmailMd(asunto, texto), {
      asunto,
      editado_de: base,
      original_claude: actual.versionClaude,
      nota,
      etapa: actual.etapa,
    })
    return NextResponse.json({ ok: true, informe })
  } catch (e) {
    return responderError(e, 'email-editado')
  }
}
