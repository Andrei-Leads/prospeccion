/**
 * Ruta del webhook de Stripe (`app/api/stripe/webhook/route.ts`): un evento
 * del otro modo responde 200 `ignorado` (no 400, que Stripe reintentaría
 * durante días hasta desactivar el endpoint) y no toca la base.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { firmar } from '../clientes/stripe-firma.ts'
import { POST } from '../../app/api/stripe/webhook/route.ts'
import { evento, factura, CUOTA_19 } from './stripe-fixtures.ts'

const SECRETO = 'whsec_prueba_ruta'

function peticion(cuerpo: string, firma: string) {
  return new Request('http://localhost/api/stripe/webhook', {
    method: 'POST',
    headers: { 'stripe-signature': firma },
    body: cuerpo,
  })
}

test('evento test en un despliegue live → 200 ignorado (sin procesar)', async () => {
  process.env.STRIPE_WEBHOOK_SECRET = SECRETO
  process.env.STRIPE_MODO = 'live'
  const cuerpo = JSON.stringify(
    evento('evt_RUTA1', 'invoice.paid', factura('nueva', {
      id: 'in_RUTA1', customer: 'cus_R', subscription: 'sub_R',
      lineas: [{ price: CUOTA_19, amount: 1900, recurrente: true }],
    })),
  )
  const r = await POST(peticion(cuerpo, firmar(cuerpo, SECRETO, Math.floor(Date.now() / 1000))))
  assert.equal(r.status, 200)
  const j = await r.json()
  assert.equal(j.resultado, 'ignorado')
  assert.match(j.motivo, /Evento test en un despliegue live/)
})

test('firma mala → sigue siendo 400', async () => {
  process.env.STRIPE_WEBHOOK_SECRET = SECRETO
  const cuerpo = JSON.stringify(evento('evt_RUTA2', 'customer.created', {}))
  const r = await POST(peticion(cuerpo, firmar(cuerpo, 'whsec_otro', Math.floor(Date.now() / 1000))))
  assert.equal(r.status, 400)
})
