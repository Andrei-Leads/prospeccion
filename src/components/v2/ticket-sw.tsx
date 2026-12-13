'use client'

/**
 * Página de un ticket Sin web (lienzo «TicketDemo», 12/12/2026). Arriba el
 * brief; debajo, «Ahora: …» con la acción de la etapa; «Mover», «Informes» y,
 * a la derecha, la línea de tiempo.
 *
 * La demo solo se enseña en la videollamada: en ninguna parte hay un enlace
 * a la demo para enviar.
 */

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Ic } from './ic'
import { BriefLead } from './brief'
import { Timeline } from './timeline'
import { DialogoCierre, type TipoCierre } from './dialogos-cierre'
import { Casillas, Comando } from './tablero-sw'
import {
  ETIQUETA_MOTIVO,
  ETIQUETA_PLATAFORMA,
  INFO_SW,
  MOVER_SW,
  PLATAFORMAS,
  PUNTOS_SEGUIMIENTO,
  diaCorto,
  diaMadrid,
  diasEntre,
  fechaCorta,
  horaMadrid,
  sumarDias,
  esEtapaSw,
  type EtapaSw,
  type MotivoNo,
  type Plataforma,
} from '@/lib/sin-web'
import type { FilaSw } from '@/lib/sin-web-db'
import type { Brief, Evento, Quedaste, TicketLead } from '@/lib/ficha-v2'

export type InformeResumen = { tipo: string; version: number; creadoAt: string; creadoPor: string; contenido: string }
export type TareaResumenSw = { tipo: string; estado: string; intentos: number; creadoAt: string; error: string | null }

const fl: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--f-tenue)' }
const seccion: React.CSSProperties = { padding: 20, borderColor: 'var(--f-linea-2)', display: 'flex', flexDirection: 'column', gap: 14 }
const numero = (n: number | null) => (n == null ? '—' : new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 }).format(n))

async function accion(id: number, cuerpo: Record<string, unknown>): Promise<boolean> {
  try {
    const r = await fetch(`/api/tickets/${id}/sin-web`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) {
      toast.error(d.error ?? 'No se ha podido guardar.')
      return false
    }
    return true
  } catch {
    toast.error('No hay conexión con el servidor.')
    return false
  }
}

/** «2026-12-15» + «18:30» (Madrid) → ISO con zona. */
function aInstante(dia: string, hora: string): string {
  // Desfase de Madrid para ese día: se calcula con Intl para no depender del navegador.
  const prueba = new Date(`${dia}T12:00:00Z`)
  const enMadrid = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23' }).format(prueba)
  const desfase = Number(enMadrid) - 12
  const signo = desfase >= 0 ? '+' : '-'
  return `${dia}T${hora}:00${signo}${String(Math.abs(desfase)).padStart(2, '0')}:00`
}

