'use client'

/** «¿Por qué?» de la salud de Stripe: tooltip `.tip` con el retardo común; también con el teclado. */

import { useId, useRef, useState } from 'react'
import { retardoTip, tipAbierto, tipCerrado } from '../tip'

export function Porque({ texto }: { texto: string }) {
  const [ver, setVer] = useState(false)
  const t = useRef<number | undefined>(undefined)
  const id = useId()
  const abrir = (al: boolean) => {
    window.clearTimeout(t.current)
    const mostrar = () => {
      setVer((v) => {
        if (!v) tipAbierto()
        return true
      })
    }
    const r = al ? 0 : retardoTip()
    if (r === 0) mostrar()
    else t.current = window.setTimeout(mostrar, r)
  }
  const cerrar = () => {
    window.clearTimeout(t.current)
    setVer((v) => {
      if (v) tipCerrado()
      return false
    })
  }
  return (
    <span style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        type="button"
        className="tn mono"
        aria-describedby={ver ? id : undefined}
        onPointerEnter={() => abrir(false)}
        onPointerLeave={cerrar}
        onFocus={() => abrir(true)}
        onBlur={cerrar}
        onClick={() => (ver ? cerrar() : abrir(true))}
        onKeyDown={(e) => e.key === 'Escape' && cerrar()}
        style={{ background: 'none', border: 0, padding: 0, font: 'inherit', fontSize: 12, cursor: 'help', borderBottom: '1px dotted var(--f-tenue)' }}
      >
        ¿Por qué?
      </button>
      {ver && (
        <span id={id} role="tooltip" className="tip" style={{ bottom: 'calc(100% + 6px)', left: 0, whiteSpace: 'normal', width: 280, fontFamily: 'var(--font-geist), system-ui, sans-serif' }}>
          {texto}
        </span>
      )}
    </span>
  )
}
