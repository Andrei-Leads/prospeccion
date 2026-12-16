/**
 * Arreglos del 13/12/2026 tras la revisión del webhook de Stripe y de
 * «Clientes»: MRR duplicado al vincular a mano, gráfico del MRR, cuota mensual
 * desde la factura, cancelación tras un impago, pagos sueltos fallidos, pagos
 * asíncronos y clientes sustituidos.
 *
 * Necesitan un Postgres con todas las migraciones (nunca el de Supabase). Sin
 * `CLIENTES_PG_PRUEBA` se saltan:
 *   CLIENTES_PG_PRUEBA=postgres://postgres@127.0.0.1:55441/prueba npm test
 * Cada una va en una transacción que se deshace al final.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import { aplicarEvento, interpretar, vincularAMano, type Conexion } from '../clientes/stripe-eventos.ts'
import { SQL_SERIE_MRR } from '../clientes/serie-mrr.ts'
import { CUOTA_19, ALTA_200, T0, evento, factura, sesion, suscripcion } from './stripe-fixtures.ts'

const URL_PG = process.env.CLIENTES_PG_PRUEBA
const sinPg = { skip: !URL_PG }
const live = { livemode: true }
const FIN = T0 + 31 * 86400

type C = Conexion & { query: pg.Client['query'] }

async function enTransaccion(fn: (c: C) => Promise<void>) {
  const c = new pg.Client({ connectionString: URL_PG })
  await c.connect()
  try {
    await c.query('BEGIN')
    await fn(c as never)
  } finally {
    await c.query('ROLLBACK').catch(() => {})
    await c.end()
  }
}

async function aplicar(c: C, payload: ReturnType<typeof evento>) {
  return aplicarEvento(c, interpretar(payload), payload)
}

async function fila(c: C, id: number | null) {
  const { rows } = await c.query('SELECT * FROM public.clientes WHERE id = $1', [id])
  return rows[0]
}

async function lead(c: C, key: string, tel = '34600900900') {
  await c.query(
    `INSERT INTO public.leads (lead_key, title, phone, phone_normalizado, sin_web, website, ciudad, nicho)
     VALUES ($1, 'Negocio de prueba', '600 900 900', $2, true, null, 'Sedaví', 'carpinteria')`,
    [key, tel],
  )
}

async function manual(c: C, key: string, cuota = 19) {
  const { rows } = await c.query(
    `INSERT INTO public.clientes (lead_key, asignacion, nombre, livemode, origen, plan_nombre, cuota, estado, alta_at)
     VALUES ($1, 'manual', 'Negocio de prueba', true, 'manual', 'Cuota mensual', $2, 'activo', now() - interval '3 days')
     RETURNING id`,
    [key, cuota],
  )
  return Number(rows[0].id)
}

/** MRR del mes en curso según el gráfico de «Resumen» (live). */
async function mrrDelMes(c: C) {
  const { rows } = await c.query(SQL_SERIE_MRR, [true])
  return Number(rows[rows.length - 1].mrr)
}

// ── 1 y 2 ──

test('vincular a mano un cliente de Stripe sustituye al manual del lead (un solo MRR); el gráfico ignora «Sin asignar»', sinPg, async () => {
  await enTransaccion(async (c) => {
    await c.query(`UPDATE public.clientes SET livemode = false WHERE livemode`) // el gráfico solo ve los de la prueba
    const key = 'BUG1_lead'
    await lead(c, key)
    const m = await manual(c, key)
    // Paga sin referencia y con otro teléfono → «Sin asignar».
    const ses = evento('evt_B1a', 'checkout.session.completed', sesion({
      id: 'cs_B1', mode: 'subscription', customer: 'cus_B1', subscription: 'sub_B1', telefono: '+34 611 000 111', total: 1900,
    }), live)
    const r = await aplicar(c, ses)
    const inv = evento('evt_B1b', 'invoice.paid', factura('nueva', {
      id: 'in_B1', customer: 'cus_B1', subscription: 'sub_B1', lineas: [{ price: CUOTA_19, amount: 1900, recurrente: true, fin: FIN }],
    }), { ...live, created: T0 + 5 })
    await aplicar(c, inv)
    const s = await fila(c, r.clienteId)
    assert.equal(s.asignacion, 'pendiente')
    assert.equal(Number(s.cuota), 19)
    // El pendiente no cuenta en el gráfico: solo el manual.
    assert.equal(await mrrDelMes(c), 19)

    const ticket = await vincularAMano(c, { id: Number(s.id), origen: 'stripe', livemode: true, planNombre: s.plan_nombre as string | null, cuota: 19 }, key, 'Negocio de prueba')
    assert.equal(typeof ticket, 'boolean')
    const { rows: vigentes } = await c.query(`SELECT id FROM public.clientes WHERE lead_key = $1 AND estado <> 'baja'`, [key])
    assert.deepEqual(vigentes.map((v) => Number(v.id)), [Number(s.id)])
    const viejo = await fila(c, m)
    assert.equal(viejo.estado, 'baja')
    assert.equal(Number(viejo.sustituido_por), Number(s.id))
    // Un solo 19 en el gráfico (el sustituido no cuenta).
    assert.equal(await mrrDelMes(c), 19)
  })
})

