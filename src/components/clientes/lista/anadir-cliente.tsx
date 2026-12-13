'use client'

/**
 * «Añadir cliente» (lienzo «ClientesLista», anadir=true): cliente que paga
 * fuera de Stripe. Buscador de leads del CRM (o «Crear … sin lead»), plan,
 * cuota (o importe, en el pago único), fecha de alta, dominio y forma de pago.
 * Guarda con `crearClienteManual` (acción `accionAltaManual`).
 */

import { useRouter } from 'next/navigation'
import { useEffect, useId, useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Ic } from '@/components/v2/ic'
import { diaMadrid } from '@/lib/clientes/dinero'
import type { LeadEncontrado, FormaPago } from '@/lib/clientes/ficha'
import { accionAltaManual, accionBuscarLeads } from '@/app/(clientes)/clientes/lista/acciones'
import { Dialogo } from './piezas'
import { telefonoVisible } from './formato'

const PLANES = [
  { t: 'Web + mantenimiento', recurrente: true, importe: '19,00' },
  { t: 'Web por recomendación', recurrente: false, importe: '100,00' },
] as const
const FORMAS: FormaPago[] = ['Transferencia', 'Efectivo', 'Otro']

/** «19,00» / «19.5» / «1.234,50» → número; null si no es válido. */
export function leerImporte(t: string): number | null {
  const s = t.trim().replace(/\s|€/g, '')
  if (!s) return null
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s)
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null
}

