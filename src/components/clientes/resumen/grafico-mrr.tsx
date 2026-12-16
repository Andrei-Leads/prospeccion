'use client'

/**
 * «Ingresos recurrentes» (lienzo «Resumen»): MRR a fin de cada uno de los
 * últimos 12 meses en barras de CSS. El mes actual va resaltado con su cifra
 * encima; el resto, en el tooltip (400 ms el primero, los vecinos al momento).
 * Para lectores de pantalla, la gráfica entera es una imagen con su resumen.
 * Las cifras no se animan.
 */

import { useEffect, useRef, useState } from 'react'
import { retardoTip, tipAbierto, tipCerrado } from '../tip'

type Barra = { mes: string; corto: string; alto: string; actual: boolean; cifra: string; tip: string; valor: number }

export function GraficoMrr({ barras, eje, aria }: { barras: Barra[]; eje: string[]; aria: string }) {
  const [tip, setTip] = useState<number | null>(null)
  const temporizador = useRef<number | undefined>(undefined)
  const abierto = useRef(false)

  useEffect(
    () => () => {
      window.clearTimeout(temporizador.current)
      if (abierto.current) tipCerrado()
    },
    [],
  )

  function entrar(i: number) {
    window.clearTimeout(temporizador.current)
    const mostrar = () => {
      if (!abierto.current) tipAbierto()
      abierto.current = true
      setTip(i)
    }
    const r = abierto.current ? 0 : retardoTip()
    if (r === 0) mostrar()
    else temporizador.current = window.setTimeout(mostrar, r)
  }
  function salir() {
    window.clearTimeout(temporizador.current)
    if (abierto.current) tipCerrado()
    abierto.current = false
    setTip(null)
  }

  return (
    <div role="img" aria-label={aria} style={{ display: 'grid', gridTemplateColumns: '44px minmax(0, 1fr)', gap: 6 }}>
      <div className="mono tn" style={{ fontSize: 10, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', textAlign: 'right', height: 150 }}>
        {eje.map((e) => (
          <span key={e}>{e}</span>
        ))}
      </div>
      <div
        style={{ position: 'relative', height: 150, borderBottom: '1px solid var(--f-linea-2)', background: 'linear-gradient(var(--f-linea) 1px, transparent 1px) 0 0 / 100% 75px' }}
        onPointerLeave={salir}
      >
        <div style={{ position: 'absolute', inset: 0, display: 'grid', gridTemplateColumns: `repeat(${barras.length}, minmax(0, 1fr))`, gap: 6, alignItems: 'end', padding: '0 2px' }}>
          {barras.map((b, i) => (
            <div
              key={b.mes}
              onPointerEnter={() => entrar(i)}
              style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 4, position: 'relative' }}
            >
              {b.actual && b.valor > 0 && (
                <span className="mono" style={{ fontSize: 10, color: 'var(--f-tinta)', textAlign: 'center', lineHeight: 1.3 }}>
                  {b.cifra}
                </span>
              )}
              <div className={b.actual && b.valor > 0 ? 'bar cur' : 'bar'} style={{ width: '100%', maxWidth: 26, height: b.alto }} />
              {tip === i && (
                <span
                  className="tip mono"
                  style={{
                    // Encima de la barra, sin salirse de la gráfica (en las altas tapa la cifra, que dice lo mismo).
                    bottom: `min(calc(${b.valor > 0 ? b.alto : '2px'} + ${b.actual && b.valor > 0 ? 34 : 8}px), calc(100% - 26px))`,
                    ...(i < 2 ? { left: 0 } : i > barras.length - 3 ? { right: 0 } : { left: '50%', transform: 'translateX(-50%)' }),
                  }}
                >
                  {b.tip}
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
      <span />
      <div className="mono tn" style={{ display: 'grid', gridTemplateColumns: `repeat(${barras.length}, minmax(0, 1fr))`, gap: 6, fontSize: 10, textAlign: 'center', padding: '0 2px' }}>
        {barras.map((b) => (
          <span key={b.mes} style={{ color: b.actual ? 'var(--f-tinta)' : 'var(--f-tenue)' }}>
            {b.corto}
          </span>
        ))}
      </div>
    </div>
  )
}
