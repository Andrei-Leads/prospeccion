/** Textos de «Ajustes» (lienzo «Ajustes»): planes y avisos de Stripe en castellano llano. */

import { euros } from '@/lib/clientes/dinero'
import { PRECIOS } from '@/lib/clientes/planes'
import type { AvisoStripe } from '@/lib/clientes/area-cobros'
import { emailCorto } from '../cobros/comun'

/** Un plan por nombre: «Web + mantenimiento · 19,00 €/mes», «Diseño y puesta en marcha · 200 / 500 €». */
export function planes(): { nombre: string; precio: string }[] {
  const grupos = new Map<string, { recurrente: boolean; importes: number[] }>()
  for (const p of Object.values(PRECIOS)) {
    const clave = `${p.nombre}|${p.recurrente}`
    const g = grupos.get(clave) ?? { recurrente: p.recurrente, importes: [] }
    if (!g.importes.includes(p.importe)) g.importes.push(p.importe)
    grupos.set(clave, g)
  }
  return [...grupos].map(([clave, g]) => {
    const nombre = clave.split('|')[0]
    const imp = g.importes.sort((a, b) => a - b)
    const precio = g.recurrente
      ? imp.map((i) => `${euros(i)}/mes`).join(' / ')
      : imp.length === 1
        ? euros(imp[0])
        : `${imp.map((i) => (Number.isInteger(i) ? String(i) : euros(i).replace(/\s€$/, ''))).join(' / ')} €`
    return { nombre, precio }
  })
}

const TIPOS: Record<string, string> = {
  'checkout.session.completed': 'Pago completado',
  'invoice.paid': 'Cobro mensual pagado',
  'invoice.payment_failed': 'Cobro mensual fallido',
  'customer.subscription.updated': 'Suscripción actualizada',
  'customer.subscription.deleted': 'Suscripción terminada',
}

/** Tipo de evento de Stripe en castellano llano. */
export function nombreTipo(tipo: string, cancelaAlFinal = false): string {
  if (tipo === 'customer.subscription.updated' && cancelaAlFinal) return 'Suscripción cancelada al final del mes'
  return TIPOS[tipo] ?? `Otro aviso (${tipo})`
}

export function textoAviso(a: AvisoStripe): string {
  const tipo = nombreTipo(a.tipo, a.cancelaAlFinal)
  const quien = a.sinAsignar
    ? `sin lead${a.email ? ` (${emailCorto(a.email)})` : ''}`
    : a.clienteNombre ?? (a.email ? emailCorto(a.email) : null)
  return quien ? `${tipo} · ${quien}` : tipo
}

export function resultadoAviso(a: AvisoStripe): { t: string; c: string } {
  switch (a.resultado) {
    case 'ok':
      return { t: 'OK', c: 'si' }
    case 'error':
      return { t: 'Error', c: 'no' }
    case 'ignorado':
      return { t: 'Ignorado', c: '' }
    default:
      return { t: 'Pendiente', c: 'ojo' }
  }
}
