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
import { Ic } from '@/components/v2/ic'
import { buscarTelefono, claveExacta, urlFicha, type FilaTelefono } from '@/lib/telefono'

/** No se revalida el índice más de una vez cada tanto (ms). */
const FRESCO_MS = 30_000

/** «nuevo» → «Nuevo»; «videollamada_agendada» → «Videollamada agendada». */
const etiquetaEtapa = (e: string) => (e ? e.charAt(0).toUpperCase() + e.slice(1).replaceAll('_', ' ') : '')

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
    // El botón «Buscar teléfono» de la barra lateral.
    window.addEventListener('abrir-buscador', abrir)
    return () => {
      window.removeEventListener('keydown', tecla)
      window.removeEventListener('abrir-buscador', abrir)
    }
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

  // Resalta los dígitos tecleados dentro del teléfono (formato «612 34 56 78»).
  const tecleado = texto.replace(/\D/g, '')
  const resaltar = (tel: string) => {
    const nacional = tel.startsWith('34') && tel.length === 11 ? tel.slice(2) : tel
    const visible = nacional.length === 9 ? `${nacional.slice(0, 3)} ${nacional.slice(3, 5)} ${nacional.slice(5, 7)} ${nacional.slice(7)}` : `+${tel}`
    const i = tecleado ? nacional.indexOf(tecleado) : -1
    if (i < 0 || nacional.length !== 9) return <>{visible}</>
    // Posiciones en el texto con espacios.
    const mapa: number[] = []
    for (let k = 0; k < visible.length; k++) if (visible[k] !== ' ') mapa.push(k)
    const a = mapa[i]
    const b = mapa[i + tecleado.length - 1] + 1
    return (
      <>
        {visible.slice(0, a)}
        <mark style={{ background: 'var(--f-ojo-fondo)', color: 'var(--f-ojo)' }}>{visible.slice(a, b)}</mark>
        {visible.slice(b)}
      </>
    )
  }

  return (
    // La capa: del tamaño de lo que se ve (ver arriba). No captura toques; solo
    // el botón y el panel.
    <div ref={capa} className="app pointer-events-none fixed top-0 left-0 z-[60] h-dvh w-screen origin-top-left" style={{ background: 'transparent' }}>
      {/* En pantallas táctiles: botón redondo de 56 px (lienzo «Hoy móvil»).
          En el ordenador se abre desde la barra lateral o con «/». */}
      <button
        type="button"
        onClick={abrir}
        aria-label="Buscar teléfono"
        title="Buscar teléfono ( / )"
        className="pointer-events-auto absolute right-4 bottom-[max(88px,calc(env(safe-area-inset-bottom)+80px))] hidden size-14 cursor-pointer items-center justify-center rounded-full transition-transform active:scale-95 pointer-coarse:flex max-md:flex"
        style={{ border: '1px solid var(--f-linea-2)', background: 'var(--f-alto-2)', color: 'var(--f-tinta)', boxShadow: 'var(--f-sombra)' }}
      >
        <Ic n="search" t="l" />
      </button>

      {/* Fondo oscurecido al abrir. */}
      <div
        className={`scrim absolute inset-0 transition-opacity duration-150 motion-reduce:transition-none ${abierto ? 'pointer-events-auto opacity-100' : 'opacity-0'}`}
        onClick={cerrar}
        aria-hidden
      />

      {/* Siempre montado (ver arriba); oculto y fuera del orden de tabulación si está cerrado. */}
      <div
        className={`absolute inset-x-0 top-0 flex justify-center px-3 pt-[max(72px,env(safe-area-inset-top))] transition-[opacity,translate] duration-150 ease-out motion-reduce:transition-none max-md:pt-[max(12px,env(safe-area-inset-top))] ${
          abierto ? 'translate-y-0 opacity-100' : '-translate-y-2 opacity-0'
        }`}
        aria-hidden={!abierto}
      >
        <div role="dialog" aria-label="Buscar teléfono" className={`float w-full max-w-[520px] ${abierto ? 'pointer-events-auto' : ''}`} style={{ overflow: 'clip' }}>
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault()
              if (filas.length === 1) ir(filas[0][1])
            }}
            style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px' }}
          >
            <Ic n="phone" t="l" className="tn" />
            <label style={{ flex: 1 }}>
              <span className="tn" style={{ display: 'block', fontSize: 12 }}>Teléfono que te llama</span>
              <input
                ref={campo}
                tabIndex={abierto ? 0 : -1}
                type="text"
                inputMode="tel"
                enterKeyHint="go"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                aria-label="Teléfono que te llama"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                onBlur={() => !texto && cerrar()}
                className="mono"
                style={{ width: '100%', border: 0, background: 'transparent', color: 'var(--f-tinta)', fontSize: 22, outline: 'none', padding: '2px 0' }}
              />
            </label>
            <span className="kbd max-md:hidden">Esc</span>
            <button type="button" tabIndex={abierto ? 0 : -1} onClick={cerrar} aria-label="Cerrar" className="btn g ico sm" style={{ width: 28 }}>
              <Ic n="x" t="s" />
            </button>
          </form>

          {aviso && (
            <div className="t3" role="status" aria-live="polite" style={{ padding: '8px 14px', borderTop: '1px solid var(--f-linea)', fontSize: 13, background: 'var(--f-barra)' }}>
              {aviso}
            </div>
          )}
          {filas.map(([telefono, leadKey, nombre, ciudad, etapa]) => (
            <button
              key={leadKey}
              type="button"
              tabIndex={abierto ? 0 : -1}
              // Precarga al apoyar el dedo, antes de soltarlo.
              onPointerDown={() => router.prefetch(urlFicha(leadKey), { kind: PrefetchKind.FULL })}
              onClick={() => ir(leadKey)}
              className="row"
              style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 12, padding: '10px 14px', borderTop: '1px solid var(--f-linea)', textAlign: 'left', cursor: 'pointer', background: 'none', borderLeft: 0, borderRight: 0, borderBottom: 0, font: 'inherit' }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <b className="ell" style={{ display: 'block', fontWeight: 600 }}>{nombre || '(sin nombre)'}</b>
                <div className="tn" style={{ fontSize: 12 }}>{[ciudad, etiquetaEtapa(etapa)].filter(Boolean).join(' · ')}</div>
              </div>
              <span className="mono" style={{ fontSize: 13 }}>{resaltar(telefono)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