function FormAgendar({ t, alHacer, onCancelar }: { t: FilaSw; alHacer: () => void; onCancelar?: () => void }) {
  const hoy = diaMadrid(new Date())
  const [dia, setDia] = useState(t.videollamadaAt ? diaMadrid(t.videollamadaAt) : sumarDias(hoy, 3))
  const [hora, setHora] = useState(t.videollamadaAt ? horaMadrid(t.videollamadaAt) : '18:30')
  const [plataforma, setPlataforma] = useState<Plataforma>(t.plataforma ?? 'meet')
  const [enlace, setEnlace] = useState(t.enlace ?? '')
  const [enviando, setEnviando] = useState(false)
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(dia) && /^([01]\d|2[0-3]):[0-5]\d$/.test(hora)
  return (
    <section className="card" style={seccion}>
      <div className="lbl" style={{ color: 'var(--f-tinta)' }}>Ahora: agendar la videollamada</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
        <label style={fl}>
          Fecha
          <input type="date" className="inp mono" min={hoy} value={dia} onChange={(e) => setDia(e.target.value)} style={{ fontSize: 16, height: 44 }} />
        </label>
        <label style={fl}>
          Hora
          <input className="inp mono" inputMode="numeric" maxLength={5} value={hora} onChange={(e) => setHora(e.target.value)} style={{ fontSize: 16, height: 44 }} />
        </label>
      </div>
      <div style={fl}>
        Plataforma
        <div className="seg" role="group" aria-label="Plataforma" style={{ alignSelf: 'flex-start' }}>
          {PLATAFORMAS.map(([k, etiqueta]) => (
            <button key={k} type="button" className={plataforma === k ? 'on' : ''} aria-pressed={plataforma === k} onClick={() => setPlataforma(k)}>
              {etiqueta}
            </button>
          ))}
        </div>
      </div>
      <label style={fl}>
        Enlace (opcional)
        <input className="inp mono" placeholder="https://meet.google.com/…" value={enlace} onChange={(e) => setEnlace(e.target.value)} />
      </label>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <span className="tn" style={{ fontSize: 12, flex: '1 1 260px' }}>
          Al agendar, el ticket pasa a «Videollamada agendada» y se prepara el mensaje de confirmación.
        </span>
        {onCancelar && (
          <button type="button" className="btn lg" onClick={onCancelar}>Cancelar</button>
        )}
        <button
          type="button"
          className="btn p lg"
          style={{ minWidth: 140 }}
          disabled={!ok || enviando}
          onClick={async () => {
            setEnviando(true)
            const hecho = await accion(t.id, { accion: 'agendar', version: t.version, at: aInstante(dia, hora), plataforma, enlace })
            setEnviando(false)
            if (hecho) alHacer()
          }}
        >
          <Ic n="clock" />
          Agendar
        </button>
      </div>
    </section>
  )
}

function cuandoVideollamada(at: string, ahora: string): { grande: string; falta: string } {
  const hoy = diaMadrid(ahora)
  const dia = diaMadrid(at)
  const d = diasEntre(hoy, dia)
  const grande = d === 0 ? `Hoy ${horaMadrid(at)}` : `${diaCorto(dia)} · ${horaMadrid(at)}`
  const min = Math.round((Date.parse(at) - Date.parse(ahora)) / 60000)
  const falta =
    min < 0 ? 'ya pasó' : min < 60 ? `en ${min} min` : d === 0 ? `en ${Math.floor(min / 60)} h ${min % 60} min` : `en ${d} ${d === 1 ? 'día' : 'días'}`
  return { grande, falta }
}

