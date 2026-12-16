/**
 * Clientes · Facturas emitidas (lienzo «Facturas», vista emitidas, captura 24):
 * por número, la más nueva arriba, con búsqueda por número.
 */

import type { Metadata } from 'next'
import '@/app/clientes-cobros.css'
import { facturasEmitidas, siguienteNumeroFactura } from '@/lib/clientes/consultas'
import { diaMadrid, euros } from '@/lib/clientes/dinero'
import { fechaConAnio } from '@/components/clientes/cobros/comun'
import { CabeceraFacturas } from '@/components/clientes/facturas/cabecera'
import { Emitidas } from '@/components/clientes/facturas/emitidas'

export const metadata: Metadata = { title: 'Facturas emitidas · Clientes' }
export const dynamic = 'force-dynamic'

export default async function PaginaEmitidas() {
  const anio = Number(diaMadrid().slice(0, 4))
  const [facturas, siguiente] = await Promise.all([facturasEmitidas(), siguienteNumeroFactura(anio)])
  return (
    <main className="px-4 pt-1.5 pb-[18px] md:px-7 md:pt-[22px] md:pb-12">
      <div style={{ maxWidth: 1160, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <CabeceraFacturas titulo="Facturas emitidas" siguiente={`${anio}-${siguiente}`} />
        <Emitidas
          filas={facturas.map((f) => ({
            id: f.id,
            codigo: f.codigo,
            fecha: fechaConAnio(f.fecha),
            negocio: f.clienteNombre,
            clienteId: f.clienteId,
            total: euros(f.total),
          }))}
        />
      </div>
    </main>
  )
}
