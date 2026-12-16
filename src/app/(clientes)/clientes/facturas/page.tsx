/**
 * Clientes · Facturas pendientes (lienzo «Facturas», 13/12/2026): cobros
 * pagados sin número de factura, con base + IVA y «Emitir». La factura se hace
 * a mano en la plantilla de Google Docs; aquí solo se numera y se copian los
 * datos. `?cobro=<id>` abre «Emitir factura» de ese cobro.
 */

import type { Metadata } from 'next'
import '@/app/clientes-cobros.css'
import { facturasPendientes, siguienteNumeroFactura } from '@/lib/clientes/consultas'
import { datosParaFacturas, ultimaFechaFactura } from '@/lib/clientes/area-cobros'
import { desglosarIva, diaMadrid, euros, fechaCorta, mesLargo, mesMadrid } from '@/lib/clientes/dinero'
import { fechaConAnio } from '@/components/clientes/cobros/comun'
import { CabeceraFacturas } from '@/components/clientes/facturas/cabecera'
import { Pendientes, type FilaPendiente } from '@/components/clientes/facturas/pendientes'

export const metadata: Metadata = { title: 'Facturas pendientes · Clientes' }
export const dynamic = 'force-dynamic'

const METODOS: Record<string, string> = {
  card: 'Pagado con tarjeta (Stripe)',
  sepa_debit: 'Domiciliación bancaria (Stripe)',
  link: 'Pagado con Link (Stripe)',
  paypal: 'PayPal (Stripe)',
  bizum: 'Bizum (Stripe)',
}

export default async function PaginaFacturas({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const hoy = diaMadrid()
  const anioHoy = Number(hoy.slice(0, 4))
  const [pendientes, siguiente] = await Promise.all([facturasPendientes(), siguienteNumeroFactura(anioHoy)])
  const anios = [...new Set(pendientes.map((p) => Number(p.siguienteNumero.split('-')[0])))]
  const [datos, ultimas] = await Promise.all([
    datosParaFacturas([...new Set(pendientes.map((p) => p.clienteId))]),
    Promise.all(anios.map(async (a) => [a, await ultimaFechaFactura(a)] as const)),
  ])
  const ultima = new Map(ultimas)

  const filas: FilaPendiente[] = pendientes.map((p) => {
    const d = datos.get(p.clienteId)
    const { base, iva, total } = desglosarIva(p.importe)
    const anio = Number(p.siguienteNumero.split('-')[0])
    // Fecha propuesta: hoy si es del mismo año que el número; si no, el 31 dic de ese año. Nunca antes de la última factura.
    let fecha = anio === anioHoy ? hoy : `${anio}-12-31`
    const u = ultima.get(anio)
    if (u && fecha < u) fecha = u
    const concepto =
      d && d.estado !== 'pago_unico' && d.planNombre ? `${d.planNombre} · ${mesLargo(mesMadrid(p.fecha))}` : p.concepto
    const forma =
      p.origen === 'manual'
        ? /transfer/i.test(p.concepto) ? 'Transferencia bancaria' : 'Pago registrado a mano'
        : (d?.metodoPago && METODOS[d.metodoPago]) ?? 'Pagado con tarjeta (Stripe)'
    const nif = d?.nif ?? null
    return {
      cobroId: p.id,
      fecha: fechaCorta(p.fecha),
      negocio: d?.nombre ?? p.clienteNombre,
      sinNif: !nif,
      concepto: p.concepto,
      total: euros(total),
      desglose: `${euros(base)} + ${euros(iva)} IVA`,
      siguiente: p.siguienteNumero,
      fechaPropuesta: fecha,
      resumen: `${d?.nombre ?? p.clienteNombre} · ${euros(total)} · ${fechaCorta(p.fecha)}`,
      datos: [
        { k: 'Cliente', v: d?.nombre ?? p.clienteNombre },
        { k: 'NIF', v: nif ?? 'No indicado', mono: true, aviso: !nif },
        { k: 'Dirección', v: d?.direccion ?? 'No indicada', aviso: !d?.direccion },
        { k: 'Concepto', v: concepto },
        { k: 'Base imponible', v: euros(base), mono: true },
        { k: 'IVA (21 %)', v: euros(iva), mono: true },
        { k: 'Total', v: euros(total), mono: true },
        { k: 'Fecha de pago', v: fechaConAnio(p.fecha), mono: true },
        { k: 'Forma de pago', v: forma },
      ],
    }
  })

  const cobro = typeof sp.cobro === 'string' && /^\d+$/.test(sp.cobro) ? Number(sp.cobro) : null

  return (
    <main className="px-4 pt-1.5 pb-[18px] md:px-7 md:pt-[22px] md:pb-12">
      <div style={{ maxWidth: 1160, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <CabeceraFacturas titulo="Facturas pendientes" siguiente={`${anioHoy}-${siguiente}`} />
        <p className="t3" style={{ fontSize: 13, marginTop: -8 }}>
          Cobros sin número de factura. La factura se hace a mano en la plantilla de Google Docs; aquí solo se numera y se copian los datos.
        </p>
        <Pendientes filas={filas} cobroInicial={cobro} />
      </div>
    </main>
  )
}
