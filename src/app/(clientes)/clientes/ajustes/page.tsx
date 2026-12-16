/**
 * Clientes · Ajustes (lienzo «Ajustes», 13/12/2026): planes (solo lectura),
 * enlaces de pago para copiar, conexión con Stripe (últimos avisos) y serie de
 * facturas. Enseña con discreción el modo de Stripe (live / test).
 */

import type { Metadata } from 'next'
import '@/app/clientes-cobros.css'
import { siguienteNumeroFactura } from '@/lib/clientes/consultas'
import { avisosStripe, saludStripe } from '@/lib/clientes/area-cobros'
import { diaMadrid } from '@/lib/clientes/dinero'
import { modoStripe } from '@/lib/clientes/modo'
import { ENLACES_PAGO } from '@/lib/clientes/enlaces'
import { saludStripe as estadoSalud, diaHora } from '@/components/clientes/resumen/formato'
import { Porque } from '@/components/clientes/resumen/porque'
import { PLANTILLA_FACTURA } from '@/components/clientes/cobros/comun'
import { nombreTipo, planes, resultadoAviso, textoAviso } from '@/components/clientes/ajustes/formato'
import { CopiarEnlace } from '@/components/clientes/ajustes/copiar-enlace'

export const metadata: Metadata = { title: 'Ajustes · Clientes' }
export const dynamic = 'force-dynamic'

const lista: React.CSSProperties = { listStyle: 'none', margin: 0, padding: 0, border: '1px solid var(--f-linea)', borderRadius: 6 }
const tarjeta: React.CSSProperties = { padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }

