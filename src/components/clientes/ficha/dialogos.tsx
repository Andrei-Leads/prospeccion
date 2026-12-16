'use client'

/**
 * Diálogos de la ficha de un cliente manual («Registrar cobro», «Dar de baja
 * a mano») y el formulario de la tarjeta «Web» (dominio, URL, repositorio y
 * dominio del cliente, con `guardarWeb`).
 */

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { diaMadrid, euros } from '@/lib/clientes/dinero'
import type { ClienteDetalle } from '@/lib/clientes/consultas'
import { Dialogo } from '../lista/piezas'
import { leerImporte } from '../lista/anadir-cliente'
import { accionDarDeBaja, accionGuardarWeb, accionRegistrarCobro } from '@/app/(clientes)/clientes/[id]/acciones'

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** «Cuota dic 2026» para el día dado. */
function conceptoCuota(dia: string): string {
  const [a, m] = dia.split('-').map(Number)
  return `Cuota ${MESES[m - 1]} ${a}`
}

export function DialogoCobro({ abierto, onCerrar, c }: { abierto: boolean; onCerrar: () => void; c: ClienteDetalle }) {
  return (
    <Dialogo
      abierto={abierto}
      onCerrar={onCerrar}
      titulo="Registrar cobro"
      etiqueta={<span className="src">Sin Stripe</span>}
      descripcion={`Un pago de ${c.nombre} por transferencia, en efectivo u otra forma. Saldrá en «Cobros» y en las facturas pendientes.`}
      ancho={480}
    >
      {abierto && <FormCobro c={c} onCerrar={onCerrar} />}
    </Dialogo>
  )
}

function FormCobro({ c, onCerrar }: { c: ClienteDetalle; onCerrar: () => void }) {
  const hoy = diaMadrid()
  const [importe, setImporte] = useState(c.cuota != null ? euros(c.cuota).replace(/\s€$/, '') : '')
  const [fecha, setFecha] = useState(hoy)
  const [concepto, setConcepto] = useState(c.cuota != null ? conceptoCuota(hoy) : (c.planNombre ?? ''))
  const [tocado, setTocado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pendiente, empezar] = useTransition()

  function enviar(e: React.FormEvent) {
    e.preventDefault()
    const n = leerImporte(importe)
    if (n == null) {
      setError('Escribe un importe mayor que 0.')
      return
    }
    empezar(async () => {
      const r = await accionRegistrarCobro(c.id, { importe: n, fecha, concepto })
      if (r.ok) {
        toast.success(`Cobro de ${euros(n)} apuntado`)
        window.dispatchEvent(new Event('clientes-cambio'))
        onCerrar()
      } else toast.error(r.error)
    })
  }

  return (
    <form onSubmit={enviar} style={{ display: 'contents' }} noValidate>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: 12 }}>
        <label className="fld">
          Importe (€, IVA incl.)
          <input
            className={`inp mono${error ? ' err' : ''}`}
            inputMode="decimal"
            value={importe}
            autoFocus
            aria-invalid={Boolean(error)}
            onChange={(e) => {
              setImporte(e.target.value)
              setError(null)
            }}
          />
          {error && <span className="cl-err">{error}</span>}
        </label>
        <label className="fld">
          Fecha
          <input
            className="inp mono"
            type="date"
            value={fecha}
            max={hoy}
            onChange={(e) => {
              setFecha(e.target.value)
              if (!tocado && c.cuota != null && e.target.value) setConcepto(conceptoCuota(e.target.value))
            }}
          />
        </label>
      </div>
      <label className="fld">
        Concepto
        <input
          className="inp"
          value={concepto}
          maxLength={200}
          onChange={(e) => {
            setConcepto(e.target.value)
            setTocado(true)
          }}
        />
      </label>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" className="btn lg" onClick={onCerrar}>Cancelar</button>
        <button type="submit" className="btn p lg" disabled={pendiente} aria-busy={pendiente || undefined}>
          {pendiente ? 'Guardando…' : 'Registrar cobro'}
        </button>
      </div>
    </form>
  )
}

export function DialogoBaja({ abierto, onCerrar, c }: { abierto: boolean; onCerrar: () => void; c: ClienteDetalle }) {
  return (
    <Dialogo
      abierto={abierto}
      onCerrar={onCerrar}
      titulo="Dar de baja a mano"
      descripcion={`${c.nombre} deja de contar como cliente desde la fecha que elijas. No se puede deshacer desde aquí.`}
      ancho={480}
    >
      {abierto && <FormBaja c={c} onCerrar={onCerrar} />}
    </Dialogo>
  )
}

