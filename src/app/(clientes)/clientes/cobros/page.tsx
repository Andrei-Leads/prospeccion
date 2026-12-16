/**
 * Clientes · Cobros (lienzo «Cobros», 13/12/2026): cobros de un mes
 * (`?mes=AAAA-MM`, por defecto el actual) con filtro por estado
 * (`?estado=pagados|fallidos`). Un pago sin asignar sale en rojo con «Vincular»;
 * un cobro pagado sin factura, con «Pendiente» (abre «Emitir factura»).
 */

import type { Metadata } from 'next'
import Link from 'next/link'
import '@/app/clientes-cobros.css'
import { cobros } from '@/lib/clientes/consultas'
import { esMes, euros, mesCorto, mesLargo, mesMadrid } from '@/lib/clientes/dinero'
import { pendientesDeAsignar } from '@/lib/clientes/area-cobros'
import { Ic } from '@/components/v2/ic'
import { emailCorto, fechaCobro } from '@/components/clientes/cobros/comun'

export const metadata: Metadata = { title: 'Cobros · Clientes' }
export const dynamic = 'force-dynamic'

type Filtro = 'todos' | 'pagados' | 'fallidos'

function moverMes(mes: string, delta: number): string {
  const [a, m] = mes.split('-').map(Number)
  const d = new Date(Date.UTC(a, m - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

function url(mes: string, actual: string, estado: Filtro): string {
  const q = new URLSearchParams()
  if (mes !== actual) q.set('mes', mes)
  if (estado !== 'todos') q.set('estado', estado)
  const s = q.toString()
  return s ? `/clientes/cobros?${s}` : '/clientes/cobros'
}

export default async function PaginaCobros({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const actual = mesMadrid()
  const pedido = typeof sp.mes === 'string' && esMes(sp.mes) ? sp.mes : actual
  const mes = pedido > actual ? actual : pedido
  const estado: Filtro = sp.estado === 'pagados' || sp.estado === 'fallidos' ? sp.estado : 'todos'

  const [datos, pendientes] = await Promise.all([cobros(mes), pendientesDeAsignar()])
  const filas = datos.filas.filter((f) =>
    estado === 'todos' ? true : estado === 'pagados' ? f.estado === 'pagado' : f.estado === 'fallido',
  )
  const nombreMes = mesLargo(mes).split(' ')[0]
  const enCurso = mes === actual
  const [anio] = mes.split('-')

  return (
    <main className="px-4 pt-1.5 pb-[18px] md:px-7 md:pt-[22px] md:pb-12">
      <div style={{ maxWidth: 1160, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="cab">
          <h1>Cobros</h1>
          <nav className="mes" aria-label="Mes">
            <Link href={url(moverMes(mes, -1), actual, estado)} className="btn g ico sm plain" aria-label="Mes anterior" style={{ width: 28 }}>
              <Ic n="left" t="s" />
            </Link>
            <span className="mono" aria-live="polite">{mesCorto(mes)} {anio}</span>
            {enCurso ? (
              <span className="btn g ico sm" aria-disabled="true" aria-label="Mes siguiente" style={{ width: 28, opacity: 0.45 }}>
                <Ic n="right" t="s" />
              </span>
            ) : (
              <Link href={url(moverMes(mes, 1), actual, estado)} className="btn g ico sm plain" aria-label="Mes siguiente" style={{ width: 28 }}>
                <Ic n="right" t="s" />
              </Link>
            )}
          </nav>
          <div className="seg" aria-label="Estado" style={{ marginLeft: 'auto' }}>
            {(['todos', 'pagados', 'fallidos'] as const).map((e) => (
              <Link key={e} href={url(mes, actual, e)} className={estado === e ? 'on plain' : 'plain'} aria-current={estado === e ? 'page' : undefined}>
                {e === 'todos' ? 'Todos' : e === 'pagados' ? 'Pagados' : 'Fallidos'}
              </Link>
            ))}
          </div>
        </div>

        <div className="mono" style={{ fontSize: 15 }}>
          Cobrado en {nombreMes}: <b style={{ fontWeight: 600 }}>{euros(datos.totalPagado)}</b>{' '}
          <span className="tn">
            · {datos.pagados} {datos.pagados === 1 ? 'cobro' : 'cobros'}
            {datos.fallidos > 0 && ` · ${datos.fallidos} ${datos.fallidos === 1 ? 'fallido' : 'fallidos'}`}
          </span>
        </div>

        <section className="card" style={{ overflow: 'clip' }}>
          {filas.length === 0 ? (
            <p className="tn" style={{ fontSize: 13, padding: '32px 16px', textAlign: 'center' }}>
              {datos.filas.length === 0
                ? `No hay cobros en ${mesLargo(mes)}.`
                : estado === 'fallidos'
                  ? `Ningún cobro fallido en ${mesLargo(mes)}.`
                  : `Ningún cobro pagado en ${mesLargo(mes)}.`}
            </p>
          ) : (
            <div className="tbw" style={{ ['--tb-min' as string]: '820px' }}>
              <table className="tb tbm" style={{ tableLayout: 'fixed' }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '13%' }}>Fecha</th>
                    <th scope="col" style={{ width: '27%' }}>Negocio</th>
                    <th scope="col" style={{ width: '18%' }}>Concepto</th>
                    <th scope="col" className="num" style={{ width: '10%' }}>Importe</th>
                    <th scope="col" style={{ width: '11%' }}>Estado</th>
                    <th scope="col" style={{ width: '9%' }}>Origen</th>
                    <th scope="col" style={{ width: '12%' }}>Factura</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f) => {
                    const sinAsignar = pendientes.get(f.clienteId)
                    const nombre = sinAsignar ? `Sin asignar · ${emailCorto(sinAsignar)}` : f.clienteNombre
                    const href = sinAsignar ? '/clientes/sin-asignar' : `/clientes/${f.clienteId}`
                    return (
                      <tr key={f.id}>
                        <td className="mono t2">{fechaCobro(f.fecha, f.origen === 'manual')}</td>
                        <td className="m-1">
                          <Link href={href} className="ell nom plain" title={nombre} style={sinAsignar ? { color: 'var(--f-no)' } : undefined}>
                            {nombre}
                          </Link>
                        </td>
                        <td className="ell t2" title={f.concepto}>{f.concepto}</td>
                        <td className="num">{euros(f.importe)}</td>
                        <td>
                          <span className={`est ${f.estado === 'pagado' ? 'si' : 'no'}`}>{f.estado === 'pagado' ? 'Pagado' : 'Fallido'}</span>
                        </td>
                        <td className="m-0"><span className="src">{f.origen === 'stripe' ? 'Stripe' : 'Manual'}</span></td>
                        <td>
                          {f.facturaCodigo ? (
                            <span className="mono">{f.facturaCodigo}</span>
                          ) : f.estado === 'fallido' ? (
                            <span className="tn" aria-label="Sin factura">—</span>
                          ) : sinAsignar ? (
                            <Link href="/clientes/sin-asignar" className="btn sm plain">
                              <Ic n="link" t="s" />
                              Vincular
                            </Link>
                          ) : (
                            <Link href={`/clientes/facturas?cobro=${f.id}`} className="chip ojo plain">
                              Pendiente
                            </Link>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
