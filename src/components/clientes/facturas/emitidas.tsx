'use client'

/** Lista de facturas emitidas con «Buscar por número» (filtra al escribir). */

import Link from 'next/link'
import { useState } from 'react'
import { Ic } from '@/components/v2/ic'

export type FilaEmitida = { id: number; codigo: string; fecha: string; negocio: string; clienteId: number; total: string }

export function Emitidas({ filas }: { filas: FilaEmitida[] }) {
  const [q, setQ] = useState('')
  const busca = q.trim().replace(/\s+/g, '')
  const vistas = busca ? filas.filter((f) => f.codigo.includes(busca)) : filas

  if (filas.length === 0) {
    return (
      <div className="card vacio">
        <Ic n="receipt" t="l" className="tn" />
        <div style={{ fontWeight: 600 }}>Todavía no hay facturas emitidas desde la app</div>
        <div className="tn" style={{ fontSize: 13 }}>Cuando marques una como emitida en «Pendientes», aparecerá aquí.</div>
      </div>
    )
  }

  return (
    <>
      <div style={{ position: 'relative', maxWidth: 300 }}>
        <Ic n="search" t="s" className="tn" style={{ position: 'absolute', left: 10, top: 10, pointerEvents: 'none' }} />
        <input
          className="inp mono"
          type="search"
          placeholder="Buscar por número"
          aria-label="Buscar factura por número"
          inputMode="numeric"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setQ('')}
          style={{ paddingLeft: 32 }}
        />
      </div>
      <section className="card" style={{ overflow: 'clip' }}>
        {vistas.length === 0 ? (
          <p className="tn" style={{ fontSize: 13, padding: '28px 16px', textAlign: 'center' }} role="status">
            Ninguna factura con «{q.trim()}».
          </p>
        ) : (
          <div className="tbw" style={{ ['--tb-min' as string]: '560px' }}>
            <table className="tb tbm" style={{ tableLayout: 'fixed' }}>
              <thead>
                <tr>
                  <th scope="col" style={{ width: '16%' }}>Número</th>
                  <th scope="col" style={{ width: '16%' }}>Fecha</th>
                  <th scope="col" style={{ width: '50%' }}>Negocio</th>
                  <th scope="col" className="num" style={{ width: '18%' }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {vistas.map((f) => (
                  <tr key={f.id}>
                    <td className="mono" style={{ color: 'var(--f-tinta)' }}>{f.codigo}</td>
                    <td className="mono t2">{f.fecha}</td>
                    <td className="ell m-1" title={f.negocio}>
                      <Link href={`/clientes/${f.clienteId}`} style={{ color: 'var(--f-tinta)', textDecoration: 'none' }}>{f.negocio}</Link>
                    </td>
                    <td className="num">{f.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}
