/**
 * Tickets cerrados (rediseño v2, lienzo «Cerrados»): Sin web y Con web en una
 * tabla, el más reciente primero. Filtros por enlace (sin JS):
 * `?pipeline=sin_web|con_web` y `?tipo=cliente|perdido|en_pausa|descartado|no_interesado`.
 */

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { CIERRES, listarCerradosTodos, type Cierre } from '@/lib/cerrados'
import { hayUsuario } from '@/lib/supabase/servidor'

export const dynamic = 'force-dynamic'

export const metadata = { title: 'Tickets cerrados · Prospección' }

const FECHA = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' })
const fecha = (iso: string) => FECHA.format(new Date(iso)).replace('.', '')
const fechaDia = (d: string) => FECHA.format(new Date(`${d}T12:00:00Z`)).replace('.', '')

const PIPELINES = [
  [null, 'Todos'],
  ['sin_web', 'Sin web'],
  ['con_web', 'Con web'],
] as const

export default async function PaginaCerrados({
  searchParams,
}: {
  searchParams: Promise<{ tipo?: string; pipeline?: string }>
}) {
  if (!(await hayUsuario())) redirect('/login')
  const { tipo, pipeline } = await searchParams
  const pipe = pipeline === 'sin_web' || pipeline === 'con_web' ? pipeline : null
  const filtro = CIERRES.some(([k]) => k === tipo) ? (tipo as Cierre) : null
  const todos = (await listarCerradosTodos()).filter((t) => !pipe || t.pipeline === pipe)
  const filas = filtro ? todos.filter((t) => t.etapa === filtro) : todos

  const url = (p: string | null, t: string | null) => {
    const q = new URLSearchParams()
    if (p) q.set('pipeline', p)
    if (t) q.set('tipo', t)
    const s = q.toString()
    return s ? `/tickets/cerrados?${s}` : '/tickets/cerrados'
  }
  const opciones: { valor: Cierre | null; texto: string; n: number }[] = [
    { valor: null, texto: 'Todos', n: todos.length },
    ...CIERRES.map(([k, texto]) => ({ valor: k, texto, n: todos.filter((t) => t.etapa === k).length })).filter((o) => o.n > 0 || o.valor === filtro),
  ]

  return (
    <main style={{ flex: '999 1 560px', minWidth: 0, padding: 24 }}>
      <div style={{ maxWidth: 1280, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px 16px' }}>
          <h1 style={{ fontSize: 24, fontWeight: 600 }}>Tickets cerrados</h1>
          <div className="seg" role="group" aria-label="Pipeline" style={{ marginLeft: 'auto' }}>
            {PIPELINES.map(([p, texto]) => (
              <Link key={texto} href={url(p, filtro)} scroll={false} className={p === pipe ? 'plain on' : 'plain'} aria-current={p === pipe ? 'page' : undefined}>
                {texto}
              </Link>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} role="group" aria-label="Cómo se cerró">
          {opciones.map((o) => (
            <Link
              key={o.texto}
              href={url(pipe, o.valor)}
              scroll={false}
              className={o.valor === filtro ? 'pill on plain' : 'pill plain'}
              aria-current={o.valor === filtro ? 'page' : undefined}
            >
              {o.texto} <span className="mono tn">{o.n}</span>
            </Link>
          ))}
        </div>

        {filas.length === 0 ? (
          <div className="card" style={{ padding: '32px 20px', textAlign: 'center' }}>
            <p className="t3" style={{ fontSize: 14 }}>Ningún ticket cerrado todavía.</p>
          </div>
        ) : (
          <div className="card" style={{ overflowX: 'auto' }}>
            <table className="tb" style={{ minWidth: 960 }}>
              <thead>
                <tr>
                  <th scope="col" style={{ width: '22%' }}>Negocio</th>
                  <th scope="col" style={{ width: '22%' }}>Ciudad · oficio · dominio</th>
                  <th scope="col" style={{ width: '9%' }}>Pipeline</th>
                  <th scope="col" style={{ width: '12%' }}>Cierre</th>
                  <th scope="col" style={{ width: '23%' }}>Motivo</th>
                  <th scope="col" style={{ width: '12%' }}>Fecha</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((t, i) => {
                  const cierre = CIERRES.find(([k]) => k === t.etapa)
                  return (
                    <tr key={t.id}>
                      <th
                        scope="row"
                        style={{ font: '600 13px var(--font-geist), sans-serif', textTransform: 'none', letterSpacing: 0, color: 'var(--f-tinta)', background: 'transparent', borderBottom: i === filas.length - 1 ? 0 : '1px solid var(--f-linea)' }}
                      >
                        <Link href={`/tickets/${t.id}`} style={{ color: 'var(--f-tinta)' }}>
                          {t.nombre}
                        </Link>
                      </th>
                      <td className="mono tn" style={{ fontSize: 12 }}>
                        {t.lugar || '—'}
                        {t.web && (
                          <>
                            {' · '}
                            <span className="ce">{t.web}</span>
                          </>
                        )}
                      </td>
                      <td>
                        <span className={t.pipeline === 'sin_web' ? 'chip' : 'chip en'}>{t.pipeline === 'sin_web' ? 'Sin web' : 'Con web'}</span>
                      </td>
                      <td>
                        <span className={cierre?.[2] ?? 'chip'}>{cierre?.[1] ?? t.etapa}</span>
                      </td>
                      <td className={t.peligro ? 'cn' : 't2'}>{t.motivo}</td>
                      <td className="mono">
                        {t.cerradoAt ? fecha(t.cerradoAt) : '—'}
                        {t.etapa === 'en_pausa' && t.pausaHasta && (
                          <div className="co" style={{ fontSize: 11 }}>
                            vuelve el {fechaDia(t.pausaHasta)}
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  )
}
