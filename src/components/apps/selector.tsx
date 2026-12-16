'use client'

/**
 * Selector de apps (lienzo «Switcher1A» + «Sidebar», 13/12/2026): botón arriba
 * de la barra lateral con el icono y el nombre de la app, y un menú que crece
 * desde el botón (escala 0,96 → 1 + opacidad, 150 ms). Con la barra contraída
 * es solo el icono y el menú sale a la derecha.
 *
 *   · El punto rojo cuenta lo urgente de la OTRA app (`aviso`).
 *   · Esc cierra; flechas, Inicio/Fin y Enter dentro del menú.
 *   · Alt+1 / Alt+2 desde cualquier sitio (`useApp`), sin animación: un atajo
 *     de teclado nunca anima.
 *   · El menú va con `position: fixed` (la barra tiene scroll y lo recortaría).
 */

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Ic } from '@/components/v2/ic'
import { APPS, ORDEN, consumirCambio, escribiendo, esMac, etiquetaAtajo, guardarRuta, marcarCambio, otra, ultimaRuta, type App } from './apps'

const nada = () => () => {}
const EASE_OUT = [0.23, 1, 0.32, 1] as const

/** ¿Mac? (después de hidratar; en el servidor, no). */
export function useMac(): boolean {
  return useSyncExternalStore(nada, esMac, () => false)
}

/**
 * Lo que hace cada barra lateral por su app: guarda la página actual como «la
 * última», escucha Alt+1 / Alt+2 y, si se llega desde el selector, hace el
 * fundido de la barra (150 ms; con «reducir movimiento», cambio directo).
 */
export function useApp(app: App, barra: React.RefObject<HTMLElement | null>) {
  const ruta = usePathname()
  const router = useRouter()

  // Con la búsqueda (?…) de ese momento; sin `useSearchParams`, que obligaría
  // a envolver la barra en un <Suspense>.
  useEffect(() => {
    guardarRuta(app, ruta + window.location.search)
  }, [app, ruta])

  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat || escribiendo(e)) return
      const destino = ORDEN.find((a) => APPS[a].codigo === e.code)
      if (!destino) return
      e.preventDefault()
      if (destino !== app) router.push(ultimaRuta(destino))
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [app, router])

  useLayoutEffect(() => {
    if (!consumirCambio()) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    barra.current?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' })
  }, [barra])
}

type Props = {
  app: App
  contraida?: boolean
  /** Lo urgente de la otra app (punto rojo); null mientras carga. */
  aviso: number | null
}

