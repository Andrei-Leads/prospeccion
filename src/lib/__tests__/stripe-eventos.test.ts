/**
 * Pruebas del intérprete de eventos de Stripe (`clientes/stripe-eventos.ts`):
 * cada tipo de evento, con las dos formas de la API (antigua y 2025+).
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { claveTelefono, EventoInvalido, interpretar } from '../clientes/stripe-eventos.ts'
import { ALTA_200, CUOTA_19, ENLACE_ESTANDAR, T0, evento, factura, sesion, suscripcion, type Forma } from './stripe-fixtures.ts'

const iso = (s: number) => new Date(s * 1000).toISOString()
const FIN = T0 + 31 * 86400
const FORMAS: Forma[] = ['vieja', 'nueva']

test('checkout de suscripción con referencia del lead', () => {
  const ev = interpretar(
    evento('evt_1', 'checkout.session.completed', sesion({
      id: 'cs_1', mode: 'subscription', customer: 'cus_1', subscription: 'sub_1', ref: 'lead_abc-1',
      nombre: 'Fontanería Pepe', email: 'pepe@ejemplo.es', telefono: '+34 635 48 90 12', total: 21900, enlace: ENLACE_ESTANDAR,
    })),
  )
  assert.equal(ev.id, 'evt_1')
  assert.equal(ev.livemode, false)
  assert.equal(ev.creado, iso(T0))
  assert.deepEqual(ev.accion, {
    tipo: 'checkout',
    modo: 'subscription',
    sesionId: 'cs_1',
    clienteStripe: 'cus_1',
    suscripcion: 'sub_1',
    factura: null,
    enlacePago: ENLACE_ESTANDAR,
    referencia: 'lead_abc-1',
    contacto: {
      nombre: 'Fontanería Pepe',
      email: 'pepe@ejemplo.es',
      telefono: '+34 635 48 90 12',
      nif: 'B12345678',
      direccion: 'Carrer Major 1, 46440 Almussafes, Valencia, ES',
    },
    importe: 219,
    pagado: true,
    fecha: iso(T0),
  })
})

test('checkout de pago único sin cliente de Stripe; referencia rara se descarta; campos expandidos', () => {
  const s = sesion({ id: 'cs_2', mode: 'payment', total: 10000, ref: 'no vale!' }) as Record<string, unknown>
  s.payment_link = { id: 'plink_x', object: 'payment_link' }
  const a = interpretar(evento('evt_2', 'checkout.session.completed', s)).accion
  assert.equal(a.tipo, 'checkout')
  if (a.tipo !== 'checkout') return
  assert.equal(a.modo, 'payment')
  assert.equal(a.clienteStripe, null)
  assert.equal(a.referencia, null)
  assert.equal(a.enlacePago, 'plink_x')
  assert.equal(a.importe, 100)
})

test('checkout en modo setup → ignorar; sin pagar → pagado false', () => {
  const s = sesion({ id: 'cs_3', mode: 'payment', total: 100 }) as Record<string, unknown>
  s.mode = 'setup'
  assert.equal(interpretar(evento('evt_3', 'checkout.session.completed', s)).accion.tipo, 'ignorar')
  const a = interpretar(evento('evt_4', 'checkout.session.completed', sesion({ id: 'cs_4', mode: 'payment', total: 100, pagado: false }))).accion
  assert.equal(a.tipo === 'checkout' && a.pagado, false)
})

for (const forma of FORMAS) {
  test(`invoice.paid (${forma}): suscripción, cuota y fin de periodo de la línea recurrente`, () => {
    const f = factura(forma, {
      id: 'in_1', customer: 'cus_1', subscription: 'sub_1', nombre: 'Pepe', email: 'pepe@ejemplo.es',
      lineas: [
        { price: ALTA_200, amount: 20000, recurrente: false },
        { price: CUOTA_19, amount: 1900, recurrente: true, fin: FIN },
      ],
    })
    const a = interpretar(evento('evt_10', 'invoice.paid', f)).accion
    assert.equal(a.tipo, 'factura_pagada')
    if (a.tipo !== 'factura_pagada') return
    assert.equal(a.factura, 'in_1')
    assert.equal(a.clienteStripe, 'cus_1')
    assert.equal(a.suscripcion, 'sub_1')
    assert.equal(a.importe, 219)
    assert.equal(a.priceId, CUOTA_19)
    assert.equal(a.cuota, 19)
    assert.equal(a.periodoFin, iso(FIN))
    assert.equal(a.concepto, 'Diseño y puesta en marcha + Web + mantenimiento')
    assert.equal(a.contacto.email, 'pepe@ejemplo.es')
    assert.deepEqual(a.lineas.map((l) => l.recurrente), [false, true])
  })

  test(`invoice.paid (${forma}) sin suscripción: pago suelto`, () => {
    const f = factura(forma, { id: 'in_2', customer: 'cus_2', subscription: null, lineas: [{ price: 'price_x', amount: 10000, recurrente: false }] })
    const a = interpretar(evento('evt_11', 'invoice.paid', f)).accion
    assert.equal(a.tipo === 'factura_pagada' && a.suscripcion, null)
    assert.equal(a.tipo === 'factura_pagada' && a.cuota, null)
    assert.equal(a.tipo === 'factura_pagada' && a.concepto, 'Pago único de 100,00 €')
  })

  test(`invoice.payment_failed (${forma}): intento y próximo reintento`, () => {
    const f = factura(forma, {
      id: 'in_3', customer: 'cus_1', subscription: 'sub_1', pagada: false, intento: 2, reintento: T0 + 3 * 86400,
      lineas: [{ price: CUOTA_19, amount: 1900, recurrente: true, fin: FIN }],
    })
    const a = interpretar(evento('evt_12', 'invoice.payment_failed', f)).accion
    assert.deepEqual(
      a.tipo === 'factura_fallida' && [a.factura, a.suscripcion, a.importe, a.intento, a.proximoReintento, a.concepto],
      ['in_3', 'sub_1', 19, 2, iso(T0 + 3 * 86400), 'Web + mantenimiento'],
    )
  })

  test(`customer.subscription.updated (${forma}): cancelación al final del periodo`, () => {
    const s = suscripcion(forma, { id: 'sub_1', customer: 'cus_1', status: 'active', fin: FIN, cancelaAlFinal: true })
    const a = interpretar(evento('evt_13', 'customer.subscription.updated', s)).accion
    assert.deepEqual(a, {
      tipo: 'suscripcion',
      suscripcion: 'sub_1',
      clienteStripe: 'cus_1',
      estadoStripe: 'active',
      cancelaAlFinal: true,
      cancelaAt: null,
      periodoFin: iso(FIN),
      priceId: CUOTA_19,
      cuota: 19,
      conDescuento: false,
      fecha: iso(T0),
    })
  })

  test(`customer.subscription.updated (${forma}): past_due, cancel_at y precio anual`, () => {
    const s = suscripcion(forma, { id: 'sub_1', customer: 'cus_1', status: 'past_due', fin: FIN, cancelaAt: FIN + 86400 })
    ;(s.items.data[0].price as Record<string, unknown>).recurring = { interval: 'year', interval_count: 1 }
    ;(s.items.data[0].price as Record<string, unknown>).unit_amount = 22800
    const a = interpretar(evento('evt_14', 'customer.subscription.updated', s)).accion
    assert.equal(a.tipo === 'suscripcion' && a.estadoStripe, 'past_due')
    assert.equal(a.tipo === 'suscripcion' && a.cancelaAt, iso(FIN + 86400))
    assert.equal(a.tipo === 'suscripcion' && a.cuota, 19)
  })

  test(`customer.subscription.deleted (${forma}) y updated con status canceled → baja`, () => {
    const s = suscripcion(forma, { id: 'sub_1', customer: { id: 'cus_1' } as unknown as string, status: 'canceled', fin: FIN, endedAt: T0 + 60 })
    for (const tipo of ['customer.subscription.deleted', 'customer.subscription.updated']) {
      assert.deepEqual(interpretar(evento('evt_15', tipo, s)).accion, {
        tipo: 'suscripcion_borrada',
        suscripcion: 'sub_1',
        clienteStripe: 'cus_1',
        fecha: iso(T0 + 60),
      })
    }
  })
}

// ── Cuota mensual desde la factura (13/12/2026) ──

const lineasDeFactura = (f: Record<string, unknown>) => (f.lines as { data: Record<string, unknown>[] }).data

test('invoice.paid (vieja): precio desconocido anual → cuota mensual (/12), no el importe del periodo', () => {
  const f = factura('vieja', {
    id: 'in_30', customer: 'cus_1', subscription: 'sub_1',
    lineas: [{ price: 'price_anual', amount: 22800, recurrente: true, fin: FIN }],
  })
  ;(lineasDeFactura(f)[0].price as Record<string, unknown>).recurring = { interval: 'year', interval_count: 1 }
  const a = interpretar(evento('evt_30', 'invoice.paid', f)).accion
  assert.equal(a.tipo === 'factura_pagada' && a.importe, 228)
  assert.equal(a.tipo === 'factura_pagada' && a.cuota, 19)
})

test('invoice.paid (nueva): precio desconocido → cuota por el largo del periodo; periodo raro → null', () => {
  // Como el sandbox (16/12/2026): 31 días = 1 mes.
  const m = factura('nueva', {
    id: 'in_33', customer: 'cus_1', subscription: 'sub_1',
    lineas: [{ price: 'price_sandbox', amount: 1900, recurrente: true, fin: FIN }],
  })
  const am = interpretar(evento('evt_33', 'invoice.paid', m)).accion
  assert.equal(am.tipo === 'factura_pagada' && am.cuota, 19)
  // Trimestral (91 días): 5700 / 3.
  const t = factura('nueva', {
    id: 'in_34', customer: 'cus_1', subscription: 'sub_1',
    lineas: [{ price: 'price_trimestral', amount: 5700, recurrente: true, fin: T0 + 91 * 86400 }],
  })
  const at = interpretar(evento('evt_34', 'invoice.paid', t)).accion
  assert.equal(at.tipo === 'factura_pagada' && at.cuota, 19)
  // 45 días (no es un intervalo conocido) → null, no pisa la del cliente.
  const f = factura('nueva', {
    id: 'in_31', customer: 'cus_1', subscription: 'sub_1',
    lineas: [{ price: 'price_desconocido', amount: 5700, recurrente: true, fin: T0 + 45 * 86400 }],
  })
  const a = interpretar(evento('evt_31', 'invoice.paid', f)).accion
  assert.equal(a.tipo === 'factura_pagada' && a.cuota, null)
  assert.equal(a.tipo === 'factura_pagada' && a.lineas[0].mensual, null)
  // El precio conocido de `planes.ts` sí es mensual en la forma nueva.
  const g = factura('nueva', { id: 'in_32', customer: 'cus_1', subscription: 'sub_1', lineas: [{ price: CUOTA_19, amount: 1900, recurrente: true, fin: FIN }] })
  const b = interpretar(evento('evt_32', 'invoice.paid', g)).accion
  assert.equal(b.tipo === 'factura_pagada' && b.cuota, 19)
})

for (const forma of FORMAS) {
  test(`invoice.paid (${forma}): la cuota descuenta los descuentos de la línea, sin contarlos dos veces`, () => {
    const f = factura(forma, { id: 'in_33', customer: 'cus_1', subscription: 'sub_1', lineas: [{ price: CUOTA_19, amount: 1900, recurrente: true, fin: FIN }] })
    lineasDeFactura(f)[0].discount_amounts = [{ amount: 400, discount: 'di_1' }]
    let a = interpretar(evento('evt_33', 'invoice.paid', f)).accion
    assert.equal(a.tipo === 'factura_pagada' && a.cuota, 15)
    // Las dos formas a la vez (mismo descuento) y un crédito que no es descuento.
    lineasDeFactura(f)[0].pretax_credit_amounts = [
      { amount: 400, type: 'discount', discount: 'di_1' },
      { amount: 100, type: 'credit_balance_transaction' },
    ]
    a = interpretar(evento('evt_34', 'invoice.paid', f)).accion
    assert.equal(a.tipo === 'factura_pagada' && a.cuota, 15)
    // Solo `pretax_credit_amounts`.
    delete lineasDeFactura(f)[0].discount_amounts
    a = interpretar(evento('evt_35', 'invoice.paid', f)).accion
    assert.equal(a.tipo === 'factura_pagada' && a.cuota, 15)
  })
}

test('customer.subscription.updated con descuento → conDescuento', () => {
  const s = suscripcion('nueva', { id: 'sub_1', customer: 'cus_1', status: 'active', fin: FIN }) as Record<string, unknown>
  s.discounts = ['di_1']
  const a = interpretar(evento('evt_36', 'customer.subscription.updated', s)).accion
  assert.equal(a.tipo === 'suscripcion' && a.conDescuento, true)
})

test('checkout.session.async_payment_failed → checkout_fallido', () => {
  const s = sesion({ id: 'cs_40', mode: 'subscription', customer: 'cus_40', subscription: 'sub_40', total: 1900, pagado: false })
  assert.deepEqual(interpretar(evento('evt_40', 'checkout.session.async_payment_failed', s)).accion, {
    tipo: 'checkout_fallido', sesionId: 'cs_40', clienteStripe: 'cus_40', suscripcion: 'sub_40',
  })
})

test('eventos que no usamos → ignorar', () => {
  const a = interpretar(evento('evt_20', 'customer.created', { id: 'cus_1', object: 'customer' })).accion
  assert.equal(a.tipo, 'ignorar')
})

test('lo que no es un evento → EventoInvalido', () => {
  assert.throws(() => interpretar(null), EventoInvalido)
  assert.throws(() => interpretar({ object: 'invoice' }), EventoInvalido)
  assert.throws(() => interpretar({ ...evento('evt_x', 'invoice.paid', {}), id: 'nope' }), EventoInvalido)
  const sinLivemode = evento('evt_x', 'customer.created', {}) as Record<string, unknown>
  delete sinLivemode.livemode
  assert.throws(() => interpretar(sinLivemode), EventoInvalido)
  // Evento conocido sin el id imprescindible.
  assert.throws(() => interpretar(evento('evt_x', 'invoice.paid', { object: 'invoice', customer: 'cus_1' })), /Falta el id de la factura/)
})

test('claveTelefono: la forma de leads.phone_normalizado', () => {
  assert.equal(claveTelefono('+34 635 48 90 12'), '34635489012')
  assert.equal(claveTelefono('635489012'), '34635489012')
  assert.equal(claveTelefono('0034635489012'), '34635489012')
  assert.equal(claveTelefono('+44 7399 532533'), '447399532533')
  assert.equal(claveTelefono('63548'), null)
  assert.equal(claveTelefono(null), null)
})
