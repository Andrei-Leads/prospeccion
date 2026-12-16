'use client'

/**
 * «Para hacer» (lienzo «Resumen»): una fila por cosa pendiente, lo rojo
 * primero, con una sola acción a la derecha (en el móvil, debajo y a todo el
 * ancho). Las acciones que cambian datos van por una acción de servidor y
 * avisan con un toast; copiar enlace o mensaje, al portapapeles.
 */

import Link from 'next/link'
import { useTransition } from 'react'
import { toast } from 'sonner'
import { Ic } from '@/components/v2/ic'
import { ENLACE_PORTAL, mensajeBienvenida } from '@/lib/clientes/planes'
import { accionMarcarDespublicada } from '@/app/(clientes)/clientes/acciones'
import type { Fila } from './formato'

const ETIQUETA_DOT = { no: 'Urgente', ojo: 'Hoy', si: 'Opcional' } as const

async function copiar(texto: string, aviso: string) {
  try {
    await navigator.clipboard.writeText(texto)
    toast.success(aviso)
  } catch {
    toast.error('No se ha podido copiar. Prueba otra vez.')
  }
}

export function ParaHacer({ filas }: { filas: Fila[] }) {
  return (
    <section className="card" aria-labelledby="ph" style={{ overflow: 'clip' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '12px 16px', borderBottom: filas.length ? '1px solid var(--f-linea)' : 0 }}>
        <h2 id="ph" style={{ fontSize: 14, fontWeight: 600 }}>Para hacer</h2>
        <span className="mono tn" style={{ fontSize: 12 }}>{filas.length}</span>
        {filas.length > 0 ? (
          <span className="tn max-md:hidden" style={{ fontSize: 12, marginLeft: 'auto' }}>Lo rojo, primero</span>
        ) : (
          <span className="tn" style={{ fontSize: 12, marginLeft: 'auto' }}>Nada pendiente</span>
        )}
      </div>
      {filas.map((f) => (
        <FilaTarea key={f.clave} f={f} />
      ))}
    </section>
  )
}

function FilaTarea({ f }: { f: Fila }) {
  const [pendiente, empezar] = useTransition()
  const clase = `btn${f.primario ? ' p' : ''}`
  const contenido = (
    <>
      <Ic n={f.icono} t="s" />
      {f.boton}
    </>
  )

  let boton: React.ReactNode
  const a = f.accion
  if (a.tipo === 'enlace') {
    boton = a.href.startsWith('tel:') ? (
      <a href={a.href} className={`${clase} plain`}>{contenido}</a>
    ) : (
      <Link href={a.href} className={`${clase} plain`}>{contenido}</Link>
    )
  } else {
    const pulsar = () => {
      if (a.tipo === 'copiar-portal') {
        if (!ENLACE_PORTAL) toast.error('Falta configurar el portal de clientes de Stripe')
        else void copiar(ENLACE_PORTAL, 'Enlace para cambiar la tarjeta copiado')
      } else if (a.tipo === 'copiar-bienvenida') {
        void copiar(mensajeBienvenida(a.nombre), 'Mensaje de bienvenida copiado')
      } else if (a.tipo === 'despublicar') {
        empezar(async () => {
          const r = await accionMarcarDespublicada(a.clienteId)
          if (r.ok) {
            toast.success(`Web de ${f.n} marcada como despublicada`)
            window.dispatchEvent(new Event('clientes-cambio'))
          } else toast.error(r.error)
        })
      }
    }
    boton = (
      <button type="button" className={clase} onClick={pulsar} disabled={pendiente} aria-busy={pendiente || undefined}>
        {contenido}
      </button>
    )
  }

  return (
    <div className="todo">
      <span className={`dot ${f.dot}`} role="img" aria-label={ETIQUETA_DOT[f.dot]} />
      <div className="t">
        <span className="t2">{f.t}</span>
        <span className="sm-sep t2"> · </span>
        <b className="ell" title={f.n} style={{ fontWeight: 600, maxWidth: '100%' }}>{f.n}</b>
        <span className="m">{f.m}</span>
      </div>
      {boton}
    </div>
  )
}
