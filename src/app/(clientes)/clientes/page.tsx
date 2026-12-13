/**
 * Clientes · Resumen (lienzo «Resumen» y «Movil», 13/12/2026): cifras del mes,
 * «Para hacer», MRR de 12 meses, últimos movimientos y salud de Stripe. Sin
 * ningún cliente, los primeros pasos.
 */

import type { Metadata } from 'next'
import Link from 'next/link'
import { paraHacer, resumen } from '@/lib/clientes/consultas'
import { fechaLarga, mesMadrid } from '@/lib/clientes/dinero'
import { Ic } from '@/components/v2/ic'
import { cifras, filaTarea, grafico, movimiento, saludStripe, type Cifra } from '@/components/clientes/resumen/formato'
import { ParaHacer } from '@/components/clientes/resumen/para-hacer'
import { GraficoMrr } from '@/components/clientes/resumen/grafico-mrr'
import { Porque } from '@/components/clientes/resumen/porque'

export const metadata: Metadata = { title: 'Resumen · Clientes' }
export const dynamic = 'force-dynamic'

export default async function PaginaResumen() {
  const [r, tareas] = await Promise.all([resumen(), paraHacer()])
  const ahora = new Date().getTime()
  const hoy = fechaLarga(new Date(ahora))
  const mes = mesMadrid(new Date(ahora))
  const vacio = r.activos === 0 && r.pagoUnico === 0 && r.movimientos.length === 0 && tareas.length === 0
  const g = grafico(r.mrrMensual)
  const salud = saludStripe(r.stripe, ahora)

  return (
    <main className="px-4 pt-1.5 pb-[18px] md:px-7 md:pt-[22px] md:pb-12">
      <div style={{ maxWidth: 1160, margin: '0 auto', display: 'flex', flexDirection: 'column' }} className="gap-3.5 md:gap-[18px]">
        <div className="flex items-baseline justify-between md:flex-wrap md:justify-start" style={{ gap: '6px 14px' }}>
          <h1 className="text-[24px] md:text-[22px]" style={{ fontWeight: 600 }}>Resumen</h1>
          <span className="mono tn text-[12px] md:text-[13px]">
            <span className="md:hidden">{hoy.replace(/ \d{4}$/, '')}</span>
            <span className="max-md:hidden">{hoy}</span>
          </span>
          {!vacio && (
            <Link href="/clientes/lista?anadir=1" className="btn plain max-md:hidden!" style={{ marginLeft: 'auto' }}>
              <Ic n="plus" t="s" />
              Añadir cliente
            </Link>
          )}
        </div>

        {/* Cifras: 4 en fila (ordenador) o 2×2 con rótulos cortos (móvil). */}
        <section className="card max-md:hidden!" aria-label="Cifras del mes" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', overflow: 'clip' }}>
          {cifras(r, mes, false).map((c) => (
            <Tile key={c.l} c={c} style={{ borderLeft: '1px solid var(--f-linea)', marginLeft: -1 }} />
          ))}
        </section>
        <section className="card md:hidden!" aria-label="Cifras del mes" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
          {cifras(r, mes, true).map((c, i) => (
            <Tile
              key={c.l}
              c={c}
              grande={false}
              style={{ borderBottom: i < 2 ? '1px solid var(--f-linea)' : undefined, borderRight: i % 2 === 0 ? '1px solid var(--f-linea)' : undefined }}
            />
          ))}
        </section>

        {!vacio && <ParaHacer filas={tareas.map(filaTarea)} />}

        {vacio && (
          <section className="card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <h2 style={{ fontSize: 15, fontWeight: 600 }}>Todavía no hay clientes</h2>
              <p className="t3" style={{ fontSize: 13, marginTop: 2 }}>Los pagos llegan solos desde Stripe. Para empezar:</p>
            </div>
            <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Paso n={1} texto="Copia tu enlace de pago desde la ficha de un lead en el CRM">
                <Link href="/" className="btn sm plain">Ir al CRM</Link>
              </Paso>
              <Paso n={2} texto="Cuando pague, aparecerá aquí solo." />
              <Paso n={3} texto="¿Ya tienes clientes que pagan por transferencia? Añádelos a mano">
                <Link href="/clientes/lista?anadir=1" className="btn sm plain">
                  <Ic n="plus" t="s" />
                  Añadir cliente
                </Link>
              </Paso>
            </ol>
          </section>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: 18, alignItems: 'start' }}>
          <section className="card" aria-labelledby="ir" style={{ padding: '14px 16px 12px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 8px' }}>
              <h2 id="ir" style={{ fontSize: 14, fontWeight: 600 }}>Ingresos recurrentes</h2>
              <span className="tn" style={{ fontSize: 12 }}>MRR a fin de mes · últimos 12 meses</span>
            </div>
            <GraficoMrr barras={g.barras} eje={g.eje} aria={g.aria} />
            <p className="tn" style={{ fontSize: 12 }}>{g.nota}</p>
          </section>

          <section className="card" aria-labelledby="um" style={{ overflow: 'clip' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '12px 16px', borderBottom: '1px solid var(--f-linea)' }}>
              <h2 id="um" style={{ fontSize: 14, fontWeight: 600 }}>Últimos movimientos</h2>
              {r.movimientos.length > 0 && (
                <Link href="/clientes/cobros" style={{ marginLeft: 'auto', fontSize: 13 }}>Ver todo</Link>
              )}
            </div>
            {r.movimientos.length > 0 ? (
              <ol style={{ listStyle: 'none', margin: 0, padding: '4px 0' }}>
                {r.movimientos.map((m) => {
                  const e = movimiento(m)
                  return (
                    <li key={m.id} style={{ display: 'grid', gridTemplateColumns: '92px minmax(0, 1fr) auto', gap: 10, alignItems: 'baseline', padding: '7px 16px', fontSize: 13 }}>
                      <span className="mono tn" style={{ fontSize: 12 }}>{e.d}</span>
                      <span className="ell" style={{ color: e.color }} title={m.texto}>{e.t}</span>
                      <span className="src">{e.fuente}</span>
                    </li>
                  )
                })}
              </ol>
            ) : (
              <p className="tn" style={{ fontSize: 13, padding: '28px 16px', textAlign: 'center' }}>
                Aquí aparecerán los pagos, altas y bajas que lleguen de Stripe.
              </p>
            )}
          </section>
        </div>

        <div className="mono" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, fontSize: 12 }}>
          <span className={`dot ${salud.dot}`} aria-hidden />
          <span style={{ color: salud.color }}>{salud.texto}</span>
          {salud.porque && <Porque texto={salud.porque} />}
          {salud.detalles && <Link href="/clientes/ajustes">Ver detalles</Link>}
        </div>
      </div>
    </main>
  )
}

function Tile({ c, style, grande = true }: { c: Cifra; style?: React.CSSProperties; grande?: boolean }) {
  return (
    <div className="st" style={style}>
      <span className="lbl">{c.l}</span>
      <span className="v" style={grande ? undefined : { fontSize: 22 }}>{c.v}</span>
      <span className="s" style={c.color ? { color: c.color } : undefined}>{c.s}</span>
    </div>
  )
}

function Paso({ n, texto, children }: { n: number; texto: string; children?: React.ReactNode }) {
  return (
    <li style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 12px' }}>
      <span className="mono tn" style={{ width: 18 }}>{n}</span>
      <span style={{ flex: '1 1 280px' }}>{texto}</span>
      {children}
    </li>
  )
}