export function AnadirCliente({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  return (
    <Dialogo
      abierto={abierto}
      onCerrar={onCerrar}
      titulo="Añadir cliente"
      etiqueta={<span className="src">Sin Stripe</span>}
      descripcion="Para clientes que pagan fuera de Stripe. Los de Stripe se crean solos al pagar."
    >
      {abierto && <Formulario onCerrar={onCerrar} />}
    </Dialogo>
  )
}

function Formulario({ onCerrar }: { onCerrar: () => void }) {
  const router = useRouter()
  const [texto, setTexto] = useState('')
  const [lead, setLead] = useState<LeadEncontrado | null>(null)
  const [sinLead, setSinLead] = useState(false)
  const [encontrados, setEncontrados] = useState<LeadEncontrado[]>([])
  const [verSugs, setVerSugs] = useState(false)
  const [foco, setFoco] = useState(0)
  const [plan, setPlan] = useState(0)
  const [importe, setImporte] = useState<string>(PLANES[0].importe)
  const [alta, setAlta] = useState(diaMadrid())
  const [dominio, setDominio] = useState('')
  const [forma, setForma] = useState<FormaPago>('Transferencia')
  const [errores, setErrores] = useState<{ nombre?: string; importe?: string }>({})
  const [guardando, empezar] = useTransition()
  const pedido = useRef(0)
  const idLista = useId()
  const p = PLANES[plan]

  useEffect(() => {
    const q = texto.trim()
    if (lead || q.length < 2) return
    const n = ++pedido.current
    const t = window.setTimeout(async () => {
      const r = await accionBuscarLeads(q)
      if (n === pedido.current) {
        setEncontrados(r)
        setFoco(0)
      }
    }, 180)
    return () => window.clearTimeout(t)
  }, [texto, lead])

  // Lo encontrado solo vale mientras haya texto que buscar (si no, nada).
  const sugs = !lead && texto.trim().length >= 2 ? encontrados : []
  const opciones: ({ tipo: 'lead'; l: LeadEncontrado } | { tipo: 'nuevo' })[] = [
    ...sugs.map((l) => ({ tipo: 'lead' as const, l })),
    ...(texto.trim().length >= 2 ? [{ tipo: 'nuevo' as const }] : []),
  ]
  const mostrarSugs = verSugs && !lead && !sinLead && opciones.length > 0

  function elegir(i: number) {
    const o = opciones[i]
    if (!o) return
    if (o.tipo === 'lead') {
      setLead(o.l)
      setTexto(o.l.titulo)
    } else setSinLead(true)
    setVerSugs(false)
    setErrores((e) => ({ ...e, nombre: undefined }))
  }

  function teclaBuscar(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!mostrarSugs) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setFoco((f) => (f + (e.key === 'ArrowDown' ? 1 : opciones.length - 1)) % opciones.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      elegir(foco)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      setVerSugs(false)
    }
  }

  function guardar(e: React.FormEvent) {
    e.preventDefault()
    const nombre = texto.trim()
    const n = leerImporte(importe)
    const err: typeof errores = {}
    if (!nombre) err.nombre = 'Escribe el nombre del negocio o elige un lead.'
    if (n == null) err.importe = p.recurrente ? 'Escribe una cuota mayor que 0.' : 'Escribe un importe mayor que 0.'
    setErrores(err)
    if (err.nombre || err.importe) return
    empezar(async () => {
      const r = await accionAltaManual({
        nombre: lead ? lead.titulo : nombre,
        leadKey: lead?.leadKey ?? null,
        planNombre: p.t,
        cuota: p.recurrente ? n : null,
        importeUnico: p.recurrente ? null : n,
        alta,
        webDominio: dominio.trim() || null,
        formaPago: forma,
      })
      if (r.ok) {
        toast.success(`${lead ? lead.titulo : nombre} añadido`, {
          action: { label: 'Abrir', onClick: () => router.push(`/clientes/${r.id}`) },
        })
        window.dispatchEvent(new Event('clientes-cambio'))
        onCerrar()
      } else toast.error(r.error)
    })
  }

  const meta = (l: LeadEncontrado) =>
    [l.ciudad, l.nicho, l.ticketId ? `ticket #${l.ticketId}` : null, telefonoVisible(l.telefono)].filter(Boolean).join(' · ')

  return (
    <form onSubmit={guardar} style={{ display: 'contents' }} noValidate>
      <div className="fld">
        <label htmlFor={`${idLista}-n`}>Negocio o lead del CRM</label>
        <div style={{ position: 'relative' }}>
          <Ic n="search" t="s" className="tn" style={{ position: 'absolute', left: 10, top: 10, pointerEvents: 'none' }} />
          <input
            id={`${idLista}-n`}
            className={`inp${errores.nombre ? ' err' : ''}`}
            value={texto}
            role="combobox"
            aria-expanded={mostrarSugs}
            aria-controls={idLista}
            aria-autocomplete="list"
            aria-activedescendant={mostrarSugs ? `${idLista}-${foco}` : undefined}
            aria-invalid={Boolean(errores.nombre)}
            autoComplete="off"
            placeholder="Busca un lead o escribe el nombre"
            style={{ paddingLeft: 32, paddingRight: lead || sinLead ? 34 : undefined }}
            onChange={(e) => {
              setTexto(e.target.value)
              setLead(null)
              setSinLead(false)
              setVerSugs(true)
            }}
            onFocus={() => setVerSugs(true)}
            onBlur={() => window.setTimeout(() => setVerSugs(false), 120)}
            onKeyDown={teclaBuscar}
            autoFocus
          />
          {(lead || sinLead) && (
            <button
              type="button"
              className="btn g ico sm"
              aria-label="Cambiar de negocio"
              style={{ position: 'absolute', right: 4, top: 4 }}
              onClick={() => {
                setLead(null)
                setSinLead(false)
                setVerSugs(true)
              }}
            >
              <Ic n="x" t="s" />
            </button>
          )}
          {mostrarSugs && (
            <div id={idLista} role="listbox" aria-label="Leads del CRM" className="float cl-sug">
              {opciones.map((o, i) =>
                o.tipo === 'lead' ? (
                  <div
                    key={o.l.leadKey}
                    id={`${idLista}-${i}`}
                    role="option"
                    aria-selected={foco === i}
                    className={`mi${foco === i ? ' foc' : ''}`}
                    style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}
                    onMouseEnter={() => setFoco(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => elegir(i)}
                  >
                    <span style={{ fontWeight: 600, display: 'flex', gap: 8, alignItems: 'baseline', maxWidth: '100%' }}>
                      <span className="ell">{o.l.titulo}</span>
                      {o.l.yaCliente && <span className="src">Ya es cliente</span>}
                    </span>
                    <span className="mono tn ell" style={{ fontSize: 11, maxWidth: '100%' }}>{meta(o.l)}</span>
                  </div>
                ) : (
                  <div
                    key="nuevo"
                    id={`${idLista}-${i}`}
                    role="option"
                    aria-selected={foco === i}
                    className={`mi${foco === i ? ' foc' : ''}`}
                    style={{ color: 'var(--f-tinta-2)' }}
                    onMouseEnter={() => setFoco(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => elegir(i)}
                  >
                    <Ic n="plus" t="s" />
                    <span className="ell">Crear «{texto.trim()}» sin lead</span>
                  </div>
                ),
              )}
            </div>
          )}
        </div>
        {lead && <span className="mono tn" style={{ fontSize: 11 }}>{meta(lead) || 'Lead del CRM'}</span>}
        {sinLead && <span className="mono tn" style={{ fontSize: 11 }}>Sin lead del CRM: podrás vincularlo después.</span>}
        {errores.nombre && <span className="cl-err">{errores.nombre}</span>}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 12 }}>
        <label className="fld">
          Plan
          <select
            className="inp"
            style={{ height: 36 }}
            value={plan}
            onChange={(e) => {
              const i = Number(e.target.value)
              setPlan(i)
              setImporte(PLANES[i].importe)
            }}
          >
            {PLANES.map((x, i) => (
              <option key={x.t} value={i}>{x.t}</option>
            ))}
          </select>
        </label>
        <label className="fld">
          {p.recurrente ? 'Cuota (€/mes, IVA incl.)' : 'Importe pagado (€, IVA incl.)'}
          <input
            className={`inp mono${errores.importe ? ' err' : ''}`}
            value={importe}
            inputMode="decimal"
            aria-invalid={Boolean(errores.importe)}
            onChange={(e) => {
              setImporte(e.target.value)
              setErrores((x) => ({ ...x, importe: undefined }))
            }}
          />
          {errores.importe && <span className="cl-err">{errores.importe}</span>}
        </label>
        <label className="fld">
          Fecha de alta
          <input className="inp mono" type="date" value={alta} max={diaMadrid()} onChange={(e) => setAlta(e.target.value)} required />
        </label>
        <label className="fld">
          Dominio de la web
          <input className="inp mono" value={dominio} placeholder="negocio.es" onChange={(e) => setDominio(e.target.value)} autoComplete="off" spellCheck={false} />
        </label>
      </div>

      <div className="fld">
        <span id={`${idLista}-fp`}>Forma de pago</span>
        <div className="seg" role="radiogroup" aria-labelledby={`${idLista}-fp`} style={{ alignSelf: 'flex-start' }}>
          {FORMAS.map((f) => (
            <button key={f} type="button" role="radio" aria-checked={forma === f} className={forma === f ? 'on' : ''} onClick={() => setForma(f)}>
              {f}
            </button>
          ))}
        </div>
      </div>

      <p className="tn" style={{ fontSize: 12 }}>
        {p.recurrente
          ? 'Los cobros de este cliente se apuntan a mano en su ficha. Si un día paga por Stripe, se enlazará solo.'
          : 'El pago se apunta como cobrado el día del alta. Sin cuota mensual.'}
      </p>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" className="btn lg" onClick={onCerrar}>Cancelar</button>
        <button type="submit" className="btn p lg" disabled={guardando} aria-busy={guardando || undefined}>
          {guardando ? 'Añadiendo…' : 'Añadir cliente'}
        </button>
      </div>
    </form>
  )
}
