/**
 * Pantalla «Números» (lienzo «Numeros»). Solo pinta: los datos vienen de
 * `cargarNumeros` en el servidor. Navegación por enlaces (`?mes=`, `?p=`).
 */

import Link from 'next/link'
import type { Numeros } from '@/lib/numeros'
import { Ic } from './ic'

type Props = {
  datos: Numeros
  con: boolean
  mes: string
  titulo: string
  anterior: string
  nombreAnterior: string
  siguiente: string | null
}

const url = (mes: string, con: boolean) => `/numeros?mes=${mes}${con ? '&p=con' : ''}`

export function PantallaNumeros({ datos, con, mes, titulo, anterior, nombreAnterior, siguiente }: Props) {
  const primero = datos.pasos[0]?.n ?? 0
  const pasos = datos.pasos.map((s, i, arr) => {
    const ultimo = i === arr.length - 1
    const diff = s.n - s.antes
    const previo = i > 0 ? arr[i - 1].n : 0
    return {
      ...s,
      w: `${primero > 0 ? Math.max(1.5, (s.n / primero) * 100) : 1.5}%`,
      bg: ultimo ? 'var(--f-si)' : 'var(--f-tinta-3)',
      fg: ultimo ? 'var(--f-si)' : 'var(--f-tinta)',
      pct: i === 0 || previo === 0 ? '' : `${Math.round((s.n / previo) * 100)} %`,
      d: diff === 0 ? `= ${s.antes}` : `${diff > 0 ? '▲ ' : '▼ '}${Math.abs(diff)}`,
    }
  })
  const motivos = [...datos.motivos].sort((a, b) => b.n - a.n)
  const maxMotivo = Math.max(1, ...motivos.map((m) => m.n))
  const maxCanal = Math.max(1, ...datos.canales.map((c) => c.n))

  return (
    <main style={{ flex: '999 1 560px', minWidth: 0, padding: 24 }}>
      <style>{`
        .fr{display:grid;grid-template-columns:200px minmax(0,1fr) 64px 72px;align-items:center;gap:14px;padding:9px 0}
        .br{display:grid;grid-template-columns:200px minmax(0,1fr) 40px;align-items:center;gap:12px;padding:5px 0;font-size:13px}
        @media (max-width:640px){.fr{grid-template-columns:120px minmax(0,1fr) 52px 44px;gap:8px}.br{grid-template-columns:140px minmax(0,1fr) 32px}}
      `}</style>
      <div style={{ maxWidth: 1100, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px 16px' }}>
          <h1 style={{ fontSize: 24, fontWeight: 600 }}>Números</h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <Link href={url(anterior, con)} className="btn g ico sm" aria-label="Mes anterior" style={{ width: 28 }}>
              <Ic n="left" t="s" />
            </Link>
            <span className="mono" style={{ fontSize: 14, minWidth: 130, textAlign: 'center' }}>
              {titulo}
            </span>
            {siguiente ? (
              <Link href={url(siguiente, con)} className="btn g ico sm" aria-label="Mes siguiente" style={{ width: 28 }}>
                <Ic n="right" t="s" />
              </Link>
            ) : (
              <button className="btn g ico sm" aria-label="Mes siguiente" disabled style={{ width: 28 }}>
                <Ic n="right" t="s" />
              </button>
            )}
          </div>
          <div className="seg" role="group" aria-label="Pipeline">
            <Link href={url(mes, false)} className={con ? 'plain' : 'plain on'} aria-current={con ? undefined : 'page'}>
              Sin web
            </Link>
            <Link href={url(mes, true)} className={con ? 'plain on' : 'plain'} aria-current={con ? 'page' : undefined}>
              Con web
            </Link>
          </div>
          <span className="tn" style={{ fontSize: 12, marginLeft: 'auto' }}>
            Cuenta lo que pasó en el mes elegido.
          </span>
        </div>

        {datos.vacio ? (
          <section className="card" style={{ padding: '32px 20px', textAlign: 'center' }}>
            <p className="t3" style={{ fontSize: 14 }}>Sin datos en este mes.</p>
          </section>
        ) : (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
              <section className="card" aria-label="Embudo del mes" style={{ flex: '999 1 560px', minWidth: 0, padding: '18px 20px' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
                  <h2 style={{ fontSize: 14, fontWeight: 600 }}>Embudo</h2>
                  <span className="tn" style={{ fontSize: 12 }}>
                    % = pasa del paso anterior · ▲▼ = frente a {nombreAnterior}
                  </span>
                </div>
                {pasos.map((s) => (
                  <div className="fr" key={s.etiqueta}>
                    <div style={{ fontSize: 14 }}>
                      {s.etiqueta}
                      {s.pista && (
                        <div className="tn" style={{ fontSize: 11 }}>
                          {s.pista}
                        </div>
                      )}
                    </div>
                    <div style={{ height: 22, background: 'var(--f-alto)', borderRadius: 4, overflow: 'hidden' }}>
                      <div style={{ height: 22, width: s.w, background: s.bg, borderRadius: 4 }} />
                    </div>
                    <div className="mono" style={{ fontSize: 18, fontWeight: 500, textAlign: 'right', color: s.fg }}>
                      {s.n}
                      <span style={{ display: 'block', fontSize: 11, fontWeight: 400, color: 'var(--f-tenue)' }}>{s.d}</span>
                    </div>
                    <div className="mono tn" style={{ fontSize: 12, textAlign: 'right' }}>
                      {s.pct}
                    </div>
                  </div>
                ))}
              </section>
              <aside style={{ flex: '1 1 220px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {datos.lado.map((c) => (
                  <div className="card" key={c.k} style={{ padding: '12px 14px' }}>
                    <div className="lbl">{c.k}</div>
                    <div className="mono" style={{ fontSize: 22, marginTop: 4 }}>
                      {c.v}
                    </div>
                  </div>
                ))}
              </aside>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
              <section className="card" style={{ flex: '1 1 420px', padding: '18px 20px' }}>
                <h2 style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>Por qué dicen que no</h2>
                {motivos.length === 0 && <p className="tn" style={{ fontSize: 13 }}>Sin datos en este mes.</p>}
                {motivos.map((r) => (
                  <div className="br" key={r.k}>
                    <span style={{ color: r.peligro ? 'var(--f-no)' : 'var(--f-tinta-2)' }}>{r.k}</span>
                    <div style={{ height: 8, background: 'var(--f-alto)', borderRadius: 2 }}>
                      <div style={{ height: 8, width: `${(r.n / maxMotivo) * 100}%`, background: 'var(--f-tinta-3)', borderRadius: 2 }} />
                    </div>
                    <span className="mono" style={{ textAlign: 'right' }}>
                      {r.n}
                    </span>
                  </div>
                ))}
              </section>
              <section className="card" style={{ flex: '1 1 320px', padding: '18px 20px' }}>
                <h2 style={{ fontSize: 14, fontWeight: 600 }}>Cómo volví a contactar</h2>
                <p className="tn" style={{ fontSize: 12, margin: '2px 0 8px' }}>
                  Contactos después de «Interesado», por canal
                </p>
                {datos.canales.map((r) => (
                  <div className="br" key={r.k} style={{ gridTemplateColumns: '120px minmax(0, 1fr) 40px' }}>
                    <span>{r.k}</span>
                    <div style={{ height: 8, background: 'var(--f-alto)', borderRadius: 2 }}>
                      <div style={{ height: 8, width: `${(r.n / maxCanal) * 100}%`, background: 'var(--f-tinta-3)', borderRadius: 2 }} />
                    </div>
                    <span className="mono" style={{ textAlign: 'right' }}>
                      {r.n}
                    </span>
                  </div>
                ))}
              </section>
            </div>
          </>
        )}
      </div>
    </main>
  )
}
