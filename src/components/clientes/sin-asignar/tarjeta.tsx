'use client'

/**
 * Tarjeta de un pago sin asignar (lienzo «SinAsignar»): a la izquierda lo que
 * envió Stripe; a la derecha «¿De quién es?» con los candidatos, la búsqueda
 * de otro lead y «Crear cliente sin lead». Tras vincular, aviso con «Deshacer»
 * durante 8 s.
 */

import { useEffect, useId, useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Ic } from '@/components/v2/ic'
import { accionBuscarLeads, accionDeshacer, accionSinLead, accionVincular } from '@/app/(clientes)/clientes/sin-asignar/acciones'
import type { DetalleLead } from '@/lib/clientes/area-cobros'
import { avisarCambio } from '../cobros/cliente'
import { ToastDeshacer } from './toast-deshacer'

export type Candidato = { leadKey: string; titulo: string; sub: string; razon: string; destacado: boolean }
type Dato = { k: string; v: string; mono?: boolean; nota?: string }

export function TarjetaSinAsignar({
  clienteId,
  importe,
  fecha,
  datos,
  quien,
  candidatos,
}: {
  clienteId: number
  importe: string
  fecha: string
  datos: Dato[]
  quien: string
  candidatos: Candidato[]
}) {
  const [pendiente, empezar] = useTransition()
  const [ocupado, setOcupado] = useState<string | null>(null)

  const deshacer = (aviso: string) => {
    void accionDeshacer(clienteId).then((r) => {
      if (r.ok) {
        toast.success(aviso)
        avisarCambio()
      } else toast.error(r.error)
    })
  }

  const vincular = (leadKey: string, negocio: string) => {
    setOcupado(leadKey)
    empezar(async () => {
      const r = await accionVincular(clienteId, leadKey)
      setOcupado(null)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      avisarCambio()
      toast.custom(
        (id) => (
          <ToastDeshacer id={id} onDeshacer={() => deshacer('Vínculo deshecho: el pago vuelve a «Sin asignar»')}>
            Vinculado a <b style={{ fontWeight: 600 }}>{negocio}</b>
            {r.ticket && ' · ticket movido a Cliente'}
          </ToastDeshacer>
        ),
        { duration: Infinity },
      )
    })
  }

  const sinLead = () => {
    setOcupado('__sin_lead')
    empezar(async () => {
      const r = await accionSinLead(clienteId)
      setOcupado(null)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      avisarCambio()
      toast.custom(
        (id) => (
          <ToastDeshacer id={id} onDeshacer={() => deshacer('Hecho: el pago vuelve a «Sin asignar»')}>
            <b style={{ fontWeight: 600 }}>{quien}</b> es cliente sin lead
          </ToastDeshacer>
        ),
        { duration: Infinity },
      )
    })
  }

  return (
    <section className="card" style={{ display: 'flex', flexWrap: 'wrap' }} aria-label={`Pago de ${quien}`}>
      <div className="sa-izq">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="lbl" style={{ color: 'var(--f-tinta)' }}>Lo que envió Stripe</span>
          <span className="src" style={{ marginLeft: 'auto' }}>Stripe</span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 10px' }}>
          <span className="mono" style={{ fontSize: 26, fontWeight: 500 }}>{importe}</span>
          <span className="mono tn" style={{ fontSize: 12 }}>{fecha}</span>
        </div>
        <dl className="kv" style={{ margin: 0, gridTemplateColumns: '96px minmax(0, 1fr)' }}>
          {datos.map((d) => (
            <div key={d.k} style={{ display: 'contents' }}>
              <dt>{d.k}</dt>
              <dd className={d.mono ? 'mono' : undefined} style={{ overflowWrap: 'anywhere' }}>
                {d.v}
                {d.nota && <span className="tn" style={{ fontSize: 12 }}> · {d.nota}</span>}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="sa-der">
        <span className="lbl" style={{ color: 'var(--f-tinta)' }}>¿De quién es?</span>
        {candidatos.length > 0 ? (
          <ol className="sug">
            {candidatos.map((c) => (
              <li key={c.leadKey}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
                    {c.titulo} <span className="mono tn" style={{ fontWeight: 400, fontSize: 12 }}>{c.sub}</span>
                  </div>
                  <div className="razon" style={{ color: c.destacado ? 'var(--f-tinta-2)' : 'var(--f-tenue)' }}>{c.razon}</div>
                </div>
                <button
                  type="button"
                  className={`btn${c.destacado ? ' p' : ''}`}
                  disabled={pendiente}
                  aria-busy={ocupado === c.leadKey || undefined}
                  onClick={() => vincular(c.leadKey, c.titulo)}
                >
                  <Ic n="link" t="s" />
                  Vincular
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="tn" style={{ fontSize: 13 }}>No hay ningún lead parecido. Búscalo por nombre o teléfono.</p>
        )}
        <Buscador deshabilitado={pendiente} onVincular={vincular}>
          <button type="button" className="btn" disabled={pendiente} aria-busy={ocupado === '__sin_lead' || undefined} onClick={sinLead}>
            <Ic n="plus" t="s" />
            Crear cliente sin lead
          </button>
        </Buscador>
      </div>
    </section>
  )
}

/** «Buscar otro lead…»: busca por nombre o teléfono mientras se escribe (300 ms). */
function Buscador({
  deshabilitado,
  onVincular,
  children,
}: {
  deshabilitado: boolean
  onVincular: (leadKey: string, negocio: string) => void
  children: React.ReactNode
}) {
  const [texto, setTexto] = useState('')
  const [resultados, setResultados] = useState<DetalleLead[] | null>(null)
  const [buscando, setBuscando] = useState(false)
  const ultimo = useRef(0)
  const id = useId()

  useEffect(() => {
    const q = texto.trim()
    if (q.length < 2) return
    const n = ++ultimo.current
    const t = window.setTimeout(() => {
      setBuscando(true)
      void accionBuscarLeads(q).then((r) => {
        if (n !== ultimo.current) return
        setResultados(r)
        setBuscando(false)
      })
    }, 300)
    return () => window.clearTimeout(t)
  }, [texto])

  const cambiar = (v: string) => {
    setTexto(v)
    if (v.trim().length < 2) {
      ultimo.current++
      setResultados(null)
      setBuscando(false)
    }
  }

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Ic n="search" t="s" className="tn" style={{ position: 'absolute', left: 10, top: 10, pointerEvents: 'none' }} />
          <input
            className="inp"
            type="search"
            placeholder="Buscar otro lead…"
            aria-label="Buscar otro lead por nombre o teléfono"
            aria-controls={resultados ? id : undefined}
            value={texto}
            onChange={(e) => cambiar(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && cambiar('')}
            autoComplete="off"
            enterKeyHint="search"
            style={{ paddingLeft: 32 }}
          />
        </div>
        {children}
      </div>
      {texto.trim().length >= 2 && (
        <div id={id} aria-live="polite" aria-busy={buscando || undefined}>
          {resultados && resultados.length > 0 ? (
            <ul className="sug">
              {resultados.map((l) => (
                <li key={l.leadKey}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
                      {l.titulo ?? l.leadKey}{' '}
                      <span className="mono tn" style={{ fontWeight: 400, fontSize: 12 }}>
                        {[l.ciudad, l.ticketId ? `ticket #${l.ticketId}` : 'sin ticket'].filter(Boolean).join(' · ')}
                      </span>
                    </div>
                    {l.telefono && <div className="razon mono tn">{l.telefono}</div>}
                  </div>
                  <button type="button" className="btn" disabled={deshabilitado} onClick={() => onVincular(l.leadKey, l.titulo ?? l.leadKey)}>
                    <Ic n="link" t="s" />
                    Vincular
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="tn" style={{ fontSize: 13 }}>{buscando || !resultados ? 'Buscando…' : 'Ningún lead con ese nombre o teléfono.'}</p>
          )}
        </div>
      )}
    </>
  )
}
