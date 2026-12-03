/**
 * Pruebas de la búsqueda por teléfono: cualquier formato del mismo número
 * tiene que llevar al mismo lead, y un trozo no puede abrir una ficha a ciegas.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buscarTelefono, claveExacta, limpiar, type FilaTelefono } from '../telefono.ts'

const indice: FilaTelefono[] = [
  ['34635489012', 'A', 'Fontanería Pepe', 'Almussafes', 'nuevo'],
  ['34961343020', 'B', 'Cadena sede 1', 'Valencia', 'nuevo'],
  ['34961343020', 'C', 'Cadena sede 2', 'Paterna', 'en_cadencia'],
  ['447399532533', 'D', 'Extranjero', 'Londres', 'nuevo'],
  ['34692174825', 'E', 'Otro', 'Sueca', 'nuevo'],
]

test('limpiar quita todo lo que no es dígito y el 00 internacional', () => {
  assert.equal(limpiar('+34 635 48 90 12'), '34635489012')
  assert.equal(limpiar('0034 635.48.90.12'), '34635489012')
  assert.equal(limpiar('(635) 48-90-12'), '635489012')
})

test('claveExacta: mismos dígitos en cualquier formato', () => {
  for (const t of ['635489012', '635 48 90 12', '635.48.90.12', '+34635489012', '+34 635 48 90 12', '0034635489012', '34635489012']) {
    assert.equal(claveExacta(t), '34635489012', t)
  }
  assert.equal(claveExacta('63548'), null)
  assert.equal(claveExacta('+44 7399 532533'), '447399532533')
})

test('número completo con un solo lead → exacto con una fila', () => {
  const r = buscarTelefono(indice, '+34 635 48 90 12')
  assert.equal(r.exacto, true)
  assert.deepEqual(r.filas.map((f) => f[1]), ['A'])
})

test('número compartido por dos leads → exacto con las dos', () => {
  const r = buscarTelefono(indice, '961 34 30 20')
  assert.equal(r.exacto, true)
  assert.deepEqual(r.filas.map((f) => f[1]), ['B', 'C'])
})

test('trozo del número → candidatos, nunca exacto', () => {
  const r = buscarTelefono(indice, '4890')
  assert.equal(r.exacto, false)
  assert.deepEqual(r.filas.map((f) => f[1]), ['A'])
  assert.equal(buscarTelefono(indice, '+34 635').filas[0][1], 'A')
})

test('menos de 4 dígitos no busca; número desconocido no encuentra', () => {
  assert.equal(buscarTelefono(indice, '635').total, 0)
  assert.equal(buscarTelefono(indice, 'hola').total, 0)
  const r = buscarTelefono(indice, '611 111 111')
  assert.equal(r.exacto, true)
  assert.equal(r.total, 0)
})

test('extranjero por su número completo', () => {
  assert.deepEqual(buscarTelefono(indice, '+44 7399 532533').filas.map((f) => f[1]), ['D'])
})
