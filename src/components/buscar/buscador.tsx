'use client'

/**
 * Buscador por teléfono, siempre a mano (3/12/2026).
 *
 * Caso: un lead devuelve la llamada. Pulsas la lupa (o «/» en el ordenador),
 * pegas el número en cualquier formato y se abre su ficha.
 *
 * Por qué es rápido:
 *   1. El índice de teléfonos (`/api/telefonos`) se descarga en segundo plano
 *      al abrir la app y al volver a ella (revalidado con ETag: si nada cambió,
 *      un 304 sin cuerpo). Buscar es local: < 1 ms, sin red.
 *   2. Número completo con un solo lead → navega solo, sin pulsar nada.
 *   3. Si un trozo del número ya deja un único candidato, su ficha se precarga
 *      entera (`prefetch` completo) mientras terminas de teclear.
 *   4. `negocio/[leadKey]/loading.tsx` pinta el esqueleto de la ficha al
 *      instante mientras llega el resto.
 * Si el número no está en el índice (lead scrapeado después), se pregunta a la
 * base (`/api/telefonos?tel=`).
 *
 * Sin dependencias: React, el router de Next y un icono. El campo está siempre
 * montado para poder enfocarlo dentro del propio toque (si no, iOS no abre el
 * teclado).
 *
 * En el móvil la app no es adaptable (la lista mide 1.560 px), así que el
 * navegador la aleja y un `position: fixed` normal queda fuera de la pantalla
 * o diminuto. Por eso el botón y el panel van en una capa que sigue a la
 * pantalla real (`visualViewport`): siempre en la esquina y a tamaño de dedo,
 * con zoom o sin él.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { PrefetchKind } from 'next/dist/client/components/router-reducer/router-reducer-types'
import { PhoneIcon, XIcon } from 'lucide-react'
import { buscarTelefono, claveExacta, urlFicha, type FilaTelefono } from '@/lib/telefono'

/** No se revalida el índice más de una vez cada tanto (ms). */
const FRESCO_MS = 30_000