export default async function PaginaAjustes() {
  const anio = Number(diaMadrid().slice(0, 4))
  const [salud, avisos, siguiente] = await Promise.all([saludStripe(), avisosStripe(10), siguienteNumeroFactura(anio)])
  const ahora = new Date().getTime()
  const estado = estadoSalud(salud, ahora)
  const modo = modoStripe()
  const ps = planes()

  return (
    <main className="px-4 pt-1.5 pb-[18px] md:px-7 md:pt-[22px] md:pb-12">
      <div style={{ maxWidth: 1160, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="cab">
          <h1>Ajustes</h1>
          <span className="mono tn" style={{ fontSize: 12, marginLeft: 'auto' }} title={modo === 'live' ? 'Datos reales de Stripe (STRIPE_MODO=live)' : 'Datos del sandbox de Stripe (STRIPE_MODO=test)'}>
            Stripe · modo {modo === 'live' ? 'live' : 'test (pruebas)'}
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(420px, 100%), 1fr))', gap: 18, alignItems: 'start' }}>
          <section className="card" aria-labelledby="pl" style={tarjeta}>
            <h2 id="pl" className="lbl" style={{ color: 'var(--f-tinta)' }}>Planes</h2>
            <ul style={lista}>
              {ps.map((p, i) => (
                <li key={p.nombre} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '10px 12px', borderBottom: i < ps.length - 1 ? '1px solid var(--f-linea)' : 0 }}>
                  <span>{p.nombre}</span>
                  <span className="mono" style={{ whiteSpace: 'nowrap' }}>{p.precio}</span>
                </li>
              ))}
            </ul>
            <p className="tn" style={{ fontSize: 12 }}>Los precios se cambian en Stripe</p>
          </section>

          <section className="card" aria-labelledby="en" style={tarjeta}>
            <h2 id="en" className="lbl" style={{ color: 'var(--f-tinta)' }}>Enlaces de pago</h2>
            <ul style={lista}>
              {ENLACES_PAGO.map((e, i) => (
                <li key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderBottom: i < ENLACES_PAGO.length - 1 ? '1px solid var(--f-linea)' : 0 }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block' }}>{e.nombre}</span>
                    <span className="mono tn" style={{ fontSize: 12 }}>{e.cobra}</span>
                  </span>
                  <CopiarEnlace url={e.url} nombre={e.nombre} />
                </li>
              ))}
            </ul>
            <p className="tn" style={{ fontSize: 12 }}>Desde la ficha de un lead, el enlace se copia ya identificado</p>
          </section>

          <section className="card" aria-labelledby="cs" style={{ ...tarjeta, gridColumn: '1 / -1', gap: 12 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 14px' }}>
              <h2 id="cs" className="lbl" style={{ color: 'var(--f-tinta)' }}>Conexión con Stripe</h2>
              <span className="mono" style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, color: estado.color }}>
                <span className={`dot ${estado.dot}`} aria-hidden />
                {estado.dot === 'si' ? 'Stripe conectado' : estado.texto}
              </span>
              {estado.porque && <Porque texto={estado.porque} />}
              {salud.ultimoEventoAt && (
                <span className="mono tn" style={{ fontSize: 12 }}>Último aviso recibido {diaHora(salud.ultimoEventoAt)}</span>
              )}
              <span className="mono" style={{ fontSize: 12, color: salud.errores7d > 0 ? 'var(--f-no)' : 'var(--f-tenue)' }}>
                Errores (7 días): {salud.errores7d}
              </span>
            </div>
            {salud.ultimoError && salud.errores7d > 0 && (
              <p className="banner no" style={{ fontSize: 13, padding: '9px 12px' }}>
                <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                  Último error, {diaHora(salud.ultimoError.recibidoAt)} ({nombreTipo(salud.ultimoError.tipo)}):{' '}
                  {salud.ultimoError.error ?? 'sin detalle'}. Stripe lo reintenta solo durante 3 días.
                </span>
              </p>
            )}
            {avisos.length === 0 ? (
              <p className="tn" style={{ fontSize: 13, padding: '20px 0', textAlign: 'center' }}>
                Cuando alguien pague, cancele o falle un cobro, Stripe avisará a la app y saldrá aquí.
              </p>
            ) : (
              <div className="tbw" style={{ ['--tb-min' as string]: '560px', border: '1px solid var(--f-linea)', borderRadius: 6 }}>
                <table className="tb tbm" style={{ tableLayout: 'fixed' }}>
                  <caption className="tn" style={{ textAlign: 'left', fontSize: 12, padding: '8px 12px 6px', captionSide: 'top' }}>
                    Últimos {avisos.length} avisos recibidos
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: '18%' }}>Hora</th>
                      <th scope="col" style={{ width: '60%' }}>Aviso</th>
                      <th scope="col" style={{ width: '22%' }}>Resultado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {avisos.map((a) => {
                      const r = resultadoAviso(a)
                      const t = textoAviso(a)
                      return (
                        <tr key={a.id}>
                          <td className="mono t2">{diaHora(a.recibidoAt)}</td>
                          <td className="ell m-1" title={`${t} (${a.tipo}, ${a.id})`}>{t}</td>
                          <td>
                            <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
                              <span className={`chip ${r.c}`} title={a.error ?? undefined}>{r.t}</span>
                              {a.repeticiones > 0 && (
                                <span className="chip" title={`Stripe lo envió ${a.repeticiones + 1} veces; solo cuenta una`}>Repetido</span>
                              )}
                            </span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card" aria-labelledby="fa" style={tarjeta}>
            <h2 id="fa" className="lbl" style={{ color: 'var(--f-tinta)' }}>Facturas</h2>
            <dl className="kv" style={{ margin: 0, gridTemplateColumns: '150px minmax(0, 1fr)' }}>
              <dt>Siguiente número</dt>
              <dd className="mono">{anio}-{siguiente}</dd>
              <dt>Serie</dt>
              <dd className="mono">{anio}-NN · IVA 21 % incluido</dd>
              <dt>Plantilla</dt>
              <dd><a href={PLANTILLA_FACTURA} target="_blank" rel="noreferrer">Abrir plantilla ↗</a></dd>
            </dl>
          </section>
        </div>
      </div>
    </main>
  )
}