export function TicketSinWeb({
  t,
  brief,
  ticketLead,
  eventos,
  quedaste,
  informes,
  tareas,
  mensaje,
  ahora,
  agendar,
  clienteId = null,
}: {
  t: FilaSw
  brief: Brief | null
  ticketLead: TicketLead | null
  eventos: Evento[]
  quedaste: Quedaste | null
  informes: InformeResumen[]
  tareas: TareaResumenSw[]
  /** Mensaje de confirmación ya redactado (servidor). */
  mensaje: string | null
  ahora: string
  /** `?agendar=1`: se llega desde «Interesado» en la ficha. */
  agendar: boolean
  /** Cerrado como «Cliente»: su ficha en «Clientes», si ya existe. */
  clienteId?: number | null
}) {
  const router = useRouter()
  const recargar = () => router.refresh()
  const [cambiando, setCambiando] = useState(agendar && t.etapa !== 'interesado')
  const [cierre, setCierre] = useState<TipoCierre | null>(null)
  const [menuCerrar, setMenuCerrar] = useState(false)
  const [noVino, setNoVino] = useState(false)
  const [nuevoDia, setNuevoDia] = useState(sumarDias(diaMadrid(ahora), 2))
  const [nuevaHora, setNuevaHora] = useState(t.videollamadaAt ? horaMadrid(t.videollamadaAt) : '18:30')
  const [alta, setAlta] = useState(String(t.ofertaAlta ?? 0))
  const [cuota, setCuota] = useState(String(t.ofertaCuota ?? 20))
  const [notasOferta, setNotasOferta] = useState(t.ofertaNotas ?? '')
  const [canal, setCanal] = useState<'whatsapp' | 'email'>(t.ofertaCanal ?? 'whatsapp')
  const [ocupado, setOcupado] = useState(false)
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set(['brief']))

  const abierto = esEtapaSw(t.etapa)
  const dias = diasEntre(diaMadrid(t.etapaDesde), diaMadrid(ahora))
  const diasTxt = dias === 0 ? 'hoy en esta etapa' : `${dias} ${dias === 1 ? 'día' : 'días'} en esta etapa`
  const sub = [t.ciudad, t.nicho, t.nota != null ? `★ ${numero(t.nota)} (${t.resenas ?? 0})` : null].filter(Boolean).join(' · ')

  async function hacer(cuerpo: Record<string, unknown>, ok?: string) {
    if (ocupado) return
    setOcupado(true)
    const hecho = await accion(t.id, { version: t.version, ...cuerpo })
    setOcupado(false)
    if (hecho) {
      if (ok) toast.success(ok)
      recargar()
    }
  }

  // Seguimientos: +2, +5, +10 desde la oferta.
  const pista = t.ofertaEnviadaAt
    ? PUNTOS_SEGUIMIENTO.map((n, i) => {
        const dia = sumarDias(diaMadrid(t.ofertaEnviadaAt!), n)
        const hecho = i < t.seguimientos
        const hoyToca = !hecho && i === t.seguimientos && diasEntre(diaMadrid(ahora), dia) <= 0
        return { lbl: `+${n}`, dia, hecho, hoyToca }
      })
    : []
  const sinMas = t.seguimientos >= PUNTOS_SEGUIMIENTO.length
  const [todaviaNo, setTodaviaNo] = useState(false)

  const porTipo = new Map<string, InformeResumen[]>()
  for (const i of informes) porTipo.set(i.tipo, [...(porTipo.get(i.tipo) ?? []), i])
  const TIPOS: [string, string][] = [
    ['brief', 'Brief'],
    ['web', 'Web construida'],
    ['construccion', 'Informe completo'],
  ]

  return (
    <main style={{ minWidth: 0, padding: '20px 24px 40px' }} className="max-md:!p-3">
      <div style={{ maxWidth: 1280, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Link href="/tickets/sin-web" className="btn g sm">
            <Ic n="left" t="s" />
            Tablero
          </Link>
          <span className="mono tn" style={{ fontSize: 12 }}>#{t.id}</span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
          <div style={{ flex: '999 1 560px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="chip solid" style={{ color: 'var(--f-tinta)' }}>{INFO_SW[t.etapa as EtapaSw]?.etiqueta ?? t.etapa}</span>
                {abierto && <span className="mono tn" style={{ fontSize: 12 }}>{diasTxt}</span>}
              </div>
              <h1 style={{ fontSize: 26, fontWeight: 600 }}>{t.nombre}</h1>
              <div className="mono tn" style={{ fontSize: 12 }}>{sub}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                {t.telefonoE164 && (
                  <a href={`tel:+${t.telefonoE164}`} className="btn sm mono">
                    <Ic n="phone" t="s" />
                    {t.telefono ?? `+${t.telefonoE164}`}
                  </a>
                )}
                <Link href={`/negocio/${encodeURIComponent(t.leadKey)}`} className="btn sm">Ficha del lead</Link>
              </div>
            </div>

            <BriefLead leadKey={t.leadKey} nombre={t.nombre} ciudad={t.ciudad} conWeb={false} ticket={ticketLead} brief={brief} proximo={ticketLead?.proximo ?? null} />

            {/* ---------------------------------------------- Ahora: … */}
            {(t.etapa === 'interesado' || cambiando) && abierto && (
              <FormAgendar
                t={t}
                onCancelar={cambiando ? () => setCambiando(false) : undefined}
                alHacer={() => {
                  setCambiando(false)
                  toast.success('Videollamada agendada')
                  router.replace(`/tickets/${t.id}`)
                  recargar()
                }}
              />
            )}

            {t.etapa === 'videollamada_agendada' && !cambiando && t.videollamadaAt && !t.confirmadoAt && mensaje && (
              <section className="card" style={seccion}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div className="lbl" style={{ color: 'var(--f-tinta)' }}>Ahora: agendar la videollamada</div>
                  <span className="chip si" style={{ marginLeft: 'auto' }}>
                    <Ic n="check" t="s" />
                    Agendada
                  </span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 12 }}>
                  <div className="mono" style={{ fontSize: 28, fontWeight: 500, letterSpacing: '-0.01em' }}>
                    {diaCorto(diaMadrid(t.videollamadaAt)).replace(/ (\d+ \w+)$/, ' $1')} · {horaMadrid(t.videollamadaAt)}
                  </div>
                  <span className="t2" style={{ fontSize: 14 }}>{t.plataforma ? ETIQUETA_PLATAFORMA[t.plataforma] : ''}</span>
                  <button type="button" className="btn g sm" style={{ marginLeft: 'auto' }} onClick={() => setCambiando(true)}>
                    <Ic n="pencil" t="s" />
                    Cambiar
                  </button>
                </div>
                <div style={fl}>
                  Mensaje de confirmación · WhatsApp
                  <div style={{ alignSelf: 'flex-start', maxWidth: 480, padding: '10px 12px', borderRadius: '10px 10px 10px 2px', background: 'var(--f-campo)', border: '1px solid var(--f-linea-2)', color: 'var(--f-tinta)', fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-line' }}>
                    {mensaje}
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
                  <span className="tn" style={{ fontSize: 12, flex: '1 1 260px' }}>
                    Copia el texto y pégalo en el chat de WhatsApp. La demo no va en el mensaje: se enseña en la llamada.
                  </span>
                  <button
                    type="button"
                    className="btn p lg"
                    onClick={() =>
                      navigator.clipboard
                        ?.writeText(mensaje)
                        .then(() => toast.success('Mensaje copiado'))
                        .catch(() => toast.error('No se ha podido copiar.'))
                    }
                  >
                    <Ic n="copy" />
                    Copiar mensaje de confirmación
                  </button>
                </div>
              </section>
            )}

            {t.etapa === 'videollamada_agendada' && !cambiando && t.videollamadaAt && (
              <section className="card" style={seccion}>
                <div className="lbl" style={{ color: 'var(--f-tinta)' }}>Ahora: construir la demo</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 12 }}>
                  <span className="mono" style={{ fontSize: 24, fontWeight: 500 }}>
                    Videollamada {diaCorto(diaMadrid(t.videollamadaAt))} · {horaMadrid(t.videollamadaAt)}
                  </span>
                  <span className="mono co" style={{ fontSize: 13 }}>
                    {cuandoVideollamada(t.videollamadaAt, ahora).falta}
                    {t.plataforma ? ` · ${ETIQUETA_PLATAFORMA[t.plataforma]}` : ''}
                  </span>
                </div>
                <div style={fl}>
                  Pega este comando en Claude Code
                  <Comando leadKey={t.leadKey} grande />
                </div>
                <Casillas
                  t={t}
                  grande
                  onCambio={recargar}
                  fechas={{
                    confirmado: t.confirmadoAt ? fechaCorta(diaMadrid(t.confirmadoAt)) : null,
                    recordatorio: diaCorto(sumarDias(diaMadrid(t.videollamadaAt), -1)),
                  }}
                />
                <p className="tn" style={{ fontSize: 12 }}>
                  Cuando Claude termine, el ticket pasa a «Demo lista». La demo no se envía: se enseña en la videollamada.
                </p>
              </section>
            )}

            {t.etapa === 'demo_lista' && !cambiando && t.videollamadaAt && (
              <section className="card" style={{ ...seccion, gap: 16 }}>
                <div className="lbl" style={{ color: 'var(--f-tinta)' }}>Ahora: hacer la videollamada</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 20 }}>
                  <div>
                    <div className="mono" style={{ fontSize: 40, fontWeight: 500, letterSpacing: '-0.02em', lineHeight: 1.1 }}>
                      {cuandoVideollamada(t.videollamadaAt, ahora).grande}
                    </div>
                    <div className="mono co" style={{ fontSize: 15 }}>
                      {cuandoVideollamada(t.videollamadaAt, ahora).falta}
                      {t.plataforma ? ` · ${ETIQUETA_PLATAFORMA[t.plataforma]}` : ''}
                    </div>
                  </div>
                  {t.enlace && (
                    <a href={t.enlace} target="_blank" rel="noopener noreferrer" className="btn lg" style={{ marginLeft: 'auto' }}>
                      <Ic n="video" />
                      Abrir enlace de la llamada
                    </a>
                  )}
                </div>
                <div className="sep" />
                {noVino ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 10 }}>
                    <label style={fl}>
                      Fecha nueva
                      <input type="date" className="inp mono" min={diaMadrid(ahora)} value={nuevoDia} onChange={(e) => setNuevoDia(e.target.value)} style={{ height: 40 }} />
                    </label>
                    <label style={fl}>
                      Hora
                      <input className="inp mono" maxLength={5} value={nuevaHora} onChange={(e) => setNuevaHora(e.target.value)} style={{ height: 40, width: 90 }} />
                    </label>
                    <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                      <button type="button" className="btn lg" onClick={() => setNoVino(false)}>Cancelar</button>
                      <button
                        type="button"
                        className="btn p lg"
                        disabled={ocupado || !/^([01]\d|2[0-3]):[0-5]\d$/.test(nuevaHora)}
                        onClick={() => {
                          setNoVino(false)
                          void hacer({ accion: 'no_vino', at: aInstante(nuevoDia, nuevaHora) }, 'Videollamada movida')
                        }}
                      >
                        Guardar fecha nueva
                      </button>
                    </span>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                    <span className="t2" style={{ fontSize: 13, marginRight: 'auto' }}>Al terminar:</span>
                    {t.noVino > 0 && <span className="chip na">No vino ×{t.noVino}</span>}
                    <button type="button" className="btn lg" onClick={() => setNoVino(true)}>No vino</button>
                    <button type="button" className="btn p lg" style={{ minWidth: 140 }} disabled={ocupado} onClick={() => void hacer({ accion: 'mover', a: 'videollamada_hecha' }, 'Videollamada hecha')}>
                      <Ic n="check" />
                      Hecha
                    </button>
                  </div>
                )}
                {t.noVino >= 2 && (
                  <div role="status" className="co" style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Ic n="alert" t="s" />
                    Dos veces sin venir: ¿ponerlo «En pausa»?
                    <button type="button" className="btn sm" onClick={() => setCierre('en_pausa')}>En pausa…</button>
                  </div>
                )}
                <p className="tn" style={{ fontSize: 12 }}>
                  «No vino» pide una fecha nueva y deja el ticket aquí. Tras dos, se sugiere «En pausa». La demo solo se enseña en la llamada: aquí no hay enlace para enviar.
                </p>
              </section>
            )}

            {t.etapa === 'videollamada_hecha' && (
              <section className="card" style={seccion}>
                <div className="lbl" style={{ color: 'var(--f-tinta)' }}>Ahora: enviar la oferta</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
                  <label style={fl}>
                    Alta (€)
                    <input className="inp mono" inputMode="decimal" value={alta} onChange={(e) => setAlta(e.target.value)} style={{ fontSize: 18, height: 44 }} />
                  </label>
                  <label style={fl}>
                    Cuota mensual (€)
                    <input className="inp mono" inputMode="decimal" value={cuota} onChange={(e) => setCuota(e.target.value)} style={{ fontSize: 18, height: 44 }} />
                  </label>
                </div>
                <label style={fl}>
                  Notas de la oferta
                  <textarea className="inp" rows={3} value={notasOferta} onChange={(e) => setNotasOferta(e.target.value)} />
                </label>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
                  <span className="tn" style={{ fontSize: 12 }}>Canal</span>
                  <div className="seg" role="group" aria-label="Canal">
                    <button type="button" className={canal === 'whatsapp' ? 'on' : ''} onClick={() => setCanal('whatsapp')}>WhatsApp</button>
                    <button type="button" className={canal === 'email' ? 'on' : ''} onClick={() => setCanal('email')}>Email</button>
                  </div>
                  <button
                    type="button"
                    className="btn p lg"
                    style={{ marginLeft: 'auto' }}
                    disabled={ocupado}
                    onClick={() => void hacer({ accion: 'oferta', alta, cuota, notas: notasOferta, canal }, 'Oferta enviada')}
                  >
                    <Ic n="send" />
                    Oferta enviada
                  </button>
                </div>
                <p className="tn" style={{ fontSize: 12 }}>
                  Al marcarla, el ticket pasa a «Oferta enviada» y se sugieren seguimientos a +2, +5 y +10 días.
                </p>
              </section>
            )}

            {(t.etapa === 'oferta_enviada' || t.etapa === 'seguimiento') && t.ofertaEnviadaAt && (
              <section className="card" style={seccion}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 8 }}>
                  <div className="lbl" style={{ color: 'var(--f-tinta)' }}>Ahora: seguimiento</div>
                  <span className="mono tn" style={{ fontSize: 12, marginLeft: 'auto' }}>
                    Oferta enviada {fechaCorta(diaMadrid(t.ofertaEnviadaAt))} · alta {numero(t.ofertaAlta)} € · {numero(t.ofertaCuota)} €/mes
                  </span>
                </div>
                <ol aria-label="Seguimientos" style={{ listStyle: 'none', margin: '4px 0 0', padding: 0, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                  {pista.map((p, i) => (
                    <li key={p.lbl} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, position: 'relative', textAlign: 'center' }}>
                      {i < pista.length - 1 && <span aria-hidden="true" style={{ position: 'absolute', top: 9, left: '50%', width: '100%', height: 2, background: 'var(--f-linea-2)' }} />}
                      <span
                        aria-hidden="true"
                        style={{ position: 'relative', width: 20, height: 20, borderRadius: '50%', boxSizing: 'border-box', background: p.hecho ? 'var(--f-tinta)' : 'var(--f-panel)', border: `2px solid ${p.hecho ? 'var(--f-tinta)' : p.hoyToca ? 'var(--f-ojo)' : 'var(--f-linea-2)'}` }}
                      />
                      <span className="mono" style={{ fontSize: 15, fontWeight: 600, marginTop: 4 }}>{p.lbl}</span>
                      <span className="mono tn" style={{ fontSize: 12 }}>{fechaCorta(p.dia)}</span>
                      <span style={{ fontSize: 12, color: p.hecho ? 'var(--f-tinta-2)' : p.hoyToca ? 'var(--f-ojo)' : 'var(--f-tenue)' }}>
                        {p.hecho ? 'Hecho · sin respuesta' : p.hoyToca ? 'Hoy' : 'Pendiente'}
                      </span>
                    </li>
                  ))}
                </ol>
                {sinMas && !todaviaNo && (
                  <div role="status" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 6, border: '1px solid var(--f-ojo-linea)', background: 'var(--f-ojo-fondo)' }}>
                    <Ic n="alert" className="co" />
                    <div style={{ flex: '1 1 240px' }}>
                      <div style={{ fontWeight: 600 }}>¿Cerrar el expediente?</div>
                      <div className="t2" style={{ fontSize: 13 }}>
                        Tres seguimientos sin respuesta ({pista.map((p) => fechaCorta(p.dia).split(' ')[0]).join(', ').replace(/, ([^,]*)$/, ' y $1')} {fechaCorta(pista[2].dia).split(' ')[1]}).
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
                      <button type="button" className="btn" onClick={() => setTodaviaNo(true)}>Todavía no</button>
                      <button type="button" className="btn x" onClick={() => setCierre('perdido')}>Cerrar el expediente…</button>
                    </div>
                  </div>
                )}
                <div className="sep" />
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                  <span className="t2" style={{ fontSize: 13, flex: '1 1 180px' }}>
                    {sinMas
                      ? 'No quedan seguimientos sugeridos.'
                      : pista[t.seguimientos]?.hoyToca
                        ? `Hoy toca el ${t.seguimientos + 1}.º seguimiento.`
                        : `El ${t.seguimientos + 1}.º seguimiento toca el ${diaCorto(pista[t.seguimientos].dia)}.`}
                  </span>
                  <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
                    <button type="button" className="btn x lg" onClick={() => setCierre('perdido')}>Rechazó</button>
                    <button type="button" className={sinMas ? 'btn g lg' : 'btn lg'} disabled={ocupado} onClick={() => void hacer({ accion: 'seguimiento', canal: 'whatsapp' }, 'Seguimiento apuntado')}>
                      <Ic n="check" />
                      Hice seguimiento
                    </button>
                    <button type="button" className="btn p lg" style={{ minWidth: 112 }} onClick={() => setCierre('cliente')}>Aceptó</button>
                  </div>
                </div>
                <p className="tn" style={{ fontSize: 12 }}>
                  «Aceptó» pasa el ticket a «Cliente». «Rechazó» pide el motivo y lo cierra. «Hice seguimiento» marca el punto de hoy.
                </p>
              </section>
            )}

            {!abierto && (
              <section className="card" style={seccion}>
                <div className="lbl" style={{ color: 'var(--f-tinta)' }}>Cerrado</div>
                <p className="t2" style={{ fontSize: 14 }}>
                  {t.etapa === 'cliente'
                    ? `Cliente · alta ${numero(t.clienteAlta)} € · ${numero(t.clienteCuota)} €/mes${t.clienteInicio ? ` · desde ${fechaCorta(t.clienteInicio)}` : ''}`
                    : t.etapa === 'perdido'
                      ? `Perdido · ${t.motivoPerdida ? ETIQUETA_MOTIVO[t.motivoPerdida as MotivoNo] ?? t.motivoPerdida : '—'}`
                      : `En pausa hasta el ${t.pausaHasta ? diaCorto(t.pausaHasta) : '—'}`}
                </p>
                {t.etapa === 'cliente' && clienteId != null && (
                  <Link href={`/clientes/${clienteId}`} className="btn p lg" style={{ alignSelf: 'flex-start' }}>
                    <Ic n="euro" />
                    Cliente en Clientes ›
                  </Link>
                )}
              </section>
            )}

            {abierto && (
              <section className="card" style={{ padding: '14px 16px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, position: 'relative' }}>
                <span className="lbl" style={{ marginRight: 6 }}>Mover</span>
                {MOVER_SW[t.etapa as EtapaSw].map((a) => (
                  <button
                    key={a}
                    type="button"
                    className="btn sm"
                    disabled={ocupado}
                    onClick={() => {
                      if (a === 'videollamada_agendada' && t.etapa === 'interesado') return setCambiando(true)
                      void hacer({ accion: 'mover', a }, `Movido a «${INFO_SW[a].etiqueta}»`)
                    }}
                  >
                    {INFO_SW[a].etiqueta}
                  </button>
                ))}
                <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                  <button type="button" className="btn sm x" aria-expanded={menuCerrar} onClick={() => setMenuCerrar((v) => !v)}>Cerrar…</button>
                </span>
                {menuCerrar && (
                  <div className="float" role="menu" style={{ position: 'absolute', right: 12, top: 48, zIndex: 10, padding: 6, width: 200, display: 'flex', flexDirection: 'column' }}>
                    {(
                      [
                        ['cliente', 'Cliente…', 'cs'],
                        ['perdido', 'Perdido…', 'cn'],
                        ['en_pausa', 'En pausa…', 't2'],
                      ] as const
                    ).map(([k, etiqueta, cls]) => (
                      <button key={k} type="button" role="menuitem" className={`vi ${cls}`} style={{ gridTemplateColumns: '1fr' }} onClick={() => { setMenuCerrar(false); setCierre(k) }}>
                        {etiqueta}
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            <section className="card" style={{ overflow: 'clip' }}>
              <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--f-linea)' }}>
                <h3 style={{ fontSize: 14, fontWeight: 600 }}>Informes</h3>
              </div>
              {TIPOS.map(([tipo, etiqueta], i) => {
                const lista = (porTipo.get(tipo) ?? []).sort((a, b) => b.version - a.version)
                const ultimo = lista[0]
                const abiertoRep = abiertos.has(tipo) && !!ultimo
                return (
                  <div key={tipo}>
                    <button
                      type="button"
                      aria-expanded={abiertoRep}
                      onClick={() =>
                        setAbiertos((s) => {
                          const n = new Set(s)
                          if (n.has(tipo)) n.delete(tipo)
                          else n.add(tipo)
                          return n
                        })
                      }
                      style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderBottom: i < TIPOS.length - 1 || abiertoRep ? '1px solid var(--f-linea)' : 0, background: 'none', borderLeft: 0, borderRight: 0, borderTop: 0, width: '100%', color: 'var(--f-tinta)', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}
                    >
                      <Ic n={abiertoRep ? 'down' : 'right'} t="s" className="tn" />
                      <b style={{ fontWeight: 600 }}>{etiqueta}</b>
                      {ultimo ? (
                        <>
                          <span className="mono tn" style={{ fontSize: 12 }}>v{ultimo.version} · {fechaCorta(diaMadrid(ultimo.creadoAt))}</span>
                          <span className="ce" style={{ fontSize: 12, marginLeft: 'auto', display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                            {ultimo.creadoPor.startsWith('claude') ? (
                              <>
                                <Ic n="spark" t="s" />
                                Por Claude
                              </>
                            ) : (
                              'Tu versión'
                            )}
                          </span>
                        </>
                      ) : (
                        <span className="tn" style={{ fontSize: 12 }}>Todavía ninguno. Los escribe Claude.</span>
                      )}
                    </button>
                    {abiertoRep && (
                      <div className="t2" style={{ padding: '12px 16px 14px 40px', fontSize: 13, lineHeight: 1.55, borderBottom: i < TIPOS.length - 1 ? '1px solid var(--f-linea)' : 0, whiteSpace: 'pre-wrap' }}>
                        {ultimo.contenido}
                        {lista.length > 1 && (
                          <div className="mono tn" style={{ fontSize: 12, marginTop: 8 }}>
                            {lista.length - 1} {lista.length === 2 ? 'versión anterior' : 'versiones anteriores'}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </section>
          </div>

          <aside style={{ flex: '1 1 300px', maxWidth: 340, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }} className="max-md:!max-w-none">
            <Timeline eventos={eventos} quedaste={quedaste} />
            {tareas.length > 0 && (
              <section className="card" style={{ overflow: 'clip' }}>
                <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--f-linea)' }}>
                  <h3 style={{ fontSize: 14, fontWeight: 600 }}>Tareas de Claude</h3>
                </div>
                {tareas.map((ta, i) => (
                  <div key={i} style={{ padding: '10px 14px', fontSize: 13, borderTop: i ? '1px solid var(--f-linea)' : 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{ta.tipo}</span>
                      <span className={ta.estado === 'hecho' ? 'chip si' : ta.estado === 'error' ? 'chip no' : 'chip'}>
                        {ta.estado === 'hecho' ? 'Hecho' : ta.estado === 'error' ? 'Error' : ta.estado === 'en_curso' ? 'En curso' : 'Pendiente'}
                      </span>
                    </div>
                    <div className="mono tn" style={{ fontSize: 11 }}>
                      {fechaCorta(diaMadrid(ta.creadoAt))} · {ta.intentos} {ta.intentos === 1 ? 'intento' : 'intentos'}
                    </div>
                    {ta.error && <div className="cn" style={{ fontSize: 12, marginTop: 2 }}>{ta.error}</div>}
                  </div>
                ))}
              </section>
            )}
          </aside>
        </div>
      </div>

      {cierre && (
        <DialogoCierre
          tipo={cierre}
          nombre={t.nombre}
          ticketId={t.id}
          version={t.version}
          ofertaAlta={t.ofertaAlta}
          ofertaCuota={t.ofertaCuota}
          onCerrar={() => setCierre(null)}
          onHecho={() => {
            setCierre(null)
            recargar()
          }}
        />
      )}
    </main>
  )
}