test('vincular a mano: también sustituye un pago único sin suscripción del mismo lead', sinPg, async () => {
  await enTransaccion(async (c) => {
    const key = 'BUG1_unico'
    await lead(c, key)
    const unico = evento('evt_B1u', 'checkout.session.completed', sesion({
      id: 'cs_B1u', mode: 'payment', customer: 'cus_B1u', ref: key, total: 10000,
    }), live)
    const u = Number((await aplicar(c, unico)).clienteId)
    assert.equal((await fila(c, u)).estado, 'pago_unico')
    const sus = evento('evt_B1v', 'checkout.session.completed', sesion({
      id: 'cs_B1v', mode: 'subscription', customer: 'cus_B1v', subscription: 'sub_B1v', telefono: '+34 622 000 111', total: 1900,
    }), { ...live, created: T0 + 60 })
    const s = Number((await aplicar(c, sus)).clienteId)
    assert.notEqual(s, u)
    await vincularAMano(c, { id: s, origen: 'stripe', livemode: true, planNombre: null, cuota: 19 }, key, null)
    assert.equal(Number((await fila(c, u)).sustituido_por), s)
    // Un manual nunca sustituye a nadie al vincularlo.
    const otro = await manual(c, 'BUG1_unico', 19)
    await c.query(`UPDATE public.clientes SET lead_key = NULL, asignacion = 'pendiente' WHERE id = $1`, [otro])
    await vincularAMano(c, { id: otro, origen: 'manual', livemode: true, planNombre: null, cuota: 19 }, key, null)
    assert.equal((await fila(c, s)).sustituido_por, null)
  })
})

// ── 3 ──

test('invoice.paid: la cuota es mensual y una factura sin intervalo no pisa la cuota', sinPg, async () => {
  await enTransaccion(async (c) => {
    // La suscripción fija 19 €/mes.
    const sub = evento('evt_B3a', 'customer.subscription.updated', suscripcion('nueva', {
      id: 'sub_B3', customer: 'cus_B3', status: 'active', fin: FIN,
    }))
    const id = Number((await aplicar(c, sub)).clienteId)
    assert.equal(Number((await fila(c, id)).cuota), 19)
    // Factura de forma nueva con un precio desconocido (no se sabe el intervalo) y 57 € (p. ej. 3 meses).
    const inv = evento('evt_B3b', 'invoice.paid', factura('nueva', {
      id: 'in_B3', customer: 'cus_B3', subscription: 'sub_B3',
      lineas: [{ price: 'price_trimestral', amount: 5700, recurrente: true, fin: FIN }],
    }), { created: T0 + 5 })
    await aplicar(c, inv)
    assert.equal(Number((await fila(c, id)).cuota), 19)
    // Factura de forma antigua con el intervalo: trimestral → 19 €/mes.
    const vieja = factura('vieja', {
      id: 'in_B3c', customer: 'cus_B3', subscription: 'sub_B3',
      lineas: [{ price: 'price_trimestral', amount: 6000, recurrente: true, fin: FIN }],
    })
    ;((vieja.lines.data[0] as Record<string, unknown>).price as Record<string, unknown>).recurring = { interval: 'month', interval_count: 3 }
    await aplicar(c, evento('evt_B3c', 'invoice.paid', vieja, { created: T0 + 6 }))
    assert.equal(Number((await fila(c, id)).cuota), 20)
    // Con descuento: lo que de verdad se cobra (19 − 4 = 15).
    const desc = factura('nueva', {
      id: 'in_B3d', customer: 'cus_B3', subscription: 'sub_B3', lineas: [{ price: CUOTA_19, amount: 1900, recurrente: true, fin: FIN }],
    })
    ;(desc.lines.data[0] as Record<string, unknown>).discount_amounts = [{ amount: 400, discount: 'di_1' }]
    await aplicar(c, evento('evt_B3d', 'invoice.paid', desc, { created: T0 + 7 }))
    assert.equal(Number((await fila(c, id)).cuota), 15)
    // Y un `subscription.updated` con descuento no la devuelve al precio de lista.
    const conDesc = suscripcion('nueva', { id: 'sub_B3', customer: 'cus_B3', status: 'active', fin: FIN }) as Record<string, unknown>
    conDesc.discounts = ['di_1']
    await aplicar(c, evento('evt_B3e', 'customer.subscription.updated', conDesc, { created: T0 + 8 }))
    assert.equal(Number((await fila(c, id)).cuota), 15)
    // El alta + cuota de la primera factura no se suman en la cuota.
    const alta = evento('evt_B3f', 'invoice.paid', factura('nueva', {
      id: 'in_B3f', customer: 'cus_B3f', subscription: 'sub_B3f',
      lineas: [{ price: ALTA_200, amount: 20000, recurrente: false }, { price: CUOTA_19, amount: 1900, recurrente: true, fin: FIN }],
    }))
    assert.equal(Number((await fila(c, (await aplicar(c, alta)).clienteId)).cuota), 19)
  })
})

