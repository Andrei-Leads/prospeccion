'use client'

/**
 * Tabla de facturas pendientes y diálogo «Emitir factura» (lienzo «Facturas»,
 * capturas 23 y 25–27). El diálogo se abre con «Emitir» o solo, si la URL
 * trae `?cobro=<id>`. El número viene puesto (el siguiente de la serie) y se
 * puede cambiar; si no es el siguiente, avisa y no deja marcarla. El error de
 * la base (p. ej. una fecha anterior a la última factura) sale en el diálogo.
 */

import { useEffect, useId, useState, useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Dialog } from '@base-ui/react/dialog'
import { toast } from 'sonner'
import { Ic } from '@/components/v2/ic'
import { accionEmitirFactura } from '@/app/(clientes)/clientes/facturas/acciones'
import { PLANTILLA_FACTURA } from '../cobros/comun'
import { avisarCambio, copiar } from '../cobros/cliente'
import { focoAlCerrar } from '../lista/piezas'

export type DatoFactura = { k: string; v: string; mono?: boolean; aviso?: boolean }

export type FilaPendiente = {
  cobroId: number
  fecha: string
  negocio: string
  sinNif: boolean
  concepto: string
  total: string
  desglose: string
  /** «2026-62». */
  siguiente: string
  /** «AAAA-MM-DD». */
  fechaPropuesta: string
  resumen: string
  datos: DatoFactura[]
}

