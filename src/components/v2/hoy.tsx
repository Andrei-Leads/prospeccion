'use client'

/**
 * Pantalla «Hoy» (lienzo «2A Hoy lista», «Hoy móvil» y «Hoy vacío»).
 */

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Ic } from './ic'
import type { FilaHoy, Hoy } from '@/lib/hoy'
import { diaCorto, diasEntre } from '@/lib/sin-web'

const META_LLAMADAS = 20
const BARRAS = 12
const ALTOS = [14, 18, 22, 18, 14, 22, 18, 22, 14, 18, 22, 18]

const DIAS_LARGOS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

function cabeceraFecha(iso: string) {
  const d = new Date(iso)
  const dia = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'short', day: 'numeric', month: 'short' })
    .format(d)
    .replace(/\./g, '')
    .replace(',', '')
  const hora = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d)
  return `${dia} · ${hora}`
}

function hace(fecha: string, hoy: string) {
  const n = diasEntre(fecha, hoy)
  return n === 1 ? 'hace 1 día' : `hace ${n} días`
}

function Fila({ f, tono, hoy, ultima }: { f: FilaHoy; tono: 'no' | 'ojo' | 'si'; hoy: string; ultima: boolean }) {
  const router = useRouter()
  return (
    <div
      className="hr row"
      style={{ borderBottom: ultima ? 0 : undefined, cursor: 'pointer' }}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('a,button')) return
        router.push(f.href)
      }}
    >
      <span className={`dot ${tono}`} />
      {f.hora ? <span className="mono">{f.hora}</span> : <span className="mono tn">—</span>}
      <div style={{ minWidth: 0 }}>
        <Link href={f.href} className="ell plain" title={f.nombre} style={{ display: 'block', color: 'var(--f-tinta)', fontWeight: 600 }}>
          {f.nombre}
        </Link>
        <div className="mono tn ell" style={{ fontSize: 12 }}>{f.sub}</div>
      </div>
      {f.conWeb ? (
        <span className="chip en hide-s">
          <Ic n="globe" t="s" />
          Con web
        </span>
      ) : (
        <span className="chip hide-s">Sin web</span>
      )}
      <span className="hide-s">
        <span className={f.aviso ? 'chip na' : 'chip solid'}>{f.etapa}</span>
      </span>
      <div className="hide-s">
        {tono === 'no' ? (
          <>
            <div>{f.accion}</div>
            <div className="mono cn" style={{ fontSize: 12 }}>{hace(f.fecha, hoy)}</div>
          </>
        ) : tono === 'si' ? (
          <>
            <div>{f.accion}</div>
            <div className="mono tn" style={{ fontSize: 12 }}>{diaCorto(f.fecha)}</div>
          </>
        ) : (
          f.accion
        )}
      </div>
      <Link href={f.href} className="btn sm hov" style={{ justifySelf: 'end' }}>
        <Ic n="phone" t="s" />
        Llamar
      </Link>
    </div>
  )
}

