'use client'

/**
 * Aviso con «Deshacer» y cuenta atrás de 8 s (lienzo «SinAsignar», toast). Se
 * pinta dentro de Sonner (`toast.custom`, arriba en el centro). La cuenta se
 * para mientras el puntero o el foco están encima; al llegar a 0, se cierra.
 */

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Ic } from '@/components/v2/ic'

const SEGUNDOS = 8

export function ToastDeshacer({ id, onDeshacer, children }: { id: string | number; onDeshacer: () => void; children: React.ReactNode }) {
  const [quedan, setQuedan] = useState(SEGUNDOS)
  const pausa = useRef(false)

  useEffect(() => {
    const t = window.setInterval(() => {
      if (!pausa.current) setQuedan((q) => q - 1)
    }, 1000)
    return () => window.clearInterval(t)
  }, [])

  useEffect(() => {
    if (quedan <= 0) toast.dismiss(id)
  }, [quedan, id])

  return (
    <div
      role="status"
      className="float toast"
      onPointerEnter={() => (pausa.current = true)}
      onPointerLeave={() => (pausa.current = false)}
      onFocus={() => (pausa.current = true)}
      onBlur={() => (pausa.current = false)}
    >
      <Ic n="check" t="s" className="cs" />
      <span style={{ minWidth: 0 }}>{children}</span>
      <button
        type="button"
        className="btn sm"
        onClick={() => {
          toast.dismiss(id)
          onDeshacer()
        }}
      >
        Deshacer
      </button>
      <span className="mono tn" style={{ fontSize: 11, minWidth: 22, textAlign: 'right' }} aria-hidden>
        {Math.max(0, quedan)} s
      </span>
    </div>
  )
}