export function Pendientes({ filas, cobroInicial }: { filas: FilaPendiente[]; cobroInicial: number | null }) {
  const router = useRouter()
  const ruta = usePathname()
  const [abierto, setAbierto] = useState<number | null>(() =>
    cobroInicial != null && filas.some((f) => f.cobroId === cobroInicial) ? cobroInicial : null,
  )
  // La fila se guarda aparte para que el diálogo no se vacíe mientras se cierra (refresh tras emitir).
  const [fila, setFila] = useState<FilaPendiente | null>(() => filas.find((f) => f.cobroId === abierto) ?? null)

  useEffect(() => {
    // Un `?cobro=` que ya no está pendiente (ya emitida) solo avisa.
    if (cobroInicial != null && !filas.some((f) => f.cobroId === cobroInicial)) {
      toast.info('Ese cobro ya no tiene la factura pendiente.')
      router.replace(ruta, { scroll: false })
    }
    // Solo al entrar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const abrir = (f: FilaPendiente) => {
    setFila(f)
    setAbierto(f.cobroId)
  }
  const cerrar = () => {
    setAbierto(null)
    if (cobroInicial != null) router.replace(ruta, { scroll: false })
  }

  if (filas.length === 0) {
    return (
      <div className="card vacio">
        <Ic n="check" t="l" className="cs" />
        <div style={{ fontWeight: 600 }}>No hay facturas pendientes</div>
        <div className="tn" style={{ fontSize: 13 }}>Cada cobro pagado ya tiene su número de factura.</div>
      </div>
    )
  }

  return (
    <>
      <section className="card" style={{ overflow: 'clip' }}>
        <div className="tbw" style={{ ['--tb-min' as string]: '780px' }}>
          <table className="tb tbm" style={{ tableLayout: 'fixed' }}>
            <thead>
              <tr>
                <th scope="col" style={{ width: '12%' }}>Fecha</th>
                <th scope="col" style={{ width: '26%' }}>Negocio</th>
                <th scope="col" style={{ width: '18%' }}>Concepto</th>
                <th scope="col" className="num" style={{ width: '11%' }}>Total</th>
                <th scope="col" className="num" style={{ width: '19%' }}>Base + IVA</th>
                <th scope="col" style={{ width: '14%' }}><span className="sr-only">Acción</span></th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.cobroId}>
                  <td className="mono t2">{f.fecha}</td>
                  <td className="m-1" style={{ fontWeight: 600 }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                      <span className="ell" title={f.negocio}>{f.negocio}</span>
                      {f.sinNif && <span className="chip ojo" style={{ fontWeight: 500, flex: 'none' }}>Sin NIF</span>}
                    </span>
                  </td>
                  <td className="t2 ell m-0" title={f.concepto}>{f.concepto}</td>
                  <td className="num">{f.total}</td>
                  <td className="num t2">{f.desglose}</td>
                  <td className="m-acc" style={{ textAlign: 'right' }}>
                    <button type="button" className="btn" onClick={() => abrir(f)}>
                      <Ic n="receipt" t="s" />
                      Emitir
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <Dialog.Root open={abierto != null} onOpenChange={(o) => !o && cerrar()}>
        <Dialog.Portal>
          <Dialog.Backdrop className="scrim dlg-scrim" />
          <Dialog.Popup finalFocus={focoAlCerrar} className="float dlg">
            {fila && <EmitirFactura key={fila.cobroId} fila={fila} onHecho={cerrar} />}
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}

const RE_NUMERO = /^\d{4}-\d{1,6}$/

function avisoNumero(numero: string, siguiente: string): string | null {
  const n = numero.trim()
  if (!n) return 'Escribe el número de la factura.'
  if (!RE_NUMERO.test(n)) return `Escribe el número como ${siguiente}.`
  if (n === siguiente) return null
  const [a, x] = n.split('-').map(Number)
  const [sa, sx] = siguiente.split('-').map(Number)
  if (a === sa && x < sx) return `El siguiente número es ${siguiente}. La ${n} ya está emitida.`
  return `El siguiente número es ${siguiente}. Saltar números no está permitido.`
}

/** «AAAA-MM-DD» → «13/12/2026». */
const fechaEs = (d: string) => d.split('-').reverse().join('/')

function EmitirFactura({ fila, onHecho }: { fila: FilaPendiente; onHecho: () => void }) {
  const [numero, setNumero] = useState(fila.siguiente)
  const [fecha, setFecha] = useState(fila.fechaPropuesta)
  const [error, setError] = useState<string | null>(null)
  const [pendiente, empezar] = useTransition()
  const id = useId()
  const aviso = avisoNumero(numero, fila.siguiente)
  const nif = fila.datos.find((d) => d.k === 'NIF')

  const textoDatos = () =>
    [`Factura: ${numero.trim()}`, `Fecha: ${fecha ? fechaEs(fecha) : ''}`, ...fila.datos.map((d) => `${d.k}: ${d.v}`)].join('\n')

  const emitir = () => {
    if (aviso || !fecha) return
    setError(null)
    empezar(async () => {
      const r = await accionEmitirFactura(fila.cobroId, numero, fecha)
      if (!r.ok) {
        setError(r.error)
        return
      }
      toast.success(`Factura ${r.codigo} emitida`)
      avisarCambio()
      onHecho()
    })
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        emitir()
      }}
      style={{ display: 'contents' }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 10px' }}>
        <Dialog.Title style={{ fontSize: 18, fontWeight: 600 }}>Emitir factura</Dialog.Title>
        <span className="t3" style={{ fontSize: 13, overflowWrap: 'anywhere' }}>{fila.resumen}</span>
      </div>
      <div className="dlg-campos" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
        <label className="fld">
          Número
          <input
            className={`inp mono${aviso ? ' err' : ''}`}
            value={numero}
            onChange={(e) => {
              setNumero(e.target.value)
              setError(null)
            }}
            aria-invalid={aviso ? true : undefined}
            aria-describedby={aviso ? `${id}-n` : undefined}
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <label className="fld">
          Fecha
          <input
            className="inp mono"
            type="date"
            value={fecha}
            onChange={(e) => {
              setFecha(e.target.value)
              setError(null)
            }}
            required
          />
        </label>
      </div>
      {aviso && (
        <p id={`${id}-n`} role="alert" className="cn" style={{ fontSize: 13, marginTop: -6 }}>{aviso}</p>
      )}
      <div className="datos-fac">
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '8px 12px', borderBottom: '1px solid var(--f-linea)' }}>
          <span className="lbl">Datos para la factura</span>
          <button type="button" className="btn sm" style={{ marginLeft: 'auto' }} onClick={() => void copiar(textoDatos(), 'Datos copiados. Pégalos en la plantilla.')}>
            <Ic n="copy" t="s" />
            Copiar datos
          </button>
          <a href={PLANTILLA_FACTURA} target="_blank" rel="noreferrer" style={{ fontSize: 12, marginLeft: 2 }}>Abrir plantilla ↗</a>
        </div>
        <dl className="kv" style={{ margin: 0, padding: '10px 12px' }}>
          {fila.datos.map((d) => (
            <div key={d.k} style={{ display: 'contents' }}>
              <dt>{d.k}</dt>
              <dd className={d.mono ? 'mono' : undefined} style={{ color: d.aviso ? 'var(--f-ojo)' : 'var(--f-tinta)' }}>{d.v}</dd>
            </div>
          ))}
        </dl>
      </div>
      {nif?.aviso && (
        <p className="banner ojo" style={{ fontSize: 13, padding: '9px 12px', flexWrap: 'nowrap' }}>
          <Ic n="alert" t="s" className="co" style={{ marginTop: 2, flex: 'none' }} />
          Falta el NIF: la factura saldrá a nombre de un particular o pídeselo
        </p>
      )}
      {error && (
        <p role="alert" className="banner no" style={{ fontSize: 13, padding: '9px 12px', flexWrap: 'nowrap' }}>
          <Ic n="alert" t="s" className="cn" style={{ marginTop: 2, flex: 'none' }} />
          {error}
        </p>
      )}
      <div className="dlg-acc" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <Dialog.Close className="btn lg" type="button">Cancelar</Dialog.Close>
        <button type="submit" className="btn p lg" disabled={!!aviso || !fecha || pendiente} aria-busy={pendiente || undefined}>
          <Ic n="check" />
          Marcar emitida
        </button>
      </div>
    </form>
  )
}
