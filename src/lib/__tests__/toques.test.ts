/**
 * Pruebas de lo que pinta la ficha a partir del horario y de los toques.
 *
 * La línea 🕐 se lee justo antes de marcar: si dijera «no llames el lunes»
 * de un negocio que abre el lunes, costaría llamadas. Lo que se protege es que
 * solo hable de lo que el horario dice de verdad.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cuandoNoLlamar, type Horario } from '../horario.ts'
import { relativo, tipoTelefono } from '../toques.ts'
import { tonoResultado } from '../resultados.ts'

const partido = (viernes: string[]): Horario => ({
  lunes: ['9:00–14:00', '16:00–19:00'],
  martes: ['9:00–14:00', '16:00–19:00'],
  miércoles: ['9:00–14:00', '16:00–19:00'],
  jueves: ['9:00–14:00', '16:00–19:00'],
  viernes,
  sábado: ['Cerrado'],
  domingo: ['Cerrado'],
})

test('hueco de la comida y viernes solo por la mañana', () => {
  assert.equal(cuandoNoLlamar(partido(['9:00–14:00'])), 'No llames de 14 a 16 ni el viernes por la tarde.')
})

test('solo el hueco cuando el viernes es como los demás', () => {
  assert.equal(cuandoNoLlamar(partido(['9:00–14:00', '16:00–19:00'])), 'No llames de 14 a 16.')
})

test('las medias horas se escriben', () => {
  const h: Horario = { lunes: ['8:30–14:00', '15:30–18:30'], martes: ['8:30–14:00', '15:30–18:30'] }
  assert.match(cuandoNoLlamar(h) ?? '', /^No llames de 14 a 15:30/)
})

test('un laborable cerrado se nombra; el fin de semana no', () => {
  const h = partido(['Cerrado'])
  assert.equal(cuandoNoLlamar(h), 'No llames de 14 a 16 ni el viernes.')
})

test('jornada continua sin nada que evitar, o sin horario: null', () => {
  const continua: Horario = { lunes: ['8:00–18:00'], martes: ['8:00–18:00'], miércoles: ['8:00–18:00'], jueves: ['8:00–18:00'], viernes: ['8:00–18:00'] }
  assert.equal(cuandoNoLlamar(continua), null)
  assert.equal(cuandoNoLlamar(null), null)
  assert.equal(cuandoNoLlamar({ sábado: ['10:00–14:00'] }), null)
})

test('24 horas no cuenta como cerrado', () => {
  const h: Horario = { lunes: ['Abierto 24 horas'], martes: ['Abierto 24 horas'], miércoles: ['Abierto 24 horas'], jueves: ['Abierto 24 horas'], viernes: ['Abierto 24 horas'] }
  assert.equal(cuandoNoLlamar(h), null)
})

test('fecha relativa de un toque', () => {
  assert.equal(relativo('2026-10-22', '2026-10-22'), 'hoy')
  assert.equal(relativo('2026-10-21', '2026-10-22'), 'ayer')
  assert.equal(relativo('2026-10-18', '2026-10-22'), 'hace 4 días')
  assert.equal(relativo('2026-10-01', '2026-10-22'), 'hace 3 semanas')
  assert.equal(relativo(null, '2026-10-22'), '')
})

test('móvil o fijo, con y sin prefijo', () => {
  assert.equal(tipoTelefono('34612345678'), 'movil')
  assert.equal(tipoTelefono('34911234567'), 'fijo')
  assert.equal(tipoTelefono('612345678'), 'movil')
  assert.equal(tipoTelefono('4420712345'), null)
  assert.equal(tipoTelefono(null), null)
})

test('tono del punto de cada resultado', () => {
  assert.equal(tonoResultado('no_interesado'), 'no')
  assert.equal(tonoResultado('no_llamar'), 'no')
  assert.equal(tonoResultado('buzon'), 'neutro')
  assert.equal(tonoResultado('contactado'), 'si')
  assert.equal(tonoResultado('pide_info'), 'si')
  assert.equal(tonoResultado('inventado'), 'neutro')
})
