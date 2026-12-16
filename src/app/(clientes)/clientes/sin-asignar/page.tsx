/**
 * Clientes · Sin asignar (lienzo «SinAsignar», 13/12/2026): una tarjeta por
 * pago de Stripe que la app no ha podido unir a un lead con seguridad, con
 * hasta 3 candidatos y su motivo, búsqueda de otro lead y «Crear cliente sin
 * lead». Vacío: «No hay pagos sin asignar».
 */

import type { Metadata } from 'next'
import '@/app/clientes-cobros.css'
import { palabrasNombre, sinAsignar, type SugerenciaLead } from '@/lib/clientes/consultas'
import { detallesLeads, extrasSinAsignar, type DetalleLead } from '@/lib/clientes/area-cobros'
import { nombreEnlace } from '@/lib/clientes/planes'
import { euros } from '@/lib/clientes/dinero'
import { Ic } from '@/components/v2/ic'
import { emailCorto, fechaCobro, telefonoVisible } from '@/components/clientes/cobros/comun'
import { TarjetaSinAsignar, type Candidato } from '@/components/clientes/sin-asignar/tarjeta'

export const metadata: Metadata = { title: 'Sin asignar · Clientes' }
export const dynamic = 'force-dynamic'

const sinTildes = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** Por qué se sugiere: el motivo y su detalle («taller.sanchis@ ↔ info@…», «(«Taller»)»). */
function razon(s: SugerenciaLead, d: DetalleLead | undefined, email: string | null, nombres: string): string {
  if (s.motivo === 'Email parecido' && email) {
    const otro = d?.emails.find((e) => e !== email.toLowerCase() && e.split('@')[1] !== email.split('@')[1]) ?? d?.email
    const local = email.slice(0, email.indexOf('@') + 1)
    return otro && otro !== email.toLowerCase() ? `Email parecido · ${local} ↔ ${otro}` : 'Email parecido'
  }
  if (s.motivo === 'Mismo teléfono') {
    const t = telefonoVisible(d?.telefono ?? s.telefono)
    return t ? `Mismo teléfono · ${t}` : 'Mismo teléfono'
  }
  // Nombre: si la palabra solo aparece dentro de otra («Taller» en «Talleres»), se dice cuál.
  const titulo = sinTildes(s.titulo ?? '')
  const enteras = titulo.split(/[^a-z0-9ñ]+/)
  const parciales = palabrasNombre(nombres).filter((p) => titulo.includes(p) && !enteras.includes(p))
  const todas = palabrasNombre(nombres).filter((p) => enteras.includes(p))
  if (!todas.length && parciales.length) {
    return `Nombre parecido (${parciales.map((p) => `«${p[0].toUpperCase()}${p.slice(1)}»`).join(', ')})`
  }
  return 'Nombre parecido'
}

export default async function PaginaSinAsignar() {
  const lista = await sinAsignar()
  const [extras, detalles] = await Promise.all([
    extrasSinAsignar(lista.map((c) => c.id)),
    detallesLeads([...new Set(lista.flatMap((c) => c.sugerencias.map((s) => s.leadKey)))]),
  ])

  return (
    <main className="px-4 pt-1.5 pb-[18px] md:px-7 md:pt-[22px] md:pb-12">
      <div style={{ maxWidth: 1160, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="cab">
          <h1>Sin asignar</h1>
          <span className="tn" style={{ fontSize: 13 }}>Pagos de Stripe que la app no ha podido unir a un lead con seguridad.</span>
        </div>

        {lista.length === 0 ? (
          <div className="card vacio">
            <Ic n="check" t="l" className="cs" />
            <div style={{ fontWeight: 600 }}>No hay pagos sin asignar</div>
            <div className="tn" style={{ fontSize: 13 }}>Todo lo que ha llegado de Stripe está unido a un cliente.</div>
          </div>
        ) : (
          lista.map((c) => {
            const x = extras.get(c.id)
            const enlace = nombreEnlace(x?.paymentLinkId)
            const nombres = `${c.nombre} ${c.contactoNombre ?? ''}`
            const candidatos: Candidato[] = c.sugerencias.map((s, i) => {
              const d = detalles.get(s.leadKey)
              const ciudad = d?.ciudad ?? s.ciudad
              const ticket = d?.ticketId ? `ticket #${d.ticketId}` : 'sin ticket'
              return {
                leadKey: s.leadKey,
                titulo: s.titulo ?? s.leadKey,
                sub: [ciudad, ticket].filter(Boolean).join(' · '),
                razon: razon(s, d, c.email, nombres),
                destacado: i === 0 && s.motivo !== 'Nombre parecido',
              }
            })
            return (
              <TarjetaSinAsignar
                key={c.id}
                clienteId={c.id}
                importe={c.importe != null ? euros(c.importe) : '—'}
                fecha={fechaCobro(x?.cobroAt ?? c.altaAt)}
                datos={[
                  { k: 'Nombre', v: c.contactoNombre ?? c.nombre },
                  ...(c.email ? [{ k: 'Email', v: c.email, mono: true }] : []),
                  ...(c.telefono ? [{ k: 'Teléfono', v: telefonoVisible(c.telefono) ?? c.telefono, mono: true }] : []),
                  { k: 'Enlace', v: enlace ?? (x?.paymentLinkId ? 'Otro enlace de pago' : 'Sin enlace de pago'), nota: 'sin lead identificado' },
                ]}
                quien={c.contactoNombre ?? (c.email ? emailCorto(c.email) : c.nombre)}
                candidatos={candidatos}
              />
            )
          })
        )}
      </div>
    </main>
  )
}