// ── 4 ──

test('cancelación pedida en impago: se guarda y al pagar vuelve a «cancela», no a «activo»', sinPg, async () => {
  await enTransaccion(async (c) => {
    const ses = evento('evt_B4a', 'checkout.session.completed', sesion({
      id: 'cs_B4', mode: 'subscription', customer: 'cus_B4', subscription: 'sub_B4', total: 1900,
    }))
    const id = Number((await aplicar(c, ses)).clienteId)
    const fin = Math.floor(Date.now() / 1000) + 20 * 86400
    const impago = evento('evt_B4b', 'customer.subscription.updated', suscripcion('nueva', {
      id: 'sub_B4', customer: 'cus_B4', status: 'past_due', fin, cancelaAlFinal: true,
    }), { created: T0 + 10 })
    await aplicar(c, impago)
    let f = await fila(c, id)
    assert.equal(f.estado, 'impago')
    assert.equal(new Date(f.cancela_at as string).getTime(), fin * 1000)
    const pago = evento('evt_B4c', 'invoice.paid', factura('nueva', {
      id: 'in_B4', customer: 'cus_B4', subscription: 'sub_B4', lineas: [{ price: CUOTA_19, amount: 1900, recurrente: true, fin }],
    }), { created: T0 + 20 })
    await aplicar(c, pago)
    f = await fila(c, id)
    assert.equal(f.estado, 'cancela')
    assert.equal(new Date(f.cancela_at as string).getTime(), fin * 1000)
    assert.equal(f.proximo_cobro, null)
    assert.equal(f.impago_desde, null)
  })
})

// ── 5 ──

test('un pago suelto fallido no deja en impago a un suscrito; sin cliente, se ignora', sinPg, async () => {
  await enTransaccion(async (c) => {
    const ses = evento('evt_B5a', 'checkout.session.completed', sesion({
      id: 'cs_B5', mode: 'subscription', customer: 'cus_B5', subscription: 'sub_B5', total: 1900,
    }))
    const id = Number((await aplicar(c, ses)).clienteId)
    const suelta = evento('evt_B5b', 'invoice.payment_failed', factura('nueva', {
      id: 'in_B5', customer: 'cus_B5', subscription: null, pagada: false, lineas: [{ price: 'price_x', amount: 5000, recurrente: false }],
    }), { created: T0 + 10 })
    await aplicar(c, suelta)
    assert.equal((await fila(c, id)).estado, 'activo')
    const { rows } = await c.query(`SELECT estado FROM public.cobros WHERE stripe_invoice_id = 'in_B5'`)
    assert.deepEqual(rows.map((r) => r.estado), ['fallido'])

    const sinCliente = evento('evt_B5c', 'invoice.payment_failed', factura('nueva', {
      id: 'in_B5c', customer: 'cus_B5c', subscription: null, pagada: false, lineas: [{ price: 'price_x', amount: 5000, recurrente: false }],
    }))
    const r = await aplicar(c, sinCliente)
    assert.equal(r.resultado, 'ignorado')
    const { rows: n } = await c.query(`SELECT count(*)::int AS n FROM public.clientes WHERE stripe_customer_id = 'cus_B5c'`)
    assert.equal(n[0].n, 0)
  })
})

// ── 7 ──

