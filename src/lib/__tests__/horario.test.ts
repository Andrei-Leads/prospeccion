import test from 'node:test'
import assert from 'node:assert/strict'
import { estadoHorario, textoHorario, type Horario } from '../horario.ts'

// Agosto de 2026 va en CEST (UTC+2), así que la hora de Madrid es la UTC + 2.
// El lunes 2026-08-31 es lunes de verdad; sobre esa semana se monta todo.
const madrid = (iso: string) => new Date(`${iso}:00.000Z`)

// Horario partido real, copiado de un lead de la base.
const PARTIDO: Horario = {
  lunes:     ['10:30–13:30', '17:00–20:00'],
  martes:    ['10:30–13:30', '17:00–20:00'],
  miércoles: ['10:30–13:30', '17:00–20:00'],
  jueves:    ['10:30–13:30', '17:00–20:00'],
  viernes:   ['10:30–13:30'],
  sábado:    ['Cerrado'],
  domingo:   ['Cerrado'],
}

test('abierto por la mañana, con su hora de cierre', () => {
  const e = estadoHorario(PARTIDO, madrid('2026-08-31T09:00')) // lunes 11:00
  assert.equal(e.estado, 'abierto')
  assert.equal(e.estado === 'abierto' && e.cierraA, '13:30')
})

test('el hueco de la comida NO es "cerrado hoy": vuelve a abrir', () => {
  const e = estadoHorario(PARTIDO, madrid('2026-08-31T13:00')) // lunes 15:00
  assert.equal(e.estado, 'cerrado_ahora')
  assert.equal(e.estado === 'cerrado_ahora' && e.abreA, '17:00')
  assert.equal(textoHorario(e), 'Cerrado ahora · abre a las 17:00')
})

test('avisa cuando quedan menos de 30 minutos para cerrar', () => {
  const e = estadoHorario(PARTIDO, madrid('2026-08-31T11:20')) // lunes 13:20
  assert.equal(e.estado, 'cierra_pronto')
  assert.equal(e.estado === 'cierra_pronto' && e.minutosParaCierre, 10)
})

test('justo en el minuto de apertura ya cuenta como abierto', () => {
  assert.equal(estadoHorario(PARTIDO, madrid('2026-08-31T08:30')).estado, 'abierto')
})

test('justo en el minuto de cierre ya está cerrado', () => {
  assert.equal(estadoHorario(PARTIDO, madrid('2026-08-31T11:30')).estado, 'cerrado_ahora')
})

test('el viernes por la tarde ya no abre: salta al lunes', () => {
  const e = estadoHorario(PARTIDO, madrid('2026-09-04T17:00')) // viernes 19:00
  assert.equal(e.estado, 'cerrado_hoy')
  assert.equal(e.estado === 'cerrado_hoy' && e.abreDia, 'lunes')
  assert.equal(e.estado === 'cerrado_hoy' && e.abreA, '10:30')
})

test('el sábado, con el domingo también cerrado, apunta al lunes', () => {
  const e = estadoHorario(PARTIDO, madrid('2026-09-05T10:00')) // sábado 12:00
  assert.equal(e.estado, 'cerrado_hoy')
  assert.equal(e.estado === 'cerrado_hoy' && e.abreDia, 'lunes')
})

test('antes de abrir, el mismo día, es "cerrado ahora"', () => {
  const e = estadoHorario(PARTIDO, madrid('2026-08-31T06:00')) // lunes 08:00
  assert.equal(e.estado, 'cerrado_ahora')
  assert.equal(e.estado === 'cerrado_ahora' && e.abreA, '10:30')
})

test('"Abierto 24 horas" tiene su propio estado', () => {
  const h: Horario = { lunes: ['Abierto 24 horas'] }
  assert.equal(estadoHorario(h, madrid('2026-08-31T01:00')).estado, 'abierto_24h')
})

test('sin datos de horario NO es lo mismo que cerrado', () => {
  assert.equal(estadoHorario(null).estado, 'sin_horario')
  assert.equal(estadoHorario({}).estado, 'sin_horario')
})

test('con datos pero cerrado todos los días, es cerrado, no "sin horario"', () => {
  const h: Horario = { lunes: ['Cerrado'], martes: ['Cerrado'] }
  const e = estadoHorario(h, madrid('2026-08-31T09:00'))
  assert.equal(e.estado, 'cerrado_hoy')
  assert.equal(e.estado === 'cerrado_hoy' && e.abreDia, null)
  assert.equal(textoHorario(e), 'Cerrado')
})

test('un tramo que cruza la medianoche sigue abierto de madrugada', () => {
  const h: Horario = { lunes: ['22:00–06:00'] }
  const e = estadoHorario(h, madrid('2026-09-01T00:00')) // martes 02:00
  assert.equal(e.estado, 'abierto')
  assert.equal(e.estado === 'abierto' && e.cierraA, '06:00')
})

test('el tramo del domingo por la noche da la vuelta a la semana', () => {
  const h: Horario = { domingo: ['22:00–06:00'] }
  const e = estadoHorario(h, madrid('2026-08-31T01:00')) // lunes 03:00
  assert.equal(e.estado, 'abierto')
})

test('acepta el guion normal además del guion medio', () => {
  const h: Horario = { lunes: ['09:00-14:00'] }
  assert.equal(estadoHorario(h, madrid('2026-08-31T08:00')).estado, 'abierto')
})

test('un valor con una forma que no reconocemos se ignora sin romper', () => {
  const h: Horario = { lunes: ['Consultar', '10:30–13:30'] }
  assert.equal(estadoHorario(h, madrid('2026-08-31T09:00')).estado, 'abierto')
})

test('la hora es la de Madrid, no la del servidor en UTC', () => {
  // 23:30 UTC del domingo es ya lunes 01:30 en Madrid. Si se leyera la hora
  // del servidor, el día saldría equivocado.
  const h: Horario = { lunes: ['01:00–04:00'] }
  assert.equal(estadoHorario(h, madrid('2026-08-30T23:30')).estado, 'abierto')
})
