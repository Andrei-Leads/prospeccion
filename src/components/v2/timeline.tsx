'use client'

/**
 * Línea de tiempo del lead (lienzo «Timeline»): llamadas, WhatsApp, notas,
 * cambios de etapa e informes de Claude en una sola lista. «full» lleva
 * filtros y «Quedaste en» fijado arriba; «corto» son los tres últimos.
 */

import { useState } from 'react'
import Link from 'next/link'
import { Ic, type NombreIcono } from './ic'
import type { Evento, Quedaste } from '@/lib/ficha-v2'

const FILTROS = ['Todo', 'Llamadas', 'WhatsApp', 'Notas', 'Cambios de etapa', 'Claude'] as const
type Filtro = (typeof FILTROS)[number]

function FilaEvento({ e }: { e: Evento }) {
  const [abierto, setAbierto] = useState(false)
  const largo = e.cuerpo.length > 220
  const contenido = (
    <>
      <span className="ib">
        <Ic n={e.icono as NombreIcono} t="s" />
      </span>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 8px', fontSize: 13 }}>
          <b style={{ fontWeight: 600 }}>{e.tipo}</b>
          {e.punto && <span className={e.punto === 'neutro' ? 'dot' : `dot ${e.punto}`} />}
          {e.cabeza && <span className="t2">{e.cabeza}</span>}
          <span className="mono tn" style={{ fontSize: 11, marginLeft: 'auto' }}>{e.cuando}</span>
        </span>
        {e.cuerpo && (
          <span className={largo && !abierto ? 'clamp3' : ''} style={{ display: largo && !abierto ? '-webkit-box' : 'block', color: 'var(--f-tinta-2)', fontSize: 13, marginTop: 2 }}>
            {e.cuerpo}
          </span>
        )}
        {e.proximo && e.cat !== 'Claude' && (
          <span className="mono co" style={{ display: 'block', fontSize: 11, marginTop: 2 }}>{e.proximo}</span>
        )}
        {largo && (
          <span className="ce" style={{ display: 'block', fontSize: 12, marginTop: 2 }}>{abierto ? 'Ver menos' : 'Ver más'}</span>
        )}
      </span>
    </>
  )
  // Los informes de Claude abren el ticket, donde se leen enteros.
  if (e.cat === 'Claude' && e.proximo)
    return (
      <Link href={e.proximo} className="ev plain" style={{ textDecoration: 'none' }}>
        {contenido}
      </Link>
    )
  return (
    <button type="button" className="ev" onClick={() => largo && setAbierto((a) => !a)} aria-expanded={largo ? abierto : undefined}>
      {contenido}
    </button>
  )
}

export function Timeline({
  eventos,
  quedaste,
  modo = 'full',
}: {
  eventos: Evento[]
  quedaste: Quedaste | null
  modo?: 'full' | 'corto'
}) {
  const [filtro, setFiltro] = useState<Filtro>('Todo')
  const full = modo === 'full'
  const lista = full ? eventos.filter((e) => filtro === 'Todo' || e.cat === filtro) : eventos.slice(0, 3)
  const fijado = full && quedaste && (filtro === 'Todo' || filtro === 'Llamadas')

  return (
    <section aria-label="Línea de tiempo" style={{ background: 'var(--f-panel)', border: '1px solid var(--f-linea)', borderRadius: 8, overflow: 'clip' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '12px 12px 10px 16px', borderBottom: '1px solid var(--f-linea)' }}>
        <h3 style={{ fontSize: 14, fontWeight: 600, marginRight: 6 }}>{full ? 'Línea de tiempo' : 'Últimos movimientos'}</h3>
        {full && (
          <div role="group" aria-label="Filtrar" style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {FILTROS.map((f) => (
              <button
                key={f}
                type="button"
                className={f === filtro ? 'pill on' : 'pill'}
                aria-pressed={f === filtro}
                onClick={() => setFiltro(f)}
                style={{ height: 26 }}
              >
                {f}
              </button>
            ))}
          </div>
        )}
      </div>

      {fijado && (
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--f-linea)', background: 'var(--f-llamada)' }}>
          <div className="mono" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 10px', fontSize: 12 }}>
            <span className="lbl" style={{ color: 'var(--f-tinta-2)' }}>Quedaste en</span>
            <span>
              {quedaste.fecha} · {quedaste.relativo}
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span className={quedaste.punto === 'neutro' ? 'dot' : `dot ${quedaste.punto}`} />
              {quedaste.resultado}
            </span>
            {quedaste.proximo && <span className="co">{quedaste.proximo}</span>}
          </div>
          <p style={{ fontSize: 16, lineHeight: 1.45, marginTop: 8 }}>{quedaste.texto}</p>
        </div>
      )}

      {lista.map((e) => (
        <FilaEvento key={e.id} e={e} />
      ))}

      {eventos.length === 0 && <p className="tn" style={{ padding: '20px 16px' }}>Primera llamada. Nadie ha llamado a este número todavía.</p>}
    </section>
  )
}
