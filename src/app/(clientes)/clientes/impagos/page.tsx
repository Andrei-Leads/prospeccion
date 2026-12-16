/**
 * Clientes · Impagos (lienzo «Impagos», 13/12/2026): clientes con el cobro
 * fallido, cuándo falló y cuándo reintenta Stripe, con «Copiar enlace para
 * cambiar tarjeta» y WhatsApp.
 */

import type { Metadata } from 'next'
import Link from 'next/link'
import '@/app/clientes-cobros.css'
import { impagos } from '@/lib/clientes/consultas'
import { extrasImpagos } from '@/lib/clientes/area-cobros'
import { euros, fechaCorta } from '@/lib/clientes/dinero'
import { Ic } from '@/components/v2/ic'
import { enlaceWhatsApp, telefonoVisible } from '@/components/clientes/cobros/comun'
import { CopiarPortal } from '@/components/clientes/impagos/copiar-portal'

export const metadata: Metadata = { title: 'Impagos · Clientes' }
export const dynamic = 'force-dynamic'

const ordinal = (n: number) => `${n}.º intento`

export default async function PaginaImpagos() {
  const lista = await impagos()
  const extras = await extrasImpagos(lista.map((c) => c.id))

  return (
    <main className="px-4 pt-1.5 pb-[18px] md:px-7 md:pt-[22px] md:pb-12">
      <div style={{ maxWidth: 1160, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="cab">
          <h1>Impagos</h1>
          <span className="tn" style={{ fontSize: 13 }}>Stripe reintenta el cobro durante unos días. Mientras, cuenta en el MRR como «en riesgo».</span>
        </div>

        {lista.length === 0 ? (
          <div className="card vacio">
            <Ic n="check" t="l" className="cs" />
            <div style={{ fontWeight: 600 }}>No hay impagos</div>
            <div className="tn" style={{ fontSize: 13 }}>Todos los clientes están al día con sus cobros.</div>
          </div>
        ) : (
          <section className="card" style={{ overflow: 'clip' }}>
            <div className="tbw" style={{ ['--tb-min' as string]: '860px' }}>
              <table className="tb tbm" style={{ tableLayout: 'fixed' }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '12%' }}>Estado</th>
                    <th scope="col" style={{ width: '24%' }}>Negocio</th>
                    <th scope="col" className="num" style={{ width: '9%' }}>Cuota</th>
                    <th scope="col" style={{ width: '14%' }}>Falló</th>
                    <th scope="col" className="num" style={{ width: '11%' }}>Reintento</th>
                    <th scope="col" style={{ width: '30%' }}><span className="sr-only">Acción</span></th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map((c) => {
                    const x = extras.get(c.id)
                    const tel = x?.telefono ?? c.telefono
                    const wa = enlaceWhatsApp(tel)
                    const sub = [x?.ciudad, telefonoVisible(tel, false)].filter(Boolean).join(' · ')
                    const fallo = c.ultimoFalloAt ?? c.impagoDesde
                    const nota = x?.motivo ?? (c.intentos > 0 ? ordinal(c.intentos) : null)
                    return (
                      <tr key={c.id}>
                        <td><span className="est no">Impago</span></td>
                        <td className="m-1" style={{ minWidth: 0 }}>
                          <Link href={`/clientes/${c.id}`} className="ell nom plain" title={c.nombre}>{c.nombre}</Link>
                          {sub && <div className="mono tn ell" style={{ fontSize: 11 }}>{sub}</div>}
                        </td>
                        <td className="num">{c.importePendiente != null ? euros(c.importePendiente) : '—'}</td>
                        <td>
                          {fallo ? <span className="mono t2">{fechaCorta(fallo)}</span> : <span className="tn">—</span>}
                          {nota && <span className="tn" style={{ fontSize: 12 }}> · {nota}</span>}
                        </td>
                        <td className="num" style={{ color: c.proximoReintento ? 'var(--f-no)' : undefined }}>
                          {c.proximoReintento ? fechaCorta(c.proximoReintento) : <span className="tn">Sin fecha</span>}
                        </td>
                        <td className="m-acc" style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                            {wa && (
                              <a href={wa} target="_blank" rel="noreferrer" className="btn g ico plain" aria-label={`WhatsApp a ${c.nombre}`} title="WhatsApp">
                                <Ic n="wa" t="s" />
                              </a>
                            )}
                            <CopiarPortal />
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
        <p className="tn" style={{ fontSize: 12 }}>Si el último reintento falla, Stripe cancela la suscripción y el cliente pasa a «Baja».</p>
      </div>
    </main>
  )
}
