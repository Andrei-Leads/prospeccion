/**
 * Clientes · Webs (lienzo «Webs», 13/12/2026): la web de cada cliente. Las de
 * «Despublicar» (bajas) van primero, en rojo, con «Marcar despublicada».
 */

import type { Metadata } from 'next'
import Link from 'next/link'
import '@/app/clientes-cobros.css'
import { websClientes, type WebFila } from '@/lib/clientes/area-cobros'
import { fechaCorta } from '@/lib/clientes/dinero'
import type { WebEstado } from '@/lib/clientes/consultas'
import { Ic } from '@/components/v2/ic'
import { haceCuanto } from '@/components/clientes/resumen/formato'
import { MarcarDespublicada } from '@/components/clientes/webs/marcar'

export const metadata: Metadata = { title: 'Webs · Clientes' }
export const dynamic = 'force-dynamic'

const ESTADO: Record<WebEstado, { t: string; c: string }> = {
  despublicar: { t: 'Despublicar', c: 'no' },
  publicada: { t: 'Publicada', c: 'si' },
  sin_publicar: { t: 'Sin publicar', c: 'ne' },
  despublicada: { t: 'Despublicada', c: 'ne' },
}

function nota(w: WebFila, ahora: number): string {
  if (w.webEstado === 'despublicar') {
    const desde = w.bajaAt ?? w.despublicarDesde
    return [desde ? `Baja ${haceCuanto(desde, ahora)}` : 'Baja', w.dominioDelCliente ? 'el dominio es suyo' : null].filter(Boolean).join(' · ')
  }
  if (w.webEstado === 'despublicada') return w.dominioDelCliente ? 'El dominio es suyo' : ''
  if (w.estado === 'cancela' && w.cancelaAt) {
    return w.webEstado === 'publicada' ? `Cancela el ${fechaCorta(w.cancelaAt)}: ese día pasará a «Despublicar»` : `Cancela el ${fechaCorta(w.cancelaAt)}`
  }
  if (w.estado === 'impago') return w.webEstado === 'publicada' ? 'Impago: sigue publicada mientras Stripe reintenta' : 'Impago'
  if (w.estado === 'pago_unico') return 'Pago único'
  if (w.estado === 'baja') return 'Baja'
  return ''
}

export default async function PaginaWebs() {
  const webs = await websClientes()
  const ahora = new Date().getTime()
  return (
    <main className="px-4 pt-1.5 pb-[18px] md:px-7 md:pt-[22px] md:pb-12">
      <div style={{ maxWidth: 1160, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="cab">
          <h1>Webs</h1>
          <span className="tn" style={{ fontSize: 13 }}>Cada baja tiene que acabar despublicada. Lo rojo va primero.</span>
        </div>
        {webs.length === 0 ? (
          <div className="card vacio">
            <Ic n="globe" t="l" className="tn" />
            <div style={{ fontWeight: 600 }}>Todavía no hay webs</div>
            <div className="tn" style={{ fontSize: 13 }}>Las webs de los clientes aparecerán aquí al darlos de alta.</div>
          </div>
        ) : (
          <section className="card" style={{ overflow: 'clip' }}>
            <div className="tbw" style={{ ['--tb-min' as string]: '780px' }}>
              <table className="tb tbm" style={{ tableLayout: 'fixed' }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '28%' }}>Negocio</th>
                    <th scope="col" style={{ width: '22%' }}>Dominio</th>
                    <th scope="col" style={{ width: '15%' }}>Estado</th>
                    <th scope="col" style={{ width: '11%' }}>Desde</th>
                    <th scope="col" style={{ width: '24%' }}><span className="sr-only">Acción</span></th>
                  </tr>
                </thead>
                <tbody>
                  {webs.map((w) => {
                    const e = ESTADO[w.webEstado]
                    const n = nota(w, ahora)
                    const desde = w.webEstado === 'despublicar' ? w.despublicarDesde : w.webEstado === 'despublicada' ? w.despublicadaAt : w.altaAt
                    const href = w.webUrl ?? (w.webDominio ? `https://${w.webDominio}` : null)
                    return (
                      <tr key={w.clienteId} className={w.webEstado === 'despublicar' ? 'fila-no' : undefined}>
                        <td className="m-1">
                          <Link href={`/clientes/${w.clienteId}`} className="ell nom plain" title={w.nombre}>{w.nombre}</Link>
                          {n && <div className="tn" style={{ fontSize: 12 }}>{n}</div>}
                        </td>
                        <td className="mono ell">
                          {href ? (
                            <a href={href} target="_blank" rel="noreferrer" style={{ color: 'var(--f-tinta-2)' }} title={w.webDominio ?? href}>
                              {w.webDominio ?? href.replace(/^https?:\/\//, '')}
                            </a>
                          ) : (
                            <span className="tn">—</span>
                          )}
                        </td>
                        <td><span className={`est ${e.c}`}>{e.t}</span></td>
                        <td className="mono t2">{desde ? fechaCorta(desde) : '—'}</td>
                        <td className={w.webEstado === 'despublicar' ? 'm-acc' : 'm-0'} style={{ textAlign: 'right' }}>
                          {w.webEstado === 'despublicar' && <MarcarDespublicada clienteId={w.clienteId} nombre={w.nombre} />}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </main>
  )
}
