'use client'

/**
 * Hoja «Más» del móvil (lienzo Movil · Más, 13/12/2026): sube desde abajo
 * sobre la barra inferior, con el asa, las filas de apps arriba y lo que no
 * cabe en la barra. Esc o tocar fuera la cierran; el foco vuelve a «Más».
 * Entra en 240 ms y sale en 180 ms (curva de cajón de iOS); con «reducir
 * movimiento», solo opacidad.
 */

import { useEffect, useRef } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

const CAJON = [0.32, 0.72, 0, 1] as const

export function HojaMas({
  abierta,
  cerrar,
  children,
}: {
  abierta: boolean
  cerrar: () => void
  children: React.ReactNode
}) {
  const reducir = useReducedMotion()
  const hoja = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!abierta) return
    const antes = document.activeElement as HTMLElement | null
    hoja.current?.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true })
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cerrar()
    }
    window.addEventListener('keydown', tecla)
    return () => {
      window.removeEventListener('keydown', tecla)
      antes?.focus?.({ preventScroll: true })
    }
  }, [abierta, cerrar])

  return (
    <AnimatePresence>
      {abierta && (
        <div className="fixed inset-0 z-[70] md:hidden">
          <motion.div
            className="scrim absolute inset-0"
            onClick={cerrar}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.2 } }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
          />
          <motion.div
            ref={hoja}
            role="dialog"
            aria-modal="true"
            aria-label="Más"
            className="float absolute inset-x-0 bottom-0"
            style={{
              borderRadius: '14px 14px 0 0',
              padding: '8px 12px max(34px, calc(env(safe-area-inset-bottom) + 14px))',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              maxHeight: '88dvh',
              overflowY: 'auto',
              overscrollBehavior: 'contain',
            }}
            initial={reducir ? { opacity: 0 } : { transform: 'translateY(100%)' }}
            animate={reducir ? { opacity: 1 } : { transform: 'translateY(0%)', transition: { duration: 0.24, ease: CAJON } }}
            exit={reducir ? { opacity: 0 } : { transform: 'translateY(100%)', transition: { duration: 0.18, ease: CAJON } }}
          >
            <span aria-hidden style={{ width: 36, height: 4, borderRadius: 2, background: 'var(--f-linea-2)', alignSelf: 'center', marginBottom: 8, flex: 'none' }} />
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