export function Buscador() {
  const router = useRouter()
  const ruta = usePathname()
  const campo = useRef<HTMLInputElement>(null)
  const capa = useRef<HTMLDivElement>(null)
  const [abierto, setAbierto] = useState(false)
  const [texto, setTexto] = useState('')
  const [indice, setIndice] = useState<FilaTelefono[] | null>(null)
  // Respuesta de la base para un número completo que no estaba en el índice.
  const [deLaBase, setDeLaBase] = useState<{ clave: string; filas: FilaTelefono[] | null } | null>(null)
  const etag = useRef<string | null>(null)
  const ultimaCarga = useRef(0)
  const navegado = useRef<string | null>(null)
  const precargado = useRef<string | null>(null)

  // ------------------------------------------------------------ El índice
  const cargar = useCallback(async (forzar = false) => {
    if (!forzar && Date.now() - ultimaCarga.current < FRESCO_MS) return
    ultimaCarga.current = Date.now()
    try {
      // `no-cache`: el navegador manda If-None-Match y, con un 304, devuelve lo
      // que ya tenía. Si el ETag no cambió, ni siquiera se vuelve a leer el JSON.
      const r = await fetch('/api/telefonos', { cache: 'no-cache' })
      if (!r.ok) return
      const nuevo = r.headers.get('etag')
      if (nuevo && nuevo === etag.current) return
      const { filas } = (await r.json()) as { filas: FilaTelefono[] }
      etag.current = nuevo
      setIndice(filas)
    } catch {
      // Sin red: se sigue con el índice que hubiera.
    }
  }, [])

  useEffect(() => {
    // En segundo plano, cuando el navegador esté libre: no compite con la página.
    const ric = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 1500))
    const id = ric(() => void cargar(true))
    // Volver a la app (cambias del teléfono al navegador) es justo el momento.
    const alVolver = () => document.visibilityState === 'visible' && void cargar()
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      ;(window.cancelIdleCallback ?? window.clearTimeout)(id as number)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [cargar])

  // ------------------------------------------------------------ La capa
  // Encaja la capa en la parte visible de la pantalla (con zoom o sin él).
  useEffect(() => {
    const vv = window.visualViewport
    const el = capa.current
    if (!vv || !el) return
    let cuadro = 0
    const encajar = () => {
      cuadro = 0
      el.style.width = `${vv.width * vv.scale}px`
      el.style.height = `${vv.height * vv.scale}px`
      el.style.transform = `translate(${vv.offsetLeft}px, ${vv.offsetTop}px) scale(${1 / vv.scale})`
    }
    const pedir = () => {
      if (!cuadro) cuadro = requestAnimationFrame(encajar)
    }
    encajar()
    vv.addEventListener('resize', pedir)
    vv.addEventListener('scroll', pedir)
    return () => {
      cancelAnimationFrame(cuadro)
      vv.removeEventListener('resize', pedir)
      vv.removeEventListener('scroll', pedir)
    }
  }, [])

  // ------------------------------------------------------------ Abrir y cerrar
  const abrir = useCallback(() => {
    // Enfocar dentro del mismo toque: iOS solo abre el teclado así.
    campo.current?.focus()
    campo.current?.select()
    setAbierto(true)
    void cargar()
  }, [cargar])

  const cerrar = useCallback(() => {
    setAbierto(false)
    setTexto('')
    setDeLaBase(null)
    navegado.current = null
    campo.current?.blur()
  }, [])

  // Al llegar a otra página (la ficha), se cierra.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- cerrar al navegar es justo un efecto de la ruta
    cerrar()
  }, [ruta, cerrar])

  // «/» abre en el ordenador (salvo escribiendo en otro campo); Esc cierra.
  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      if (e.key === 'Escape' && abierto) return cerrar()
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      e.preventDefault()
      abrir()
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [abierto, abrir, cerrar])

  // ------------------------------------------------------------ Buscar
  const clave = claveExacta(texto)
  const local = useMemo(() => buscarTelefono(indice ?? [], texto), [indice, texto])
  const respaldo = deLaBase && deLaBase.clave === clave ? deLaBase.filas : null
  const filas = local.filas.length > 0 ? local.filas : (respaldo ?? [])
  const exacto = local.filas.length > 0 ? local.exacto : respaldo !== null
  const buscandoEnBase = clave !== null && local.filas.length === 0 && deLaBase?.clave === clave && deLaBase.filas === null

  const ir = useCallback(
    (leadKey: string) => {
      navegado.current = leadKey
      router.push(urlFicha(leadKey))
    },
    [router],
  )

  // Número completo sin coincidencia local → a la base (índice viejo o sin cargar).
  useEffect(() => {
    if (!abierto || !clave || local.filas.length > 0 || deLaBase?.clave === clave) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- marca «buscando» antes de la petición
    setDeLaBase({ clave, filas: null })
    let vigente = true
    fetch(`/api/telefonos?tel=${clave}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { filas: [] }))
      .then(({ filas }: { filas: FilaTelefono[] }) => vigente && setDeLaBase({ clave, filas }))
      .catch(() => vigente && setDeLaBase({ clave, filas: [] }))
    return () => {
      vigente = false
    }
  }, [abierto, clave, local.filas.length, deLaBase?.clave])

  // Un solo lead: con el número completo, a su ficha sin pulsar nada; con un
  // trozo, se precarga entera para que el toque sea instantáneo.
  const unico = filas.length === 1 ? filas[0][1] : null
  useEffect(() => {
    if (!abierto || !unico) return
    if (exacto) {
      if (navegado.current !== unico) ir(unico)
    } else if (precargado.current !== unico) {
      precargado.current = unico
      router.prefetch(urlFicha(unico), { kind: PrefetchKind.FULL })
    }
  }, [abierto, unico, exacto, ir, router])

  // ------------------------------------------------------------ Pintar
  const digitos = texto.replace(/\D/g, '').length
  let aviso: string | null = null
  if (buscandoEnBase) aviso = 'Buscando…'
  else if (filas.length === 0 && clave) aviso = 'No está en tus leads.'
  else if (filas.length === 0 && digitos >= 4 && indice) aviso = 'Ningún lead tiene esos números.'
  else if (filas.length === 0 && digitos >= 4 && !indice) aviso = 'Cargando teléfonos… o escribe el número entero.'
  else if (exacto && filas.length === 1) aviso = 'Abriendo su ficha…'
  else if (exacto && filas.length > 1) aviso = `Este número lo tienen ${filas.length} leads:`
  else if (!exacto && local.total > filas.length) aviso = `${local.total} coincidencias; sigue tecleando.`

  return (
    // La capa: del tamaño de lo que se ve (ver arriba). No captura toques; solo
    // el botón y el panel.
    <div ref={capa} className="pointer-events-none fixed top-0 left-0 z-[60] h-dvh w-screen origin-top-left">
      <button
        type="button"
        onClick={abrir}
        aria-label="Buscar lead por teléfono"
        title="Buscar por teléfono ( / )"
        className="pointer-events-auto absolute right-2 bottom-10 flex size-[26px] cursor-pointer items-center justify-center rounded-[6px] border border-f-linea-2 bg-f-panel text-f-tinta transition-transform active:scale-95 pointer-coarse:right-4 pointer-coarse:bottom-[max(56px,calc(env(safe-area-inset-bottom)+40px))] pointer-coarse:size-14 pointer-coarse:rounded-full pointer-coarse:shadow-[var(--sombra)]"
      >
        <PhoneIcon className="size-3.5 pointer-coarse:size-6" />
      </button>

      {/* Siempre montado (ver arriba); oculto y fuera del orden de tabulación si está cerrado. */}
      <div
        className={`absolute inset-x-0 top-0 flex justify-center px-3 pt-[max(12px,env(safe-area-inset-top))] transition-[opacity,translate] duration-150 ease-out motion-reduce:transition-none ${
          abierto ? 'pointer-events-auto translate-y-0 opacity-100' : 'pointer-events-none -translate-y-2 opacity-0'
        }`}
        aria-hidden={!abierto}
      >
        <div className="w-full max-w-md overflow-hidden rounded-[10px] border border-f-linea-2 bg-f-panel shadow-[var(--sombra)]">
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault()
              if (filas.length === 1) ir(filas[0][1])
            }}
            className="flex items-center gap-2 px-3"
          >
            <PhoneIcon className="size-4 flex-none text-f-tenue" aria-hidden />
            <input
              ref={campo}
              tabIndex={abierto ? 0 : -1}
              type="text"
              inputMode="tel"
              enterKeyHint="go"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Teléfono que te llama"
              aria-label="Teléfono que te llama"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onBlur={() => !texto && cerrar()}
              // 16 px: con menos, iOS hace zoom al enfocar.
              className="h-12 min-w-0 flex-1 bg-transparent font-mono text-base text-f-tinta outline-none placeholder:text-f-tenue"
            />
            <button
              type="button"
              tabIndex={abierto ? 0 : -1}
              onClick={cerrar}
              aria-label="Cerrar"
              className="flex size-9 flex-none cursor-pointer items-center justify-center rounded-full text-f-tenue hover:text-f-tinta"
            >
              <XIcon className="size-4" />
            </button>
          </form>

          {(aviso || filas.length > 0) && (
            <div className="border-t border-f-linea-2" aria-live="polite">
              {aviso && <p className="px-3 py-2 text-[13px] text-f-tenue">{aviso}</p>}
              {filas.length > 0 && (
                <ul>
                  {filas.map(([telefono, leadKey, nombre, ciudad, etapa]) => (
                    <li key={leadKey}>
                      <button
                        type="button"
                        tabIndex={abierto ? 0 : -1}
                        // Precarga al apoyar el dedo, antes de soltarlo.
                        onPointerDown={() => router.prefetch(urlFicha(leadKey), { kind: PrefetchKind.FULL })}
                        onClick={() => ir(leadKey)}
                        className="flex w-full cursor-pointer items-baseline justify-between gap-3 px-3 py-2.5 text-left hover:bg-f-alto active:bg-f-alto"
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-f-tinta">{nombre || '(sin nombre)'}</span>
                          <span className="block truncate text-[12.5px] text-f-tenue">
                            {[ciudad, etapa.replaceAll('_', ' ')].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                        <span className="flex-none font-mono text-[12.5px] text-f-tenue">+{telefono}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
