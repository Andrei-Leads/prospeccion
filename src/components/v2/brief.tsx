'use client'

/**
 * Brief antes de llamar (lienzo «Brief», variante A: siempre abierto).
 * Seis campos de `briefs`; «Editar» los cambia a mano y «Pedir resumen a
 * Claude» copia `/resumir-lead <lead_key>` para pegarlo en Claude Code.
 */

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Ic } from './ic'
import { CAMPOS_BRIEF, type CampoBrief } from '@/lib/campos-brief'
import type { Brief, TicketLead } from '@/lib/ficha-v2'

export function BriefLead({
  leadKey,
  nombre,
  ciudad,
  conWeb,
  ticket,
  brief,
  proximo,
}: {
  leadKey: string
  nombre: string
  ciudad: string | null
  conWeb: boolean
  ticket: TicketLead | null
  brief: Brief | null
  /** Próximo paso: el del ticket o, sin ticket, el de la cola. */
  proximo: { texto: string; tono: 'si' | 'no' | 'ojo' } | null
}) {
  const router = useRouter()
  const [editando, setEditando] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [valores, setValores] = useState<Record<CampoBrief, string>>(() =>
    Object.fromEntries(CAMPOS_BRIEF.map(([k]) => [k, brief?.[k] ?? ''])) as Record<CampoBrief, string>,
  )

  async function guardar() {
    setGuardando(true)
    try {
      const r = await fetch(`/api/brief/${encodeURIComponent(leadKey)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(valores),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) {
        toast.error(d.error ?? 'No se ha podido guardar.')
        return
      }
      setEditando(false)
      router.refresh()
    } catch {
      toast.error('No hay conexión con el servidor.')
    } finally {
      setGuardando(false)
    }
  }

  function pedirResumen() {
    navigator.clipboard
      ?.writeText(`/resumir-lead ${leadKey}`)
      .then(() => toast.success('Copiado: pégalo en Claude Code'))
      .catch(() => toast.error('No se ha podido copiar.'))
  }

  const dias = ticket
    ? ticket.diasEtapa === 0
      ? 'hoy en esta etapa'
      : `${ticket.diasEtapa} ${ticket.diasEtapa === 1 ? 'día' : 'días'} en esta etapa`
    : null
  const vacio = !brief || CAMPOS_BRIEF.every(([k]) => !brief[k])

  return (
    <section
      aria-label="Brief antes de llamar"
      style={{ background: 'var(--f-panel)', border: '1px solid var(--f-linea)', borderRadius: 8, overflow: 'clip' }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 12px', padding: '14px 16px', borderBottom: '1px solid var(--f-linea)' }}>
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>{nombre}</h2>
        {ciudad && <span className="tn" style={{ fontSize: 13 }}>{ciudad}</span>}
        <span className={conWeb ? 'chip en' : 'chip'}>{conWeb ? 'Con web' : 'Sin web'}</span>
        {ticket && <span className="chip solid" style={{ color: 'var(--f-tinta)' }}>{ticket.etiqueta}</span>}
        {dias && <span className="mono tn" style={{ fontSize: 12 }}>{dias}</span>}
        {proximo && (
          <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <span className={`dot ${proximo.tono}`} />
            Próximo: <b style={{ fontWeight: 600 }}>{proximo.texto}</b>
          </span>
        )}
      </div>

      {ticket && (
        <div style={{ display: 'flex', gap: 3, padding: '10px 16px 0' }} aria-label="Progreso de etapas">
          {ticket.pasos.map((s) => (
            <div
              key={s.etiqueta}
              title={
                s.estado === 'falta'
                  ? s.etiqueta
                  : `${s.etiqueta} · ${s.dias ?? 0} días${s.estado === 'ahora' ? ' (ahora)' : ''}`
              }
              style={{ flex: 1, minWidth: 0 }}
            >
              <div
                style={{
                  height: 4,
                  borderRadius: 2,
                  background: s.estado === 'hecho' ? 'var(--f-tinta-3)' : s.estado === 'ahora' ? 'var(--f-tinta)' : 'var(--f-linea-2)',
                  outline: s.estado === 'ahora' ? '1px solid var(--f-tinta-3)' : 'none',
                  outlineOffset: 1,
                }}
              />
              <div className="mono ell" style={{ fontSize: 10, marginTop: 4, color: s.estado === 'ahora' ? 'var(--f-tinta)' : 'var(--f-tenue)' }}>
                {s.etiqueta}
              </div>
            </div>
          ))}
        </div>
      )}

      {editando ? (
        <div style={{ padding: '10px 16px', display: 'grid', gridTemplateColumns: '104px minmax(0, 1fr)', gap: '6px 0', alignItems: 'center' }}>
          {CAMPOS_BRIEF.map(([k, etiqueta]) => (
            <label key={k} style={{ display: 'contents' }}>
              <span className="lbl" style={{ color: k === 'no_hacer' ? 'var(--f-no)' : undefined }}>{etiqueta}</span>
              <input
                className="inp"
                maxLength={300}
                value={valores[k]}
                onChange={(e) => setValores((v) => ({ ...v, [k]: e.target.value }))}
              />
            </label>
          ))}
        </div>
      ) : vacio ? (
        <p className="tn" style={{ padding: '18px 16px', fontSize: 14 }}>Aún no hay resumen. Se rellena con tus notas de voz.</p>
      ) : (
        <dl style={{ margin: 0, padding: '8px 16px 4px', display: 'grid', gridTemplateColumns: '104px minmax(0, 1fr)', fontSize: 14 }}>
          {CAMPOS_BRIEF.map(([k, etiqueta]) => (
            <div key={k} style={{ display: 'contents' }}>
              <dt className="lbl" style={{ padding: '8px 0', borderBottom: '1px solid var(--f-linea)', color: k === 'no_hacer' ? 'var(--f-no)' : 'var(--f-tenue)' }}>
                {etiqueta}
              </dt>
              <dd style={{ margin: 0, padding: '7px 0', borderBottom: '1px solid var(--f-linea)', color: brief?.[k] ? 'var(--f-tinta)' : 'var(--f-tenue)' }}>
                {brief?.[k] || '—'}
              </dd>
            </div>
          ))}
        </dl>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '8px 12px 10px 16px', background: 'var(--f-barra)', borderTop: '1px solid var(--f-linea)' }}>
        {brief && (
          <span className="mono tn" style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Ic n="spark" t="s" className="ce" />
            {brief.pie}
          </span>
        )}
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
          {editando ? (
            <>
              <button type="button" className="btn g sm" onClick={() => setEditando(false)}>
                Cancelar
              </button>
              <button type="button" className="btn p sm" disabled={guardando} onClick={guardar}>
                {guardando ? 'Guardando…' : 'Guardar'}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn g sm" onClick={() => setEditando(true)}>
                <Ic n="pencil" t="s" />
                Editar
              </button>
              <button type="button" className="btn sm" onClick={pedirResumen}>
                <Ic n="copy" t="s" />
                Pedir resumen a Claude
              </button>
            </>
          )}
        </span>
      </div>
    </section>
  )
}
