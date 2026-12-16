/**
 * Fase 4 (13/12/2026): el enlace de pago de la ficha y la fusión de un cliente
 * creado a mano («Sin Stripe», al cerrar el ticket como «Cliente») con el pago
 * de Stripe que llega después para el mismo lead: un solo cliente vigente.
 *
 * Las pruebas de la fusión necesitan un Postgres con todas las migraciones
 * (nunca el de Supabase). Sin `CLIENTES_PG_PRUEBA` se saltan:
 *   CLIENTES_PG_PRUEBA=postgres://postgres@127.0.0.1:55441/prueba npm test
 * Cada una va en una transacción que se deshace al final.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import { enlaceDePago } from '../clientes/enlace-lead.ts'
import { aplicarEvento, interpretar, type Conexion } from '../clientes/stripe-eventos.ts'
import { CUOTA_19, ENLACE_ESTANDAR, T0, evento, factura, sesion } from './stripe-fixtures.ts'

test('enlaceDePago: el enlace base con el lead como client_reference_id', () => {
  assert.equal(
    enlaceDePago('estandar', 'ChIJ_a-1'),
    'https://buy.stripe.com/eVq8wR7TddWg0l95NB8so03?prefilled_promo_code=WEBINCLUIDA&client_reference_id=ChIJ_a-1',
  )
  assert.equal(
    enlaceDePago('recomendacion', 'a b'),
    'https://buy.stripe.com/dRm7sNflF7xSaZN5NB8so04?prefilled_promo_code=WEBREFERIDO&client_reference_id=a%20b',
  )
})

const URL_PG = process.env.CLIENTES_PG_PRUEBA

async function enTransaccion(fn: (c: Conexion & { query: pg.Client['query'] }) => Promise<void>) {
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

async function preparar(c: Conexion, lead: string) {
  await c.query(
    `INSERT INTO public.leads (lead_key, title, phone, phone_normalizado, sin_web, website, ciudad, nicho)
     VALUES ($1, 'Carpintería Fusión', '600 900 900', '34600900900', true, null, 'Sedaví', 'carpinteria')`,
    [lead],
  )
  // Como `crearClienteManual` tras cerrar el ticket: manual, vinculado, live.
  const { rows } = await c.query(
    `INSERT INTO public.clientes (lead_key, asignacion, nombre, livemode, origen, plan_nombre, cuota, estado, alta_at, notas)
     VALUES ($1, 'manual', 'Carpintería Fusión', true, 'manual', 'Cuota mensual', 20, 'activo', '2026-12-10T11:00:00Z', 'Nota de Ysst')
     RETURNING id`,
    [lead],
  )
  return Number(rows[0].id)
}

const live = { livemode: true }

test('checkout con el enlace del lead → se funde en su cliente manual', { skip: !URL_PG }, async () => {
  await enTransaccion(async (c) => {
    const lead = 'FUSION_test_1'
    const manual = await preparar(c, lead)
    const payload = evento('evt_F1', 'checkout.session.completed', sesion({
      id: 'cs_F1', mode: 'subscription', customer: 'cus_F1', subscription: 'sub_F1', ref: lead,
      nombre: 'Ferrer Fusters', email: 'ferrer@ejemplo.es', total: 1900, enlace: ENLACE_ESTANDAR,
    }), live)
    const r = await aplicarEvento(c, interpretar(payload), payload)
    assert.equal(Number(r.clienteId), manual)
    const { rows } = await c.query('SELECT * FROM public.clientes WHERE lead_key = $1', [lead])
    assert.equal(rows.length, 1)
    const f = rows[0]
    assert.equal(f.origen, 'stripe')
    assert.equal(f.asignacion, 'manual')
    assert.equal(f.stripe_customer_id, 'cus_F1')
    assert.equal(f.stripe_subscription_id, 'sub_F1')
    assert.equal(f.nombre, 'Carpintería Fusión')
    assert.equal(f.notas, 'Nota de Ysst')
    assert.equal(f.email, 'ferrer@ejemplo.es')
    assert.equal(f.estado, 'activo')

    // La factura que llega después va al mismo cliente y fija la cuota real.
    const inv = evento('evt_F2', 'invoice.paid', factura('nueva', {
      id: 'in_F1', customer: 'cus_F1', subscription: 'sub_F1',
      lineas: [{ price: CUOTA_19, amount: 1900, recurrente: true, fin: T0 + 31 * 86400 }],
    }), { ...live, created: T0 + 5 })
    const r2 = await aplicarEvento(c, interpretar(inv), inv)
    assert.equal(Number(r2.clienteId), manual)
    const { rows: [g] } = await c.query('SELECT cuota FROM public.clientes WHERE id = $1', [manual])
    assert.equal(Number(g.cuota), 19)
    const { rows: n } = await c.query('SELECT count(*)::int AS n FROM public.clientes WHERE lead_key = $1', [lead])
    assert.equal(n[0].n, 1)
  })
})

test('la factura llega antes que el checkout → manda el de Stripe y el manual queda sustituido', { skip: !URL_PG }, async () => {
  await enTransaccion(async (c) => {
    const lead = 'FUSION_test_2'
    const manual = await preparar(c, lead)
    const inv = evento('evt_G1', 'invoice.paid', factura('nueva', {
      id: 'in_G1', customer: 'cus_G1', subscription: 'sub_G1',
      lineas: [{ price: CUOTA_19, amount: 1900, recurrente: true, fin: T0 + 31 * 86400 }],
    }), live)
    const r1 = await aplicarEvento(c, interpretar(inv), inv)
    const stripe = Number(r1.clienteId)
    assert.notEqual(stripe, manual)

    const ses = evento('evt_G2', 'checkout.session.completed', sesion({
      id: 'cs_G1', mode: 'subscription', customer: 'cus_G1', subscription: 'sub_G1', ref: lead, total: 1900,
    }), { ...live, created: T0 + 1 })
    const r2 = await aplicarEvento(c, interpretar(ses), ses)
    assert.equal(Number(r2.clienteId), stripe)

    // Un solo cliente vigente para el lead: el de Stripe, con las notas del manual.
    const { rows: vigentes } = await c.query(
      `SELECT * FROM public.clientes WHERE lead_key = $1 AND estado <> 'baja'`, [lead])
    assert.equal(vigentes.length, 1)
    assert.equal(Number(vigentes[0].id), stripe)
    assert.equal(vigentes[0].asignacion, 'auto')
    assert.equal(vigentes[0].notas, 'Nota de Ysst')
    assert.equal(Number(vigentes[0].cuota), 19)
    // El manual, sustituido: baja el mismo día de su alta (no cuenta en el MRR).
    const { rows: [m] } = await c.query('SELECT * FROM public.clientes WHERE id = $1', [manual])
    assert.equal(m.estado, 'baja')
    assert.equal(new Date(m.baja_at as string).getTime(), new Date(m.alta_at as string).getTime())
    const { rows: ev } = await c.query(
      `SELECT texto FROM public.cliente_eventos WHERE cliente_id = $1 AND tipo = 'baja'`, [manual])
    assert.match(String(ev[0].texto), /Sustituido por el cliente de Stripe/)
    // Marcado como sustituido: las listas lo esconden.
    assert.equal(Number(m.sustituido_por), stripe)
    assert.equal(m.web_estado, 'sin_publicar')
  })
})

test('un cliente de pago único que se suscribe después sigue siendo un solo cliente', { skip: !URL_PG }, async () => {
  await enTransaccion(async (c) => {
    const lead = 'FUSION_test_4'
    await preparar(c, lead)
    // Sin cliente manual: este lead pagó antes la web por recomendación.
    await c.query(`DELETE FROM public.clientes WHERE lead_key = $1`, [lead])
    const unico = evento('evt_U1', 'checkout.session.completed', sesion({
      id: 'cs_U1', mode: 'payment', customer: null, subscription: null, ref: lead, total: 10000,
    }), live)
    const r1 = await aplicarEvento(c, interpretar(unico), unico)
    const id = Number(r1.clienteId)
    const { rows: [u] } = await c.query('SELECT estado FROM public.clientes WHERE id = $1', [id])
    assert.equal(u.estado, 'pago_unico')

    const sus = evento('evt_U2', 'checkout.session.completed', sesion({
      id: 'cs_U2', mode: 'subscription', customer: 'cus_U2', subscription: 'sub_U2', ref: lead, total: 1900,
    }), { ...live, created: T0 + 60 })
    const r2 = await aplicarEvento(c, interpretar(sus), sus)
    assert.equal(Number(r2.clienteId), id)
    const { rows } = await c.query('SELECT * FROM public.clientes WHERE lead_key = $1', [lead])
    assert.equal(rows.length, 1)
    assert.equal(rows[0].estado, 'activo')
    assert.equal(rows[0].stripe_subscription_id, 'sub_U2')
  })
})

test('un pago de prueba (modo test) nunca se funde con un cliente manual (live)', { skip: !URL_PG }, async () => {
  await enTransaccion(async (c) => {
    const lead = 'FUSION_test_3'
    const manual = await preparar(c, lead)
    const ses = evento('evt_H1', 'checkout.session.completed', sesion({
      id: 'cs_H1', mode: 'subscription', customer: 'cus_H1', subscription: 'sub_H1', ref: lead, total: 1900,
    }))
    const r = await aplicarEvento(c, interpretar(ses), ses)
    assert.notEqual(Number(r.clienteId), manual)
    const { rows: [m] } = await c.query('SELECT origen FROM public.clientes WHERE id = $1', [manual])
    assert.equal(m.origen, 'manual')
  })
})
