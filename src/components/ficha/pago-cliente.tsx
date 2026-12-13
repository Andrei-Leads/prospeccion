'use client'

/**
 * Lo que la ficha del lead enseña de «Clientes» (fase 4, lienzo «Ficha»,
 * variantes pago=menu y pago=cliente):
 *
 *   · `EnlacePago`: botón partido «Copiar enlace de pago | ▾» arriba de la
 *     columna derecha. La parte grande copia el enlace elegido (por defecto el
 *     «Plan estándar») identificado con el lead; la flecha abre el menú con
 *     los dos enlaces (la elegida con check), que crece desde la flecha.
 *   · `ChipCliente`: «Cliente · Activo desde 13 dic ›» junto al nombre, que
 *     lleva a su ficha en «Clientes». Solo si el lead tiene cliente.
 */

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { toast } from 'sonner'
import { Ic } from '@/components/v2/ic'
import { copiarTexto } from '@/components/tickets/comun'
import { ENLACES_DE_PAGO, enlaceDePago, type IdEnlace } from '@/lib/clientes/enlace-lead'
import type { ClienteDeLead } from '@/lib/clientes/crm'

const EASE_OUT = [0.23, 1, 0.32, 1] as const

export function ChipCliente({ cliente }: { cliente: ClienteDeLead | null }) {
  if (!cliente) return null
  const tono = cliente.tono === 'ne' ? '' : ` ${cliente.tono}`
  return (
    <Link href={`/clientes/${cliente.id}`} className={`chip plain${tono}`} style={{ height: 24, textDecoration: 'none' }}>
      Cliente · {cliente.etiqueta} ›
    </Link>
  )
}

export function EnlacePago({ leadKey, nombre }: { leadKey: string; nombre: string }) {
  const [elegido, setElegido] = useState<IdEnlace>('estandar')
  const [abierto, setAbierto] = useState(false)
  const [porTeclado, setPorTeclado] = useState(false)
  const [foco, setFoco] = useState(0)
  const flecha = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const items = useRef<(HTMLButtonElement | null)[]>([])
  const reducir = useReducedMotion()

  const cerrar = useCallback((devolverFoco: boolean) => {
    setAbierto(false)
    if (devolverFoco) flecha.current?.focus()
  }, [])

  async function copiar(id: IdEnlace) {
    const enlace = enlaceDePago(id, leadKey)
    if (await copiarTexto(enlace)) {
      toast.success(`Enlace copiado para ${nombre}. Al pagar, pasa a cliente sola.`)
    } else {
      toast.error('No se ha podido copiar el enlace.', { description: enlace })
    }
  }

  function abrir(teclado: boolean) {
    setFoco(Math.max(0, ENLACES_DE_PAGO.findIndex((e) => e.id === elegido)))
    setPorTeclado(teclado)
    setAbierto(true)
  }

  useEffect(() => {
    if (abierto) items.current[foco]?.focus()
  }, [abierto, foco])

  useEffect(() => {
    if (!abierto) return
    const fuera = (e: PointerEvent) => {
      const t = e.target as Node
      if (!menu.current?.contains(t) && !flecha.current?.contains(t)) cerrar(false)
    }
    document.addEventListener('pointerdown', fuera)
    return () => document.removeEventListener('pointerdown', fuera)
  }, [abierto, cerrar])

  function teclaMenu(e: React.KeyboardEvent) {
    const n = ENLACES_DE_PAGO.length
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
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

  function teclaFlecha(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!abierto) abrir(true)
    }
  }

  function elegir(id: IdEnlace) {
    setElegido(id)
    cerrar(true)
    void copiar(id)
  }

  const animar = !porTeclado && !reducir
  const desde = animar ? { opacity: 0, scale: 0.96 } : { opacity: 0 }

  return (
    <div style={{ position: 'relative' }}>
      <div className="split" style={{ width: '100%' }}>
        <button type="button" className="btn lg" style={{ flex: 1 }} onClick={() => void copiar(elegido)}>
          <Ic n="euro" />
          Copiar enlace de pago
        </button>
        <button
          ref={flecha}
          type="button"
          className="btn lg"
          aria-label="Elegir enlace de pago"
          aria-haspopup="menu"
          aria-expanded={abierto}
          style={abierto ? { background: 'var(--f-alto-3)' } : undefined}
          onClick={(e) => (abierto ? cerrar(false) : abrir(e.detail === 0))}
          onKeyDown={teclaFlecha}
        >
          <Ic n="down" t="s" />
        </button>
      </div>
      <AnimatePresence>
        {abierto && (
          <motion.div
            ref={menu}
            key="menu"
            className="float"
            role="menu"
            aria-label="Enlace de pago"
            style={{ position: 'absolute', right: 0, top: 50, width: 300, maxWidth: '100%', padding: 4, zIndex: 20, transformOrigin: 'top right' }}
            initial={porTeclado ? false : desde}
            animate={{ opacity: 1, scale: 1, transition: { duration: 0.15, ease: EASE_OUT } }}
            exit={porTeclado ? { opacity: 0, transition: { duration: 0 } } : { ...desde, transition: { duration: 0.1, ease: EASE_OUT } }}
            onKeyDown={teclaMenu}
          >
            {ENLACES_DE_PAGO.map((e, i) => (
              <button
                key={e.id}
                ref={(el) => {
                  items.current[i] = el
                }}
                type="button"
                role="menuitemradio"
                aria-checked={e.id === elegido}
                tabIndex={i === foco ? 0 : -1}
                className={i === foco ? 'mi foc' : 'mi'}
                onMouseEnter={() => setFoco(i)}
                onClick={() => elegir(e.id)}
              >
                <Ic n="check" t="s" style={e.id === elegido ? undefined : { visibility: 'hidden' }} />
                <span style={{ flex: 1 }}>{e.nombre}</span>
                <span className="mono tn" style={{ fontSize: 12 }}>
                  {e.precio}
                </span>
              </button>
            ))}
            <div className="sep" style={{ margin: '4px 0' }} />
            <div className="tn" style={{ fontSize: 12, padding: '6px 10px 8px' }}>
              El enlace va identificado con este lead: al pagar, pasa a cliente sola.
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
