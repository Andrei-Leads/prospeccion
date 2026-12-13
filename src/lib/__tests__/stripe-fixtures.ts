/**
 * Eventos de Stripe de mentira, con la forma real de la API, para las pruebas
 * de `clientes/stripe-eventos.ts`. Dos formas:
 *
 *   · «vieja» (API 2024 y antes): `invoice.subscription`, `line.price`,
 *     `line.type`, `subscription.current_period_end`.
 *   · «nueva» (API 2025-03-31 «basil» y después):
 *     `invoice.parent.subscription_details.subscription`,
 *     `line.pricing.price_details.price`, `line.parent`,
 *     `subscription.items.data[0].current_period_end`.
 *
 * No es un archivo de pruebas (no acaba en `.test.ts`): lo importan las
 * pruebas y el ensayo de integración.
 */

export type Forma = 'vieja' | 'nueva'

export const CUOTA_19 = 'price_1UmDyMPWbSNeoAkn7sVUl3Et'
export const ALTA_200 = 'price_1UmFMLPWbSNeoAknDQZWKNLA'
export const ENLACE_ESTANDAR = 'plink_1UmFVKPWbSNeoAkn3Tbwm6G7'

/** 13/12/2026 10:00 UTC. */
export const T0 = 1797156000

export function evento(id: string, type: string, objeto: Record<string, unknown>, opciones: { livemode?: boolean; created?: number } = {}) {
  return {
    id,
    object: 'event',
    api_version: '2025-03-31.basil',
    created: opciones.created ?? T0,
    livemode: opciones.livemode ?? false,
    pending_webhooks: 1,
    request: { id: null, idempotency_key: null },
    type,
    data: { object: objeto },
  }
}

export function sesion(o: {
  id: string
  mode: 'subscription' | 'payment'
  customer?: string | null
  subscription?: string | null
  invoice?: string | null
  ref?: string | null
  nombre?: string | null
  email?: string | null
  telefono?: string | null
  total: number
  enlace?: string | null
  pagado?: boolean
  created?: number
}) {
  return {
    id: o.id,
    object: 'checkout.session',
    mode: o.mode,
    status: 'complete',
    payment_status: o.pagado === false ? 'unpaid' : 'paid',
    amount_total: o.total,
    amount_subtotal: o.total,
    currency: 'eur',
    client_reference_id: o.ref ?? null,
    created: o.created ?? T0,
    customer: o.customer ?? null,
    customer_creation: o.customer ? 'always' : 'if_required',
    customer_email: null,
    customer_details: {
      address: { city: 'Almussafes', country: 'ES', line1: 'Carrer Major 1', line2: null, postal_code: '46440', state: 'Valencia' },
      email: o.email ?? null,
      name: o.nombre ?? null,
      phone: o.telefono ?? null,
      tax_exempt: 'none',
      tax_ids: [{ type: 'es_cif', value: 'B12345678' }],
    },
    invoice: o.invoice ?? null,
    payment_link: o.enlace ?? null,
    subscription: o.subscription ?? null,
    livemode: false,
  }
}

type Linea = { price: string; amount: number; recurrente: boolean; fin?: number; descripcion?: string }

export function factura(
  forma: Forma,
  o: {
    id: string
    customer: string
    subscription: string | null
    lineas: Linea[]
    pagada?: boolean
    intento?: number
    reintento?: number | null
    created?: number
    nombre?: string
    email?: string
    telefono?: string
  },
) {
  const total = o.lineas.reduce((s, l) => s + l.amount, 0)
  const created = o.created ?? T0
  const lineas = o.lineas.map((l, i) => {
    const comun = {
      id: `il_${o.id}_${i}`,
      object: 'line_item',
      amount: l.amount,
      currency: 'eur',
      description: l.descripcion ?? `1 × Producto (at €${(l.amount / 100).toFixed(2)})`,
      period: { start: created, end: l.fin ?? created },
      quantity: 1,
    }
    if (forma === 'vieja') {
      return {
        ...comun,
        type: l.recurrente ? 'subscription' : 'invoiceitem',
        proration: false,
        subscription: l.recurrente ? o.subscription : null,
        price: {
          id: l.price,
          object: 'price',
          type: l.recurrente ? 'recurring' : 'one_time',
          unit_amount: l.amount,
          recurring: l.recurrente ? { interval: 'month', interval_count: 1 } : null,
        },
      }
    }
    return {
      ...comun,
      parent: l.recurrente
        ? {
            type: 'subscription_item_details',
            subscription_item_details: { subscription: o.subscription, subscription_item: 'si_1', proration: false },
            invoice_item_details: null,
          }
        : { type: 'invoice_item_details', invoice_item_details: { invoice_item: 'ii_1', proration: false }, subscription_item_details: null },
      pricing: { type: 'price_details', price_details: { price: l.price, product: 'prod_1' }, unit_amount_decimal: String(l.amount) },
    }
  })
  const base = {
    id: o.id,
    object: 'invoice',
    customer: o.customer,
    customer_name: o.nombre ?? null,
    customer_email: o.email ?? null,
    customer_phone: o.telefono ?? null,
    customer_address: null,
    amount_due: total,
    amount_paid: o.pagada === false ? 0 : total,
    amount_remaining: o.pagada === false ? total : 0,
    total,
    attempt_count: o.intento ?? 1,
    attempted: true,
    billing_reason: o.subscription ? 'subscription_create' : 'manual',
    created,
    next_payment_attempt: o.reintento ?? null,
    status: o.pagada === false ? 'open' : 'paid',
    status_transitions: { paid_at: o.pagada === false ? null : created, finalized_at: created },
    lines: { object: 'list', data: lineas, has_more: false },
    livemode: false,
  }
  if (forma === 'vieja') return { ...base, subscription: o.subscription }
  return {
    ...base,
    parent: o.subscription
      ? { type: 'subscription_details', subscription_details: { subscription: o.subscription, metadata: {} }, quote_details: null }
      : null,
  }
}

export function suscripcion(
  forma: Forma,
  o: {
    id: string
    customer: string
    status: string
    price?: string
    importe?: number
    fin: number
    cancelaAlFinal?: boolean
    cancelaAt?: number | null
    endedAt?: number | null
  },
) {
  const item = {
    id: 'si_1',
    object: 'subscription_item',
    quantity: 1,
    price: {
      id: o.price ?? CUOTA_19,
      object: 'price',
      type: 'recurring',
      unit_amount: o.importe ?? 1900,
      recurring: { interval: 'month', interval_count: 1 },
    },
    ...(forma === 'nueva' ? { current_period_start: o.fin - 30 * 86400, current_period_end: o.fin } : {}),
  }
  return {
    id: o.id,
    object: 'subscription',
    customer: o.customer,
    status: o.status,
    cancel_at_period_end: o.cancelaAlFinal ?? false,
    cancel_at: o.cancelaAt ?? null,
    canceled_at: o.cancelaAlFinal || o.endedAt ? T0 : null,
    ended_at: o.endedAt ?? null,
    items: { object: 'list', data: [item], has_more: false },
    livemode: false,
    ...(forma === 'vieja' ? { current_period_start: o.fin - 30 * 86400, current_period_end: o.fin } : {}),
  }
}
