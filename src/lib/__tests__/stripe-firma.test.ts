/**
 * Pruebas de la firma de los webhooks de Stripe (`clientes/stripe-firma.ts`).
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { firmar, verificarFirma } from '../clientes/stripe-firma.ts'

const SECRETO = 'whsec_prueba_123'
const OTRO = 'whsec_otro_456'
const CUERPO = '{"id":"evt_1","object":"event","type":"invoice.paid"}'
const T = 1_797_156_000

test('firma válida', () => {
  const r = verificarFirma(CUERPO, firmar(CUERPO, SECRETO, T), SECRETO, { ahora: T + 10 })
  assert.deepEqual(r, { ok: true, timestamp: T })
})

test('la firma coincide con el cálculo de la documentación de Stripe', () => {
  const hex = createHmac('sha256', SECRETO).update(`${T}.${CUERPO}`).digest('hex')
  assert.equal(firmar(CUERPO, SECRETO, T), `t=${T},v1=${hex}`)
})

test('secreto equivocado → no_coincide', () => {
  const r = verificarFirma(CUERPO, firmar(CUERPO, OTRO, T), SECRETO, { ahora: T })
  assert.deepEqual(r, { ok: false, motivo: 'no_coincide' })
})

test('cuerpo tocado (un espacio) → no_coincide', () => {
  const r = verificarFirma(CUERPO.replace(':', ': '), firmar(CUERPO, SECRETO, T), SECRETO, { ahora: T })
  assert.equal(r.ok, false)
})

test('marca de tiempo vieja (más de 300 s) → caducada; en el límite vale', () => {
  const cab = firmar(CUERPO, SECRETO, T)
  assert.deepEqual(verificarFirma(CUERPO, cab, SECRETO, { ahora: T + 301 }), { ok: false, motivo: 'caducada' })
  assert.equal(verificarFirma(CUERPO, cab, SECRETO, { ahora: T + 300 }).ok, true)
  assert.deepEqual(verificarFirma(CUERPO, cab, SECRETO, { ahora: T - 301 }), { ok: false, motivo: 'caducada' })
})

test('varias v1 (rotación del secreto): vale si una coincide, en cualquier posición', () => {
  const buena = firmar(CUERPO, SECRETO, T).split(',')[1]
  const mala = firmar(CUERPO, OTRO, T).split(',')[1]
  assert.equal(verificarFirma(CUERPO, `t=${T},${mala},${buena}`, SECRETO, { ahora: T }).ok, true)
  assert.equal(verificarFirma(CUERPO, `t=${T},${buena},${mala},v0=abc`, SECRETO, { ahora: T }).ok, true)
  assert.equal(verificarFirma(CUERPO, `t=${T},${mala},${mala}`, SECRETO, { ahora: T }).ok, false)
})

test('cabeceras raras', () => {
  assert.deepEqual(verificarFirma(CUERPO, null, SECRETO), { ok: false, motivo: 'sin_cabecera' })
  assert.deepEqual(verificarFirma(CUERPO, 't=1', undefined), { ok: false, motivo: 'sin_secreto' })
  assert.deepEqual(verificarFirma(CUERPO, `t=${T}`, SECRETO, { ahora: T }), { ok: false, motivo: 'mal_formada' })
  assert.deepEqual(verificarFirma(CUERPO, 'v1=abc', SECRETO, { ahora: T }), { ok: false, motivo: 'mal_formada' })
  assert.deepEqual(verificarFirma(CUERPO, `t=abc,v1=${'0'.repeat(64)}`, SECRETO), { ok: false, motivo: 'mal_formada' })
  // v1 que no es hex de 64: no revienta, solo no coincide.
  assert.deepEqual(verificarFirma(CUERPO, `t=${T},v1=zz`, SECRETO, { ahora: T }), { ok: false, motivo: 'no_coincide' })
})