test('checkout sin pagar (asíncrono): ni cliente ni alta hasta async_payment_succeeded; el fallo solo anota', sinPg, async () => {
  await enTransaccion(async (c) => {
    const datos = { id: 'cs_B7', mode: 'subscription' as const, customer: 'cus_B7', subscription: 'sub_B7', total: 1900 }
    const r1 = await aplicar(c, evento('evt_B7a', 'checkout.session.completed', sesion({ ...datos, pagado: false })))
    assert.equal(r1.resultado, 'ignorado')
    assert.equal(r1.clienteId, null)
    // La suscripción incompleta tampoco crea cliente.
    const inc = await aplicar(c, evento('evt_B7b', 'customer.subscription.updated', suscripcion('nueva', {
      id: 'sub_B7', customer: 'cus_B7', status: 'incomplete', fin: FIN,
    }), { created: T0 + 1 }))
    assert.equal(inc.resultado, 'ignorado')
    const { rows: n } = await c.query(`SELECT count(*)::int AS n FROM public.clientes WHERE stripe_customer_id = 'cus_B7'`)
    assert.equal(n[0].n, 0)

    const r2 = await aplicar(c, evento('evt_B7c', 'checkout.session.async_payment_succeeded', sesion(datos), { created: T0 + 60 }))
    assert.equal(r2.resultado, 'ok')
    assert.equal((await fila(c, r2.clienteId)).estado, 'activo')

    // Pago único asíncrono fallido de un cliente que ya existe: solo una nota.
    const unico = { id: 'cs_B7u', mode: 'payment' as const, customer: 'cus_B7', total: 10000, pagado: false }
    const r3 = await aplicar(c, evento('evt_B7d', 'checkout.session.completed', sesion(unico), { created: T0 + 70 }))
    assert.equal(r3.resultado, 'ok')
    const r4 = await aplicar(c, evento('evt_B7e', 'checkout.session.async_payment_failed', sesion(unico), { created: T0 + 80 }))
    assert.equal(r4.resultado, 'ok')
    assert.equal((await fila(c, r2.clienteId)).estado, 'activo')
    const { rows: cobros } = await c.query(`SELECT 1 FROM public.cobros WHERE stripe_checkout_session_id = 'cs_B7u'`)
    assert.equal(cobros.length, 0)
    const { rows: notas } = await c.query(
      `SELECT texto FROM public.cliente_eventos WHERE cliente_id = $1 AND stripe_evento_id = 'evt_B7e'`, [r2.clienteId])
    assert.match(String(notas[0].texto), /no se completó/)
    // Sin cliente: ignorado.
    const r5 = await aplicar(c, evento('evt_B7f', 'checkout.session.async_payment_failed', sesion({ ...unico, id: 'cs_B7x', customer: 'cus_B7x' })))
    assert.equal(r5.resultado, 'ignorado')
  })
})

// ── 8 ──

test('un checkout del cliente de Stripe de un sustituido va al que lo sustituye (sin 500)', sinPg, async () => {
  await enTransaccion(async (c) => {
    const key = 'BUG8_lead'
    await lead(c, key, '34600800800')
    // Pago único con cliente de Stripe cus_P…
    const u = Number((await aplicar(c, evento('evt_B8a', 'checkout.session.completed', sesion({
      id: 'cs_B8a', mode: 'payment', customer: 'cus_B8P', ref: key, total: 10000,
    }), live))).clienteId)
    // …sustituido por una suscripción con otro cliente de Stripe (la factura llega antes).
    const s = Number((await aplicar(c, evento('evt_B8b', 'invoice.paid', factura('nueva', {
      id: 'in_B8', customer: 'cus_B8S', subscription: 'sub_B8', lineas: [{ price: CUOTA_19, amount: 1900, recurrente: true, fin: FIN }],
    }), { ...live, created: T0 + 60 }))).clienteId)
    await aplicar(c, evento('evt_B8c', 'checkout.session.completed', sesion({
      id: 'cs_B8c', mode: 'subscription', customer: 'cus_B8S', subscription: 'sub_B8', ref: key, total: 1900,
    }), { ...live, created: T0 + 61 }))
    assert.equal(Number((await fila(c, u)).sustituido_por), s)
    // Un nuevo checkout de suscripción con el cliente de Stripe del sustituido.
    const r = await aplicar(c, evento('evt_B8d', 'checkout.session.completed', sesion({
      id: 'cs_B8d', mode: 'subscription', customer: 'cus_B8P', subscription: 'sub_B8d', total: 1900,
    }), { ...live, created: T0 + 120 }))
    assert.equal(Number(r.clienteId), s)
    const viejo = await fila(c, u)
    assert.equal(viejo.estado, 'baja')
    assert.equal(Number(viejo.sustituido_por), s)
  })
})
