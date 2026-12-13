'use client'

/**
 * Diálogos de cierre de un ticket Sin web (lienzo «Dialogos»): Perdido,
 * En pausa y Cliente. Llaman a `cerrar_ticket_sin_web` por la API. Al cerrar
 * como cliente, la API crea además su cliente «Sin Stripe» en «Clientes» si
 * aún no tiene uno (fase 4); si eso falla, llega un `aviso` y se enseña.
 */

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Ic } from './ic'
import { MOTIVOS_NO, sumarDias, type MotivoNo } from '@/lib/sin-web'

export type TipoCierre = 'perdido' | 'en_pausa' | 'cliente'

const ISO = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' })
const hoy = () => ISO.format(new Date())
function masMeses(n: number): string {
  const d = new Date(`${hoy()}T12:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() + n)
  return d.toISOString().slice(0, 10)
}

const fl: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--f-tenue)' }

export function DialogoCierre({
  tipo,
  nombre,
  ticketId,
  version,
  ofertaAlta,
  ofertaCuota,
  onCerrar,
  onHecho,
}: {
  tipo: TipoCierre
  nombre: string
  ticketId: number
  version: number
  ofertaAlta?: number | null
  ofertaCuota?: number | null
  onCerrar: () => void
  onHecho: () => void
}) {
  const [motivo, setMotivo] = useState<MotivoNo | null>(null)
  const [nota, setNota] = useState('')
  const [pausa, setPausa] = useState(masMeses(1))
  const [alta, setAlta] = useState(String(ofertaAlta ?? 0))
  const [cuota, setCuota] = useState(String(ofertaCuota ?? 20))
  const [inicio, setInicio] = useState(hoy())
  const [enviando, setEnviando] = useState(false)
  const fechaPausa = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onCerrar])

  const valido = tipo === 'perdido' ? motivo !== null : tipo === 'en_pausa' ? pausa > hoy() : true

  async function confirmar() {
    if (!valido || enviando) return
    setEnviando(true)
    try {
      const r = await fetch(`/api/tickets/${ticketId}/sin-web`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'cerrar', version, a: tipo, motivo, nota, pausaHasta: pausa, alta, cuota, inicio }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) {
        toast.error(d.error ?? 'No se ha podido cerrar.')
        return
      }
      toast.success(tipo === 'cliente' ? 'Cerrado como cliente' : tipo === 'perdido' ? 'Cerrado como perdido' : 'Puesto en pausa')
      // El ticket ya está cerrado; solo falló crear el cliente en «Clientes».
      if (typeof d.aviso === 'string') toast.warning(d.aviso)
      onHecho()
    } catch {
      toast.error('No hay conexión con el servidor.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="scrim" style={{ position: 'fixed', inset: 0, zIndex: 70, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '120px 16px 16px' }} onClick={onCerrar}>
      <div
        role="alertdialog"
        aria-labelledby="dlg-titulo"
        className="float"
        onClick={(e) => e.stopPropagation()}
        style={{ width: 560, maxWidth: '100%', padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        {tipo === 'perdido' && (
          <>
            <h2 id="dlg-titulo" style={{ fontSize: 18, fontWeight: 600 }}>¿Cerrar como «Perdido»?</h2>
            <p className="t2" style={{ fontSize: 14 }}>
              {nombre} sale del tablero. Se puede volver a llamar más adelante, salvo que elijas «No quiere que le contactemos».
            </p>
            <div style={fl}>
              <span>
                Por qué dice que no <span className="cn">(obligatorio)</span>
              </span>
              <div role="radiogroup" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {MOTIVOS_NO.map(([k, etiqueta]) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={motivo === k}
                    className={motivo === k ? 'pill on' : 'pill'}
                    onClick={() => setMotivo(k)}
                    style={{ height: 32, ...(k === 'no_contactar' && motivo !== k ? { color: 'var(--f-no)', borderColor: 'var(--f-no-linea)' } : {}) }}
                  >
                    {etiqueta}
                  </button>
                ))}
              </div>
            </div>
            <label style={fl}>
              Nota (opcional)
              <textarea className="inp" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} />
            </label>
          </>
        )}
        {tipo === 'en_pausa' && (
          <>
            <h2 id="dlg-titulo" style={{ fontSize: 18, fontWeight: 600 }}>¿Poner «En pausa»?</h2>
            <p className="t2" style={{ fontSize: 14 }}>{nombre} sale del tablero y vuelve a «Hoy» el día que elijas.</p>
            <label style={fl}>
              <span>
                Volver a contactar el… <span className="cn">(obligatorio)</span>
              </span>
              <input ref={fechaPausa} type="date" className="inp mono" min={sumarDias(hoy(), 1)} value={pausa} onChange={(e) => setPausa(e.target.value)} style={{ height: 40, fontSize: 15 }} />
            </label>
            <div style={{ display: 'flex', gap: 4 }}>
              <button type="button" className={pausa === masMeses(1) ? 'pill on' : 'pill'} onClick={() => setPausa(masMeses(1))}>+1 mes</button>
              <button type="button" className={pausa === masMeses(3) ? 'pill on' : 'pill'} onClick={() => setPausa(masMeses(3))}>+3 meses</button>
              <button type="button" className={pausa !== masMeses(1) && pausa !== masMeses(3) ? 'pill on' : 'pill'} onClick={() => {
                  try {
                    fechaPausa.current?.showPicker?.()
                  } catch {
                    fechaPausa.current?.focus()
                  }
                }}>Elegir…</button>
            </div>
            <label style={fl}>
              Nota (opcional)
              <textarea className="inp" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} />
            </label>
          </>
        )}
        {tipo === 'cliente' && (
          <>
            <h2 id="dlg-titulo" style={{ fontSize: 18, fontWeight: 600 }}>¿Cerrar como cliente?</h2>
            <p className="t2" style={{ fontSize: 14 }}>
              {nombre} pasa a «Cerrados · Cliente». Cuenta en «Números» este mes y se crea en «Clientes» como «Sin Stripe» si no ha llegado ningún pago.
            </p>
            <p className="t2" style={{ fontSize: 14, display: 'flex', gap: 8, alignItems: 'center' }}>
              <Ic n="link" t="s" className="tn" />
              Si paga por Stripe, se enlazará solo.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
              <label style={fl}>
                Alta (€)
                <input className="inp mono" inputMode="decimal" value={alta} onChange={(e) => setAlta(e.target.value)} style={{ height: 40, fontSize: 15 }} />
              </label>
              <label style={fl}>
                Cuota (€/mes)
                <input className="inp mono" inputMode="decimal" value={cuota} onChange={(e) => setCuota(e.target.value)} style={{ height: 40, fontSize: 15 }} />
              </label>
              <label style={fl}>
                Fecha de inicio
                <input type="date" className="inp mono" value={inicio} onChange={(e) => setInicio(e.target.value)} style={{ height: 40, fontSize: 15 }} />
              </label>
            </div>
            <label style={fl}>
              Motivo (opcional)
              <textarea className="inp" rows={2} placeholder="Qué le convenció…" value={nota} onChange={(e) => setNota(e.target.value)} />
            </label>
          </>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn lg" onClick={onCerrar}>Cancelar</button>
          {tipo === 'perdido' && (
            <button type="button" className="btn d lg" disabled={!valido || enviando} onClick={confirmar}>Cerrar como perdido</button>
          )}
          {tipo === 'en_pausa' && (
            <button type="button" className="btn p lg" disabled={!valido || enviando} onClick={confirmar}>
              <Ic n="pause" />
              Poner en pausa
            </button>
          )}
          {tipo === 'cliente' && (
            <button type="button" className="btn lg" disabled={enviando} onClick={confirmar} style={{ background: 'var(--f-si)', color: 'var(--f-lienzo)', borderColor: 'var(--f-si)' }}>
              <Ic n="check" />
              Cerrar como cliente
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