function FormBaja({ c, onCerrar }: { c: ClienteDetalle; onCerrar: () => void }) {
  const hoy = diaMadrid()
  const [fecha, setFecha] = useState(hoy)
  const [pendiente, empezar] = useTransition()
  function enviar(e: React.FormEvent) {
    e.preventDefault()
    empezar(async () => {
      const r = await accionDarDeBaja(c.id, fecha)
      if (r.ok) {
        toast.success(`${c.nombre} dado de baja`)
        window.dispatchEvent(new Event('clientes-cambio'))
        onCerrar()
      } else toast.error(r.error)
    })
  }
  return (
    <form onSubmit={enviar} style={{ display: 'contents' }}>
      <label className="fld">
        Fecha de baja
        <input className="inp mono" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} autoFocus />
      </label>
      {c.webEstado === 'publicada' && (
        <div className="banner ojo" role="note" style={{ fontSize: 13 }}>
          Su web está publicada: pasará a «Despublicar» y saldrá en «Para hacer» hasta que la marques como despublicada.
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" className="btn lg" onClick={onCerrar}>Cancelar</button>
        <button type="submit" className="btn d lg" disabled={pendiente} aria-busy={pendiente || undefined}>
          {pendiente ? 'Guardando…' : 'Dar de baja'}
        </button>
      </div>
    </form>
  )
}

export function EditarWeb({ c, onCerrar }: { c: ClienteDetalle; onCerrar: () => void }) {
  const [dominio, setDominio] = useState(c.webDominio ?? '')
  const [url, setUrl] = useState(c.webUrl ?? '')
  const [repo, setRepo] = useState(c.webRepo ?? '')
  const [suyo, setSuyo] = useState(c.dominioDelCliente)
  const [publicada, setPublicada] = useState(c.webEstado === 'publicada')
  const [pendiente, empezar] = useTransition()
  // Solo se ofrece «Publicada» cuando la web está sin publicar o publicada:
  // «Despublicar» y «Despublicada» las pone la baja y su botón.
  const conInterruptor = c.webEstado === 'sin_publicar' || c.webEstado === 'publicada'

  function enviar(e: React.FormEvent) {
    e.preventDefault()
    empezar(async () => {
      const r = await accionGuardarWeb(c.id, {
        webDominio: dominio.trim().replace(/^https?:\/\//, '').replace(/\/$/, ''),
        webUrl: url.trim(),
        webRepo: repo.trim(),
        dominioDelCliente: suyo,
        ...(conInterruptor ? { webEstado: publicada ? 'publicada' : 'sin_publicar' } : {}),
      })
      if (r.ok) {
        toast.success('Datos de la web guardados')
        window.dispatchEvent(new Event('clientes-cambio'))
        onCerrar()
      } else toast.error(r.error)
    })
  }

  return (
    <form onSubmit={enviar} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <label className="fld">
        Dominio
        <input className="inp mono" value={dominio} placeholder="negocio.es" onChange={(e) => setDominio(e.target.value)} autoFocus spellCheck={false} />
      </label>
      <label className="fld">
        URL
        <input className="inp mono" value={url} placeholder="https://negocio.es" onChange={(e) => setUrl(e.target.value)} spellCheck={false} inputMode="url" />
      </label>
      <label className="fld">
        Repositorio
        <input className="inp mono" value={repo} placeholder="web-negocio" onChange={(e) => setRepo(e.target.value)} spellCheck={false} />
      </label>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
        <input type="checkbox" checked={suyo} onChange={(e) => setSuyo(e.target.checked)} style={{ accentColor: 'var(--f-tinta)' }} />
        Dominio pagado por el cliente
      </label>
      {conInterruptor && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <input type="checkbox" checked={publicada} onChange={(e) => setPublicada(e.target.checked)} style={{ accentColor: 'var(--f-tinta)' }} />
          Publicada (si se da de baja, habrá que despublicarla)
        </label>
      )}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={onCerrar}>Cancelar</button>
        <button type="submit" className="btn p" disabled={pendiente} aria-busy={pendiente || undefined}>
          {pendiente ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </form>
  )
}
