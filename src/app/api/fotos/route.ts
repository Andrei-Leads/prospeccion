/**
 * Botón «Descargar fotos» de la ficha: lanza `scripts/fotos_ficha.py` en el
 * HOST para un lead y, al acabar, abre la carpeta con `xdg-open`.
 *
 * La app corre fuera de Docker, así que este proceso de Node ve el mismo venv,
 * el mismo Chrome y el mismo perfil con sesión de Google que la terminal.
 *
 * 🔴 Esta ruta NO toca la base de datos. El script sí lee `leads` (solo SELECT)
 *    para sacar el link de la ficha a partir del lead_key.
 *
 * ⚠️ Se usa `execFile`, nunca `exec`: `exec` pasa por el shell y un lead_key con
 *    `;` o backticks sería ejecución de órdenes arbitrarias. Además el lead_key
 *    se valida (place_id: letras, cifras, `_` y `-`) y va detrás de `--`, para
 *    que nunca pueda leerse como opción del script (un `--login` abriría Chrome).
 *
 * El resultado sale del CÓDIGO DE SALIDA del script, no de sus colores: 0 bien,
 * 3 sin sesión de Google (solo 10 fotos), 4 se acabó el tiempo (a medias),
 * 1 o cualquier otro, error. Ver la cabecera de fotos_ficha.py.
 */

import { NextResponse } from 'next/server'
import { execFile, spawn } from 'node:child_process'
import path from 'node:path'
import { promisify } from 'node:util'
import { hayUsuario } from '@/lib/supabase/servidor'

const ejecutar = promisify(execFile)

/** La app se arranca desde `web/`; el repo es el padre. */
const RAIZ = path.resolve(/*turbopackIgnore: true*/ process.cwd(), '..')
const PYTHON = path.join(RAIZ, 'venv', 'bin', 'python')
const SCRIPT = path.join(RAIZ, 'scripts', 'fotos_ficha.py')

/** place_id de Google. Empieza por letra o cifra: nunca por `-`. */
const RE_LEAD_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/

/** Algo más que el timeout por ficha del script (180 s), para que mande él. */
const TIMEOUT_MS = 240_000

/** Una descarga cada vez: comparten el perfil de Chrome, que no admite dos. */
let enCurso = false

type Estado = 'ok' | 'sesion' | 'parcial' | 'error'
const ESTADOS: Partial<Record<number, Estado>> = { 0: 'ok', 3: 'sesion', 4: 'parcial' }

const sinColores = (t: string) => t.replace(/\x1b\[[0-9;]*m/g, '')

export async function POST(peticion: Request) {
  if (!(await hayUsuario())) return Response.json({ error: 'Sin sesión. Vuelve a entrar.' }, { status: 401 })
  // Necesita el PC de Ysst (KDE Connect / Chrome con su sesión): en Vercel no existe.
  if (process.env.VERCEL) {
    return NextResponse.json({ ok: false, error: 'Solo funciona en la app local (PC).' }, { status: 403 })
  }
  let leadKey: unknown
  try {
    ({ leadKey } = await peticion.json())
  } catch {
    return NextResponse.json({ error: 'Cuerpo ilegible.' }, { status: 400 })
  }
  if (typeof leadKey !== 'string' || !RE_LEAD_KEY.test(leadKey)) {
    return NextResponse.json({ error: 'lead_key inválido.' }, { status: 400 })
  }
  if (enCurso) {
    return NextResponse.json(
      { error: 'Ya hay una descarga en marcha. Espera a que termine.' },
      { status: 409 },
    )
  }

  enCurso = true
  let codigo = 0
  let salida = ''
  try {
    const { stdout, stderr } = await ejecutar(PYTHON, [SCRIPT, '--', leadKey], {
      cwd: RAIZ,
      timeout: TIMEOUT_MS,
    })
    salida = stdout + stderr
  } catch (e) {
    const err = e as { code?: string | number; killed?: boolean; stdout?: string; stderr?: string; message?: string }
    if (err.code === 'ENOENT') {
      return NextResponse.json({ error: `No encuentro ${PYTHON}.` }, { status: 500 })
    }
    codigo = typeof err.code === 'number' ? err.code : 1
    salida = (err.stdout ?? '') + (err.stderr ?? '') || (err.message ?? '')
    if (err.killed) salida += `\nCortado a los ${TIMEOUT_MS / 1000} s.`
  } finally {
    enCurso = false
  }

  salida = sinColores(salida).trim()
  const carpetaRel = salida.match(/→ (data\/fotos\/\S+)/)?.[1] ?? null
  const bajadas = Number(salida.match(/fotos únicas bajadas: (\d+)/)?.[1] ?? 0)
  const estado = ESTADOS[codigo] ?? 'error'

  // Se abre la carpeta aunque falte algo (sesión, tiempo): lo bajado sirve.
  // `spawn` desacoplado porque según el escritorio xdg-open no vuelve hasta
  // que se cierra el gestor de archivos.
  if (carpetaRel && estado !== 'error') {
    const abrir = spawn('xdg-open', [path.join(/*turbopackIgnore: true*/ RAIZ, carpetaRel)], {
      detached: true,
      stdio: 'ignore',
    })
    abrir.on('error', () => {}) // sin xdg-open no se abre, pero la descarga vale
    abrir.unref()
  }

  return NextResponse.json({ estado, codigo, bajadas, carpeta: carpetaRel, salida })
}