function FilaMovil({ f, tono, hoy }: { f: FilaHoy; tono: 'no' | 'ojo' | 'si'; hoy: string }) {
  if (tono === 'no')
    return (
      <Link href={f.href} className="mr">
        <span className="dot no" style={{ marginTop: 6 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <b className="ell" style={{ fontWeight: 600 }}>{f.nombre}</b>
            <span className="mono cn" style={{ fontSize: 12, flex: 'none' }}>{hace(f.fecha, hoy)}</span>
          </div>
          <div className="mono tn" style={{ fontSize: 12 }}>{f.sub}</div>
          <div style={{ display: 'flex', gap: 6, marginTop: 6, alignItems: 'center' }}>
            {f.conWeb ? <span className="chip en">Con web</span> : <span className="chip">Sin web</span>}
            <span className={f.aviso ? 'chip na' : 'chip solid'}>{f.etapa}</span>
            {f.accion !== f.etapa && <span className="t2 ell" style={{ fontSize: 12 }}>{f.accion}</span>}
          </div>
        </div>
      </Link>
    )
  return (
    <Link href={f.href} className="mr">
      {f.hora ? (
        <span className="mono" style={{ width: 40, flex: 'none', fontSize: 13, marginTop: 1 }}>{f.hora}</span>
      ) : (
        <span className="mono tn" style={{ width: 40, flex: 'none', fontSize: 13, marginTop: 1 }}>{tono === 'si' ? diaCorto(f.fecha).split(' ')[0] : '—'}</span>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <b className="ell" style={{ display: 'block', fontWeight: 600 }}>{f.nombre}</b>
        <div className="t2" style={{ fontSize: 13 }}>{f.accion}</div>
      </div>
      <span className={f.aviso ? 'chip na' : 'chip solid'} style={{ flex: 'none' }}>{f.etapa}</span>
    </Link>
  )
}

function Seccion({ id, titulo, tono, filas, hoy }: { id: string; titulo: string; tono: 'no' | 'ojo' | 'si'; filas: FilaHoy[]; hoy: string }) {
  return (
    <section className="card max-md:hidden" aria-labelledby={id} style={{ overflow: 'clip' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderBottom: '1px solid var(--f-linea)', background: 'var(--f-barra)' }}>
        <span className={`dot ${tono}`} />
        <h2 id={id} style={{ fontSize: 14, fontWeight: 600 }}>{titulo}</h2>
        <span className="mono tn" style={{ fontSize: 12 }}>{filas.length}</span>
      </div>
      {filas.map((f, i) => (
        <Fila key={f.clave} f={f} tono={tono} hoy={hoy} ultima={i === filas.length - 1} />
      ))}
    </section>
  )
}

function Medidor({ n }: { n: number }) {
  const llenas = Math.round((Math.min(n, META_LLAMADAS) / META_LLAMADAS) * BARRAS)
  return (
    <div aria-label={`${n} toques hoy`} style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 22, marginLeft: 'auto' }}>
      {Array.from({ length: BARRAS }, (_, i) => (
        <span
          key={i}
          style={{ width: 4, height: i < llenas ? ALTOS[i] : 10, borderRadius: 1, background: i < llenas ? 'var(--f-si)' : 'var(--f-linea-2)' }}
        />
      ))}
    </div>
  )
}

export function PantallaHoy({ datos, ahora }: { datos: Hoy; ahora: string }) {
  const [abiertos, setAbiertos] = useState(false)
  const { hoy, vencido, deHoy, proximos } = datos
  const vacio = vencido.length === 0 && deHoy.length === 0
  const fecha = cabeceraFecha(ahora)

  const proximosBoton = (
    <button
      type="button"
      aria-expanded={abiertos}
      aria-controls="lista-proximos"
      onClick={() => setAbiertos((v) => !v)}
      style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '12px 14px', background: 'var(--f-barra)', border: 0, borderRadius: abiertos ? '8px 8px 0 0' : 8, color: 'inherit', cursor: 'pointer', font: 'inherit', borderBottom: abiertos ? '1px solid var(--f-linea)' : 0 }}
    >
      <span className="dot si" />
      <h2 id="s-prox" style={{ fontSize: 14, fontWeight: 600 }}>Próximos 7 días</h2>
      <span className="mono tn" style={{ fontSize: 12 }}>{proximos.length}</span>
      <span className="tn" style={{ marginLeft: 'auto', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
        {abiertos ? 'Ocultar' : 'Mostrar'}
        <Ic n="down" t="s" style={{ transform: abiertos ? 'rotate(180deg)' : undefined, transition: 'transform .15s' }} />
      </span>
    </button>
  )

  const primero = proximos[0]
  const nombreDia = primero ? DIAS_LARGOS[new Date(primero.fecha + 'T12:00:00Z').getUTCDay()] : null

  return (
    <>
      <style>{`
        .hr{display:grid;grid-template-columns:10px 48px minmax(0,1fr) 76px 168px 210px 88px;align-items:center;gap:14px;padding:11px 14px;border-bottom:1px solid var(--f-linea)}
        @media (max-width:900px){.hr{grid-template-columns:10px 44px minmax(0,1fr) 88px}.hr .hide-s{display:none}}
        .mr{display:flex;gap:10px;align-items:flex-start;padding:12px 16px;border-bottom:1px solid var(--f-linea);color:var(--f-tinta)!important;text-decoration:none!important;min-height:56px}
      `}</style>

      {/* ───────────── Móvil ───────────── */}
      <div className="md:hidden">
        <header style={{ padding: '16px 16px 12px', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', background: 'var(--f-barra)', borderBottom: '1px solid var(--f-linea)' }}>
          <div>
            <div className="mono tn" style={{ fontSize: 12 }}>{fecha}</div>
            <h1 style={{ fontSize: 24, fontWeight: 600, marginTop: 2 }}>Hoy</h1>
          </div>
          <div className="mono" style={{ textAlign: 'right', fontSize: 12 }}>
            <div>
              <span style={{ fontSize: 18 }}>{datos.llamadasHoy}</span>
              <span className="tn"> / {META_LLAMADAS} llamadas</span>
            </div>
            <div className="tn">
              {datos.videollamadasHoy} {datos.videollamadasHoy === 1 ? 'videollamada' : 'videollamadas'} · {datos.ofertasEsperando}{' '}
              {datos.ofertasEsperando === 1 ? 'oferta' : 'ofertas'}
            </div>
          </div>
        </header>
        {vencido.length > 0 && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 16px 6px' }}>
              <span className="dot no" />
              <h2 style={{ fontSize: 13, fontWeight: 600 }}>Vencido</h2>
              <span className="mono tn" style={{ fontSize: 12 }}>{vencido.length}</span>
            </div>
            {vencido.map((f) => <FilaMovil key={f.clave} f={f} tono="no" hoy={hoy} />)}
          </>
        )}
        {deHoy.length > 0 && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '16px 16px 6px' }}>
              <span className="dot ojo" />
              <h2 style={{ fontSize: 13, fontWeight: 600 }}>Hoy</h2>
              <span className="mono tn" style={{ fontSize: 12 }}>{deHoy.length}</span>
            </div>
            {deHoy.map((f) => <FilaMovil key={f.clave} f={f} tono="ojo" hoy={hoy} />)}
          </>
        )}
        {vacio && (
          <div style={{ padding: '40px 16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, textAlign: 'center' }}>
            <h2 style={{ fontSize: 18, fontWeight: 600 }}>Nada pendiente hoy.</h2>
            <Link href="/llamar" className="btn p lg"><Ic n="phone" />Ir a la cola de llamadas</Link>
          </div>
        )}
        <button
          type="button"
          onClick={() => setAbiertos((v) => !v)}
          aria-expanded={abiertos}
          style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: 16, minHeight: 48, background: 'none', border: 0, color: 'inherit', font: 'inherit', cursor: 'pointer' }}
        >
          <span className="dot si" />
          <span style={{ fontSize: 13, fontWeight: 600 }}>Próximos 7 días</span>
          <span className="mono tn" style={{ fontSize: 12 }}>{proximos.length}</span>
          <Ic n="down" t="s" className="tn" style={{ marginLeft: 'auto', transform: abiertos ? 'rotate(180deg)' : undefined }} />
        </button>
        {abiertos && proximos.map((f) => <FilaMovil key={f.clave} f={f} tono="si" hoy={hoy} />)}
      </div>

      {/* ───────────── Ordenador ───────────── */}
      <main className="max-md:hidden" style={{ padding: 24 }}>
        <div style={{ maxWidth: 1280, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 24 }}>
          <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20 }}>
            <div>
              <div className="mono tn" style={{ fontSize: 13 }}>{fecha}</div>
              <h1 style={{ fontSize: 28, fontWeight: 600, letterSpacing: '-0.02em', marginTop: 4 }}>Hoy</h1>
            </div>
            {vacio ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <div className="card" style={{ padding: '10px 14px', display: 'flex', alignItems: 'baseline', gap: 8 }}>
                  <span className="lbl">Llamadas hoy</span>
                  <span className="mono" style={{ fontSize: 18 }}>{datos.llamadasHoy} <span className="tn">/ {META_LLAMADAS}</span></span>
                </div>
                <div className="card" style={{ padding: '10px 14px', display: 'flex', alignItems: 'baseline', gap: 8 }}>
                  <span className="lbl">Videollamadas hoy</span>
                  <span className="mono" style={{ fontSize: 18 }}>{datos.videollamadasHoy}</span>
                </div>
                <div className="card" style={{ padding: '10px 14px', display: 'flex', alignItems: 'baseline', gap: 8 }}>
                  <span className="lbl">Ofertas esperando respuesta</span>
                  <span className="mono" style={{ fontSize: 18 }}>{datos.ofertasEsperando}</span>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <div className="card" style={{ padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 16, minWidth: 220 }}>
                  <div>
                    <div className="lbl">Llamadas hoy</div>
                    <div className="mono" style={{ fontSize: 22, fontWeight: 500, marginTop: 4 }}>
                      {datos.llamadasHoy} <span className="tn" style={{ fontSize: 15 }}>/ {META_LLAMADAS}</span>
                    </div>
                  </div>
                  <Medidor n={datos.llamadasHoy} />
                </div>
                <div className="card" style={{ padding: '12px 14px', minWidth: 150 }}>
                  <div className="lbl">Videollamadas hoy</div>
                  <div className="mono" style={{ fontSize: 22, fontWeight: 500, marginTop: 4 }}>{datos.videollamadasHoy}</div>
                </div>
                <div className="card" style={{ padding: '12px 14px', minWidth: 190 }}>
                  <div className="lbl">Ofertas esperando respuesta</div>
                  <div className="mono" style={{ fontSize: 22, fontWeight: 500, marginTop: 4 }}>{datos.ofertasEsperando}</div>
                </div>
              </div>
            )}
          </header>

          {vacio ? (
            <section className="card" style={{ padding: '72px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, textAlign: 'center' }}>
              <span
                className="cs"
                style={{ width: 40, height: 40, borderRadius: 8, border: '1px solid var(--f-si-linea)', background: 'var(--f-si-fondo)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <Ic n="check" t="l" />
              </span>
              <h2 style={{ fontSize: 18, fontWeight: 600 }}>Nada pendiente hoy.</h2>
              <p className="t3" style={{ fontSize: 14, maxWidth: 420 }}>
                {primero
                  ? `Ni vencidos ni citas. Los próximos 7 días tienen ${proximos.length} ${proximos.length === 1 ? 'paso' : 'pasos'}, el primero el ${nombreDia}.`
                  : 'Ni vencidos ni citas. Los próximos 7 días están libres.'}
              </p>
              <Link href="/llamar" className="btn p lg" style={{ marginTop: 6 }}>
                <Ic n="phone" />
                Ir a la cola de llamadas
              </Link>
            </section>
          ) : (
            <>
              {vencido.length > 0 && <Seccion id="s-venc" titulo="Vencido" tono="no" filas={vencido} hoy={hoy} />}
              {deHoy.length > 0 && <Seccion id="s-hoy" titulo="Hoy" tono="ojo" filas={deHoy} hoy={hoy} />}
            </>
          )}

          <section className="card" aria-labelledby="s-prox" style={{ overflow: 'clip' }}>
            {proximosBoton}
            {abiertos && (
              <div id="lista-proximos">
                {proximos.length === 0 ? (
                  <p className="tn" style={{ padding: '14px', fontSize: 13 }}>Nada en los próximos 7 días.</p>
                ) : (
                  proximos.map((f, i) => <Fila key={f.clave} f={f} tono="si" hoy={hoy} ultima={i === proximos.length - 1} />)
                )}
              </div>
            )}
          </section>
          <p className="tn" style={{ fontSize: 12 }}>
            Pulsa una fila para abrir la ficha o el ticket · <span className="kbd">/</span> busca un teléfono
          </p>
        </div>
      </main>
    </>
  )
}