export function SelectorApps({ app, contraida = false, aviso }: Props) {
  const [abierto, setAbierto] = useState(false)
  const [porTeclado, setPorTeclado] = useState(false)
  const [foco, setFoco] = useState(0)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const [destinos, setDestinos] = useState<Record<App, string>>({ crm: APPS.crm.inicio, clientes: APPS.clientes.inicio })
  const boton = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const items = useRef<(HTMLAnchorElement | null)[]>([])
  const reducir = useReducedMotion()
  const mac = useMac()
  const ruta = usePathname()
  const datos = APPS[app]
  const hayAviso = (aviso ?? 0) > 0

  const cerrar = useCallback((devolverFoco: boolean) => {
    setAbierto(false)
    if (devolverFoco) boton.current?.focus()
  }, [])

  function abrir(teclado: boolean) {
    const r = boton.current?.getBoundingClientRect()
    if (!r) return
    // Abierta: debajo del botón (6 px). Contraída: a la derecha, a su altura.
    setPos(contraida ? { top: r.top - 6, left: r.right + 4 } : { top: r.bottom + 6, left: r.left })
    setDestinos({ crm: ultimaRuta('crm'), clientes: ultimaRuta('clientes') })
    setFoco(ORDEN.indexOf(otra(app)))
    setPorTeclado(teclado)
    setAbierto(true)
  }

  // Al abrir, el foco va a la otra app (Enter cambia).
  useEffect(() => {
    if (abierto) items.current[foco]?.focus()
  }, [abierto, foco])

  // Cerrar al navegar, al hacer clic fuera o al cambiar el tamaño.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- cerrar el menú al cambiar de página
    setAbierto(false)
  }, [ruta])
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: PointerEvent) => {
      const t = e.target as Node
      if (!menu.current?.contains(t) && !boton.current?.contains(t)) cerrar(false)
    }
    const redim = () => cerrar(false)
    document.addEventListener('pointerdown', fuera)
    window.addEventListener('resize', redim)
    return () => {
      document.removeEventListener('pointerdown', fuera)
      window.removeEventListener('resize', redim)
    }
  }, [abierto, cerrar])

  function teclaMenu(e: React.KeyboardEvent) {
    const n = ORDEN.length
    if (e.key === 'Escape') {
      e.preventDefault()
      cerrar(true)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setFoco((f) => (f + 1) % n)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setFoco((f) => (f - 1 + n) % n)
    } else if (e.key === 'Home') {
      e.preventDefault()
      setFoco(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      setFoco(n - 1)
    } else if (e.key === 'Tab') {
      cerrar(false)
    }
  }

  function teclaBoton(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (abierto) cerrar(true)
      else abrir(true)
    }
  }

  const atajos = `${etiquetaAtajo('crm', mac)} / ${etiquetaAtajo('clientes', mac)}`
  const animar = !porTeclado
  const desde = reducir ? { opacity: 0 } : { opacity: 0, scale: 0.96 }

  return (
    <>
      <button
        ref={boton}
        type="button"
        className="swb"
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-label={`Cambiar de app. Ahora: ${datos.nombre}${hayAviso ? `. ${APPS[otra(app)].nombre} tiene ${aviso} ${aviso === 1 ? 'aviso' : 'avisos'}` : ''}`}
        title={contraida ? `${datos.nombre} · cambiar de app` : `Cambiar de app  ${atajos}`}
        style={contraida ? { flex: 'none', width: 40, height: 40, padding: 0, justifyContent: 'center' } : undefined}
        onClick={(e) => (abierto ? cerrar(false) : abrir(e.detail === 0))}
        onKeyDown={teclaBoton}
      >
        <span className="appic">
          <Ic n={datos.icono} t="s" />
          {hayAviso && !abierto && <span className="rdot" style={{ top: -3, right: -3 }} />}
        </span>
        {!contraida && (
          <>
            <span className="ell">{datos.nombre}</span>
            <Ic n="updown" t="s" className="tn" style={{ marginLeft: 'auto' }} />
          </>
        )}
      </button>
      <AnimatePresence>
        {abierto && pos && (
          <motion.div
            ref={menu}
            key="menu"
            className="float swm"
            role="menu"
            aria-label="Apps"
            style={{ top: pos.top, left: pos.left }}
            initial={animar ? desde : false}
            animate={{ opacity: 1, scale: 1, transition: { duration: 0.15, ease: EASE_OUT } }}
            exit={animar ? { ...desde, transition: { duration: 0.1, ease: EASE_OUT } } : { opacity: 0, transition: { duration: 0 } }}
            onKeyDown={teclaMenu}
          >
            {ORDEN.map((a, i) => {
              const actual = a === app
              const d = APPS[a]
              return (
                <Link
                  key={a}
                  ref={(el) => {
                    items.current[i] = el
                  }}
                  href={actual ? ruta : destinos[a]}
                  className={`swi plain${foco === i ? ' foc' : ''}`}
                  role="menuitemradio"
                  aria-checked={actual}
                  tabIndex={foco === i ? 0 : -1}
                  onMouseEnter={() => setFoco(i)}
                  onClick={(e) => {
                    if (actual) {
                      e.preventDefault()
                      cerrar(true)
                    } else {
                      marcarCambio()
                      setAbierto(false)
                    }
                  }}
                >
                  <span className={actual ? 'appic on' : 'appic'}>
                    <Ic n={d.icono} t="s" />
                  </span>
                  <span>{d.nombre}</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {!actual && hayAviso && (
                      <span className="mono" style={{ fontSize: 11, fontWeight: 600, color: 'var(--f-no)' }}>
                        ● {aviso}
                      </span>
                    )}
                    <span className="kbd">{etiquetaAtajo(a, mac)}</span>
                    <Ic n="check" t="s" style={{ visibility: actual ? 'visible' : 'hidden' }} />
                  </span>
                  <small>{d.desc}</small>
                </Link>
              )
            })}
            <div className="sep" style={{ margin: '4px 0' }} />
            <div className="mono tn" style={{ fontSize: 11, padding: '4px 8px 2px' }}>
              Cada app vuelve a la última página que dejaste.
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}

/** Filas «Apps» de la hoja «Más» del móvil (lienzo Movil · Más). */
export function FilasApps({ app, aviso }: { app: App; aviso: number | null }) {
  const [destino] = useState(() => (typeof window === 'undefined' ? APPS[otra(app)].inicio : ultimaRuta(otra(app))))
  const ruta = usePathname()
  return (
    <>
      <span className="lbl" style={{ padding: '2px 12px 4px' }}>
        Apps
      </span>
      {ORDEN.map((a) => {
        const actual = a === app
        const d = APPS[a]
        return (
          <Link
            key={a}
            href={actual ? ruta : destino}
            className="big plain"
            aria-current={actual ? 'page' : undefined}
            style={actual ? undefined : { background: 'var(--f-alto)' }}
            onClick={actual ? undefined : marcarCambio}
          >
            <span className={actual ? 'appic on' : 'appic'} style={{ width: 36, height: 36 }}>
              <Ic n={d.icono} />
            </span>
            <span style={{ fontWeight: 600 }}>{d.nombre}</span>
            {actual ? (
              <Ic n="check" />
            ) : (aviso ?? 0) > 0 ? (
              <span className="mono" style={{ fontSize: 12, fontWeight: 600, color: 'var(--f-no)' }}>
                ● {aviso}
              </span>
            ) : (
              <span />
            )}
            <small>{d.desc}</small>
          </Link>
        )
      })}
      <div className="sep" style={{ margin: '6px 0' }} />
    </>
  )
}
