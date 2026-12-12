'use client'

/**
 * Tablero «Tickets · Sin web» (lienzo «TicketsSinWeb», 12/12/2026).
 *
 * - Arrastrar una tarjeta a otra columna la mueve (`mover_ticket_sin_web`).
 * - Mientras se arrastra, abajo salen «Cliente», «Perdido» y «En pausa»:
 *   soltar ahí abre su diálogo (piden confirmación).
 * - Pulsar la tarjeta abre el panel lateral; el nombre lleva al ticket.
 * - «Mover a…» (⋯) hace lo mismo sin arrastrar (teclado y móvil).
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Ic } from './ic'
import { BriefLead } from './brief'
import { Timeline } from './timeline'
import { DialogoCierre, type TipoCierre } from './dialogos-cierre'
import { ETAPAS_SW, INFO_SW, type EtapaSw } from '@/lib/sin-web'
import type { FilaSw } from '@/lib/sin-web-db'
import type { Brief, Evento, Quedaste, TicketLead } from '@/lib/ficha-v2'

type Filtro = 'vencidos' | 'sin_paso' | 'estancados'
type Panel = { brief: Brief | null; ticket: TicketLead | null; eventos: Evento[]; quedaste: Quedaste | null } | null

const CIERRES: [TipoCierre, string, string, string][] = [
  ['cliente', 'Cliente', 'cs', 'var(--f-si-linea)'],
  ['perdido', 'Perdido', 'cn', 'var(--f-no-linea)'],
  ['en_pausa', 'En pausa', 't2', 'var(--f-linea-2)'],
]

const estilos = `
.col{flex:none;width:264px;display:flex;flex-direction:column;gap:8px;padding:8px;border-radius:8px;background:var(--f-barra);border:1px solid transparent}
.col.tg{border:1px dashed var(--f-linea-2)}.col.hv{border:1px dashed var(--f-tinta-3);background:var(--f-alto)}
.tc{position:relative;display:flex;flex-direction:column;gap:6px;padding:10px 10px 8px 12px;border-radius:8px;background:var(--f-tarjeta);border:1px solid var(--f-linea);cursor:grab;transition:border-color .15s}
.tc:hover{border-color:var(--f-linea-2)}.tc.stuck{box-shadow:inset 3px 0 0 var(--f-no)}.tc.sel{border-color:var(--f-tinta-3)}
.tc.ph{border:1px dashed var(--f-linea-2);background:transparent}.tc.ph>*{visibility:hidden}
.dz{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;height:56px;border-radius:8px;border:1px dashed var(--f-linea-2);font-weight:500}
.dz.hv{background:var(--f-alto)}
`

export function TableroSinWeb({ tickets }: { tickets: FilaSw[] }) {
  const router = useRouter()
  const [busca, setBusca] = useState('')
  const [filtros, setFiltros] = useState<Set<Filtro>>(new Set())
  const [arrastrado, setArrastrado] = useState<FilaSw | null>(null)
  const [encima, setEncima] = useState<string | null>(null)
  const [cierre, setCierre] = useState<{ tipo: TipoCierre; t: FilaSw } | null>(null)
  const [menu, setMenu] = useState<number | null>(null)
  const [elegido, setElegido] = useState<FilaSw | null>(null)
  const [panel, setPanel] = useState<Panel>(null)
  const [nota, setNota] = useState('')

  const visibles = useMemo(() => {
    const q = busca.trim().toLowerCase()
    return tickets.filter((t) => {
      if (q && !`${t.nombre} ${t.ciudad ?? ''}`.toLowerCase().includes(q)) return false
      if (filtros.has('vencidos') && t.tarjeta.punto !== 'no') return false
      if (filtros.has('sin_paso') && !t.tarjeta.sinPaso) return false
      if (filtros.has('estancados') && !t.tarjeta.estancado) return false
      return true
    })
  }, [tickets, busca, filtros])

  const cerrarPanel = useCallback(() => {
    setElegido(null)
    setPanel(null)
  }, [])

  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (arrastrado) setArrastrado(null)
      else if (menu !== null) setMenu(null)
      else if (elegido) cerrarPanel()
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [arrastrado, menu, elegido, cerrarPanel])

  async function abrirPanel(t: FilaSw) {
    setElegido(t)
    setPanel(null)
    try {
      const r = await fetch(`/api/tickets/${t.id}/sin-web`)
      if (r.ok) setPanel(await r.json())
    } catch {}
  }

  async function mover(t: FilaSw, a: EtapaSw) {
    if (t.etapa === a) return
    // «Videollamada agendada» pide fecha: se hace en la página del ticket.
    if (a === 'videollamada_agendada' && t.etapa === 'interesado') {
      router.push(`/tickets/${t.id}?agendar=1`)
      return
    }
    if (a === 'oferta_enviada' && t.etapa === 'videollamada_hecha') {
      router.push(`/tickets/${t.id}`)
      return
    }
    try {
      const r = await fetch(`/api/tickets/${t.id}/sin-web`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'mover', version: t.version, a }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) toast.error(d.error ?? 'No se ha podido mover.')
      else toast.success(`Movido a «${INFO_SW[a].etiqueta}»`)
    } catch {
      toast.error('No hay conexión con el servidor.')
    }
    router.refresh()
  }

  async function anadirNota() {
    if (!elegido || !nota.trim()) return
    const r = await fetch('/api/notas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ leadKey: elegido.leadKey, texto: nota }),
    }).catch(() => null)
    if (!r?.ok) return toast.error('No se ha podido guardar la nota.')
    setNota('')
    toast.success('Nota añadida')
    void abrirPanel(elegido)
  }

  const alternar = (f: Filtro) =>
    setFiltros((s) => {
      const n = new Set(s)
      if (n.has(f)) n.delete(f)
      else n.add(f)
      return n
    })

  const columnas = ETAPAS_SW.map((e) => ({ etapa: e, ...INFO_SW[e], tarjetas: visibles.filter((t) => t.etapa === e) }))

  return (
    <main style={{ minWidth: 0, position: 'relative', display: 'flex', flexDirection: 'column', minHeight: '100dvh', overflow: 'hidden' }}>
      <style>{estilos}</style>
      <div style={{ padding: '20px 24px 12px', display: 'flex', flexDirection: 'column', gap: 12, borderBottom: '1px solid var(--f-linea)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px 16px' }}>
          <h1 style={{ fontSize: 22, fontWeight: 600 }}>Tickets · Sin web</h1>
          <span className="mono tn" style={{ fontSize: 13 }}>{tickets.length} abiertos</span>
          <div className="seg" role="tablist">
            <button type="button" className="on" role="tab" aria-selected="true">Tablero</button>
            <Link href="/tickets/cerrados?pipeline=sin_web" role="tab" className="btn g sm" style={{ height: 26, border: 0 }}>Cerrados</Link>
          </div>
          <label style={{ position: 'relative', width: 240, marginLeft: 'auto' }}>
            <span className="tn" style={{ position: 'absolute', left: 10, top: 9 }}>
              <Ic n="search" t="s" />
            </span>
            <input className="inp" placeholder="Buscar negocio…" aria-label="Buscar negocio" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ paddingLeft: 32 }} />
          </label>
          <div style={{ display: 'flex', gap: 4 }}>
            <button type="button" className={filtros.has('vencidos') ? 'pill on' : 'pill'} aria-pressed={filtros.has('vencidos')} onClick={() => alternar('vencidos')}>
              <span className="dot no" />
              Vencidos
            </button>
            <button type="button" className={filtros.has('sin_paso') ? 'pill on' : 'pill'} aria-pressed={filtros.has('sin_paso')} onClick={() => alternar('sin_paso')}>
              <span className="mono co">?</span>
              Sin próximo paso
            </button>
            <button type="button" className={filtros.has('estancados') ? 'pill on' : 'pill'} aria-pressed={filtros.has('estancados')} onClick={() => alternar('estancados')}>
              <span style={{ width: 3, height: 12, background: 'var(--f-no)', borderRadius: 1 }} />
              Estancados
            </button>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto' }} aria-label="Etapas">
          {columnas.map((c) => (
            <button
              key={c.etapa}
              type="button"
              className="pill"
              style={{ height: 26, flex: 'none' }}
              onClick={() => document.getElementById(`col-${c.etapa}`)?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' })}
            >
              {c.etiqueta} <span className="mono tn">{c.tarjetas.length}</span>
            </button>
          ))}
        </div>
      </div>

      <div style={{ flex: 1, display: 'flex', gap: 10, padding: '14px 24px 24px', overflowX: 'auto', alignItems: 'flex-start' }}>
        {columnas.map((c) => (
          <section
            key={c.etapa}
            id={`col-${c.etapa}`}
            aria-label={c.etiqueta}
            className={arrastrado ? (encima === c.etapa ? 'col hv' : arrastrado.etapa === c.etapa ? 'col' : 'col tg') : 'col'}
            onDragOver={(e) => {
              if (!arrastrado) return
              e.preventDefault()
              setEncima(c.etapa)
            }}
            onDragLeave={() => setEncima((v) => (v === c.etapa ? null : v))}
            onDrop={(e) => {
              e.preventDefault()
              const t = arrastrado
              setArrastrado(null)
              setEncima(null)
              if (t) void mover(t, c.etapa)
            }}
          >
            <header style={{ padding: '2px 4px 4px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <h2 style={{ fontSize: 13, fontWeight: 600 }}>{c.etiqueta}</h2>
                <span className="mono tn" style={{ fontSize: 12 }}>{c.tarjetas.length}</span>
              </div>
              <p className="tn" style={{ fontSize: 12, lineHeight: 1.35, marginTop: 2 }}>{c.ayuda}</p>
            </header>
            {c.tarjetas.map((t) => (
              <article
                key={t.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData('text/plain', String(t.id))
                  setMenu(null)
                  setArrastrado(t)
                }}
                onDragEnd={() => {
                  setArrastrado(null)
                  setEncima(null)
                }}
                onClick={() => void abrirPanel(t)}
                className={`tc${t.tarjeta.estancado ? ' stuck' : ''}${elegido?.id === t.id ? ' sel' : ''}${arrastrado?.id === t.id ? ' ph' : ''}`}
              >
                <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                  <Link
                    href={`/tickets/${t.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="clamp2 plain"
                    style={{ flex: 1, color: 'var(--f-tinta)', fontWeight: 600, fontSize: 13, lineHeight: 1.3, textDecoration: 'none' }}
                  >
                    {t.nombre}
                  </Link>
                  <button
                    type="button"
                    className="btn g ico sm"
                    aria-label="Mover a…"
                    aria-expanded={menu === t.id}
                    onClick={(e) => {
                      e.stopPropagation()
                      setMenu(menu === t.id ? null : t.id)
                    }}
                    style={{ width: 24, height: 24, margin: '-3px -4px 0 0' }}
                  >
                    <Ic n="more" t="s" />
                  </button>
                </div>
                {menu === t.id && (
                  <div className="float" role="menu" onClick={(e) => e.stopPropagation()} style={{ position: 'absolute', top: 30, right: 6, zIndex: 20, width: 220, padding: 6, display: 'flex', flexDirection: 'column' }}>
                    <div className="lbl" style={{ padding: '6px 10px' }}>Mover a…</div>
                    {ETAPAS_SW.filter((e) => e !== t.etapa).map((e) => (
                      <button key={e} type="button" role="menuitem" className="vi" style={{ gridTemplateColumns: '1fr' }} onClick={() => { setMenu(null); void mover(t, e) }}>
                        {INFO_SW[e].etiqueta}
                      </button>
                    ))}
                    <div className="sep" style={{ margin: '6px 0' }} />
                    {CIERRES.map(([k, etiqueta, cls]) => (
                      <button key={k} type="button" role="menuitem" className={`vi ${cls}`} style={{ gridTemplateColumns: '1fr' }} onClick={() => { setMenu(null); setCierre({ tipo: k, t }) }}>
                        {etiqueta}…
                      </button>
                    ))}
                  </div>
                )}
                <div className="mono tn ell" style={{ fontSize: 11 }}>{[t.ciudad, t.nicho].filter(Boolean).join(' · ')}</div>
                {t.tarjeta.siguiente && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                    <span className={t.tarjeta.punto ? `dot ${t.tarjeta.punto}` : 'dot'} />
                    <span className="ell">{t.tarjeta.siguiente}</span>
                  </div>
                )}
                {t.tarjeta.sinPaso && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }} className="co">
                    <span className="chip ojo" style={{ height: 18 }}>?</span>
                    Sin próximo paso
                  </div>
                )}
                {(t.tarjeta.claude || t.noVino > 0) && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {t.tarjeta.claude && <span className={t.tarjeta.claude.clase}>{t.tarjeta.claude.texto}</span>}
                    {t.noVino > 0 && <span className="chip na">No vino ×{t.noVino}</span>}
                  </div>
                )}
                <div className="mono tn" style={{ fontSize: 11, display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--f-linea)', paddingTop: 6 }}>
                  <span style={{ color: t.tarjeta.estancado ? 'var(--f-no)' : 'var(--f-tenue)' }}>{t.tarjeta.dias}</span>
                  <span>{t.actor}</span>
                </div>
              </article>
            ))}
            {c.tarjetas.length === 0 && (
              <div className="tn" style={{ padding: '18px 0', textAlign: 'center', fontSize: 12, border: '1px dashed var(--f-linea)', borderRadius: 6 }}>
                {arrastrado ? 'Suelta aquí' : 'Vacía'}
              </div>
            )}
          </section>
        ))}
      </div>

      {arrastrado && (
        <div className="float" style={{ position: 'fixed', left: 'max(24px, calc(var(--ancho-menu, 232px) + 24px))', right: 24, bottom: 16, padding: 12, borderRadius: 10, display: 'flex', flexDirection: 'column', gap: 8, zIndex: 30 }}>
          <div className="tn" style={{ fontSize: 12 }}>
            Suelta aquí para cerrar el ticket (pide confirmación) · <span className="kbd">Esc</span> cancela
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {CIERRES.map(([k, etiqueta, cls, borde]) => (
              <div
                key={k}
                className={`dz ${cls}${encima === k ? ' hv' : ''}`}
                style={{ borderColor: borde }}
                onDragOver={(e) => {
                  e.preventDefault()
                  setEncima(k)
                }}
                onDragLeave={() => setEncima(null)}
                onDrop={(e) => {
                  e.preventDefault()
                  const t = arrastrado
                  setArrastrado(null)
                  setEncima(null)
                  if (t) setCierre({ tipo: k, t })
                }}
              >
                {etiqueta}
              </div>
            ))}
          </div>
        </div>
      )}

      {elegido && (
        <aside className="float" aria-label={elegido.nombre} style={{ position: 'fixed', top: 0, right: 0, bottom: 0, width: 420, maxWidth: '100%', borderRadius: 0, borderWidth: '0 0 0 1px', overflow: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 14, zIndex: 40 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="mono tn" style={{ fontSize: 12 }}>#{elegido.id}</span>
            <Link href={`/negocio/${encodeURIComponent(elegido.leadKey)}`} style={{ fontSize: 13 }}>Abrir ficha completa →</Link>
            <span className="kbd" style={{ marginLeft: 'auto' }}>Esc</span>
            <button type="button" className="btn g ico sm" aria-label="Cerrar panel" onClick={cerrarPanel} style={{ width: 28 }}>
              <Ic n="x" t="s" />
            </button>
          </div>
          {panel ? (
            <>
              <BriefLead
                leadKey={elegido.leadKey}
                nombre={elegido.nombre}
                ciudad={elegido.ciudad}
                conWeb={false}
                ticket={panel.ticket}
                brief={panel.brief}
                proximo={panel.ticket?.proximo ?? null}
              />
              <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10, borderColor: 'var(--f-linea-2)' }}>
                <div className="lbl" style={{ color: 'var(--f-tinta)' }}>Ahora: {AHORA[elegido.etapa] ?? 'revisar el ticket'}</div>
                {elegido.etapa === 'videollamada_agendada' && <Comando leadKey={elegido.leadKey} />}
                {(elegido.etapa === 'videollamada_agendada' || elegido.etapa === 'demo_lista') && (
                  <Casillas t={elegido} onCambio={() => router.refresh()} />
                )}
                <Link href={`/tickets/${elegido.id}`} className="btn sm" style={{ alignSelf: 'flex-start' }}>Abrir el ticket →</Link>
              </div>
              <Timeline eventos={panel.eventos} quedaste={panel.quedaste} modo="corto" />
              <div style={{ display: 'flex', gap: 6 }}>
                <input className="inp" placeholder="Añadir nota…" aria-label="Añadir nota" value={nota} onChange={(e) => setNota(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void anadirNota()} />
                <button type="button" className="btn" onClick={() => void anadirNota()}>Añadir</button>
              </div>
            </>
          ) : (
            <div className="card" aria-busy="true" aria-label="Cargando" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="sk" style={{ height: 20, width: '70%' }} />
              <div className="sk" style={{ height: 10, width: '40%' }} />
              <div className="sk" style={{ height: 10, width: '90%' }} />
              <div className="sk" style={{ height: 48 }} />
            </div>
          )}
        </aside>
      )}

      {cierre && (
        <DialogoCierre
          tipo={cierre.tipo}
          nombre={cierre.t.nombre}
          ticketId={cierre.t.id}
          version={cierre.t.version}
          ofertaAlta={cierre.t.ofertaAlta}
          ofertaCuota={cierre.t.ofertaCuota}
          onCerrar={() => setCierre(null)}
          onHecho={() => {
            setCierre(null)
            cerrarPanel()
            router.refresh()
          }}
        />
      )}
    </main>
  )
}

export const AHORA: Record<string, string> = {
  interesado: 'agendar la videollamada',
  videollamada_agendada: 'construir la demo',
  demo_lista: 'hacer la videollamada',
  videollamada_hecha: 'enviar la oferta',
  oferta_enviada: 'seguimiento',
  seguimiento: 'seguimiento',
}

export function Comando({ leadKey, grande }: { leadKey: string; grande?: boolean }) {
  const cmd = `/construir-web ${leadKey}`
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 6, background: 'var(--f-campo)', border: '1px solid var(--f-linea)' }}>
      <code className="mono ell" style={{ flex: 1, fontSize: grande ? 14 : 13, color: 'var(--f-tinta)' }}>{cmd}</code>
      <button
        type="button"
        className="btn p sm"
        onClick={() =>
          navigator.clipboard
            ?.writeText(cmd)
            .then(() => toast.success('Comando copiado'))
            .catch(() => toast.error('No se ha podido copiar.'))
        }
      >
        <Ic n="copy" t="s" />
        Copiar comando
      </button>
    </div>
  )
}

export function Casillas({ t, onCambio, grande, fechas }: { t: FilaSw; onCambio: () => void; grande?: boolean; fechas?: { confirmado: string | null; recordatorio: string | null } }) {
  const [conf, setConf] = useState(Boolean(t.confirmadoAt))
  const [rec, setRec] = useState(Boolean(t.recordatorioAt))
  async function marcar(casilla: 'confirmado' | 'recordatorio', valor: boolean) {
    if (casilla === 'confirmado') setConf(valor)
    else setRec(valor)
    const r = await fetch(`/api/tickets/${t.id}/sin-web`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: 'casilla', casilla, valor }),
    }).catch(() => null)
    if (!r?.ok) {
      toast.error('No se ha podido guardar.')
      if (casilla === 'confirmado') setConf(!valor)
      else setRec(!valor)
      return
    }
    onCambio()
  }
  const fila: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: grande ? 10 : 8, fontSize: grande ? 14 : 13, minHeight: grande ? 40 : 32 }
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <label style={fila}>
        <input type="checkbox" checked={conf} onChange={(e) => void marcar('confirmado', e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--f-si)' }} />
        Confirmado por WhatsApp
        {fechas?.confirmado && <span className="mono tn" style={{ fontSize: 12, marginLeft: 'auto' }}>{fechas.confirmado}</span>}
      </label>
      <label style={{ ...fila, ...(grande ? { borderTop: '1px solid var(--f-linea)' } : {}) }}>
        <input type="checkbox" checked={rec} onChange={(e) => void marcar('recordatorio', e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--f-si)' }} />
        Recordatorio el día antes
        {fechas?.recordatorio && <span className="mono tn" style={{ fontSize: 12, marginLeft: 'auto' }}>{fechas.recordatorio}</span>}
      </label>
    </div>
  )
}
