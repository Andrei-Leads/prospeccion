/**
 * Vía C de la prueba de KDE Connect: marcar lanzando el handler en el HOST.
 *
 * Es el plan de reserva por si Chrome se niega a saltar a una aplicación
 * externa desde un `tel:`. La app corre fuera de Docker, así que el proceso de
 * Node tiene el mismo `kdeconnect-handler` que el escritorio.
 *
 * Ofrece las DOS órdenes que pueden hacerlo, porque no está claro cuál engancha
 * mejor: `kdeconnect-handler` (el mismo camino que un clic en `tel:`) y
 * `kdeconnect-cli --share`, que le manda la URL al móvil para que la abra él.
 *
 * 🔴 Esta ruta NO toca la base de datos. Ni lee ni escribe.
 *
 * ⚠️ Se usa `execFile`, nunca `exec`: `exec` pasa por el shell y un número con
 *    `;` o backticks dentro sería ejecución de órdenes arbitrarias. Y aun así
 *    el número se valida antes contra E.164, porque lo único que tiene que
 *    llegar aquí son dígitos.
 */

import { NextResponse } from 'next/server'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { hayUsuario } from '@/lib/supabase/servidor'

const ejecutar = promisify(execFile)

/** E.164: un `+`, luego de 8 a 15 dígitos. Nada más. */
const RE_E164 = /^\+[1-9]\d{7,14}$/

/** El móvil vinculado. `kdeconnect-cli -l` lo lista. */
const ID_MOVIL = process.env.KDECONNECT_DEVICE ?? ''

/** Las dos formas de empujar el número al móvil desde el host. */
const VIAS = {
  // Abre el handler de escritorio, el mismo que usa un clic en un `tel:`.
  handler: (tel: string) => ['kdeconnect-handler', [`tel:${tel}`]] as const,
  // Le manda la URL al móvil por el plugin de compartir; el móvil la abre.
  share: (tel: string) =>
    ['kdeconnect-cli', ['-d', ID_MOVIL, '--share', `tel:${tel}`]] as const,
}

export async function POST(peticion: Request) {
  if (!(await hayUsuario())) return Response.json({ error: 'Sin sesión. Vuelve a entrar.' }, { status: 401 })
  // Necesita el PC de Ysst (KDE Connect / Chrome con su sesión): en Vercel no existe.
  if (process.env.VERCEL) {
    return NextResponse.json({ ok: false, error: 'Solo funciona en la app local (PC).' }, { status: 403 })
  }
  let telefono: unknown
  let via: unknown
  try {
    ({ telefono, via } = await peticion.json())
  } catch {
    return NextResponse.json({ error: 'Cuerpo ilegible.' }, { status: 400 })
  }

  if (via !== 'handler' && via !== 'share') {
    return NextResponse.json({ error: 'Vía desconocida.' }, { status: 400 })
  }
  if (via === 'share' && !ID_MOVIL) {
    return NextResponse.json(
      { error: 'Falta KDECONNECT_DEVICE en .env.local (el id de `kdeconnect-cli -l`).' },
      { status: 400 },
    )
  }

  if (typeof telefono !== 'string' || !RE_E164.test(telefono)) {
    return NextResponse.json(
      { error: 'Número inválido. Se espera E.164, por ejemplo +34600111222.' },
      { status: 400 },
    )
  }

  const [orden, argumentos] = VIAS[via](telefono)

  try {
    const { stdout, stderr } = await ejecutar(orden, [...argumentos], { timeout: 8000 })
    return NextResponse.json({ ok: true, enviado: telefono, via, stdout, stderr })
  } catch (e) {
    const err = e as { code?: string | number; stderr?: string; message?: string }
    return NextResponse.json(
      {
        error:
          err.code === 'ENOENT'
            ? `${orden} no está en el PATH de este proceso.`
            : (err.stderr || err.message || `${orden} falló.`),
      },
      { status: 500 },
    )
  }
}
