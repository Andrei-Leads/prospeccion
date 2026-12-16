/**
 * Pruebas de dinero, IVA y fechas de la app «Clientes» (`clientes/dinero.ts`).
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  desglosarIva,
  diaMadrid,
  esMes,
  euros,
  eurosCortos,
  fechaCorta,
  fechaHora,
  fechaLarga,
  mesCorto,
  mesLargo,
  mesMadrid,
} from '../clientes/dinero.ts'
import { nombreEnlace, nombrePlan } from '../clientes/planes.ts'

const NB = ' '

test('euros: dos decimales, coma, punto de miles, espacio duro', () => {
  assert.equal(euros(19), `19,00${NB}€`)
  assert.equal(euros(19.5), `19,50${NB}€`)
  assert.equal(euros(0.1 + 0.2), `0,30${NB}€`)
  assert.equal(euros(1234.5), `1.234,50${NB}€`)
  assert.equal(euros(1234567), `1.234.567,00${NB}€`)
  assert.equal(euros(-19), `−19,00${NB}€`)
  assert.equal(euros(0), `0,00${NB}€`)
})

test('eurosCortos: sin decimales si es redondo', () => {
  assert.equal(eurosCortos(19), `19${NB}€`)
  assert.equal(eurosCortos(1900), `1.900${NB}€`)
  assert.equal(eurosCortos(19.5), `19,50${NB}€`)
})

test('IVA: base = round(total/1,21, 2), IVA = total − base', () => {
  assert.deepEqual(desglosarIva(19), { total: 19, base: 15.7, iva: 3.3 })
  assert.deepEqual(desglosarIva(100), { total: 100, base: 82.64, iva: 17.36 })
  assert.deepEqual(desglosarIva(200), { total: 200, base: 165.29, iva: 34.71 })
  assert.deepEqual(desglosarIva(500), { total: 500, base: 413.22, iva: 86.78 })
  assert.deepEqual(desglosarIva(0.01), { total: 0.01, base: 0.01, iva: 0 })
  // La suma siempre cuadra al céntimo.
  for (let c = 1; c <= 5000; c += 7) {
    const d = desglosarIva(c / 100)
    assert.equal(Math.round(d.base * 100) + Math.round(d.iva * 100), c)
    assert.equal(Math.round(d.base * 100), Math.round((c * 100) / 121))
  }
})

test('fechas en hora de Madrid', () => {
  assert.equal(fechaCorta('2026-12-13T10:00:00Z'), '13 dic')
  assert.equal(fechaLarga('2026-12-13T10:00:00Z'), 'dom 13 dic 2026')
  // 23:30 UTC del 31/12 ya es 1 de enero en Madrid (UTC+1).
  assert.equal(fechaLarga('2026-12-31T23:30:00Z'), 'vie 1 ene 2027')
  assert.equal(diaMadrid('2026-12-31T23:30:00Z'), '2027-01-01')
  assert.equal(mesMadrid('2026-12-31T23:30:00Z'), '2027-01')
  // Verano (UTC+2).
  assert.equal(fechaHora('2026-07-01T22:05:00Z'), '2 jul, 00:05')
  // Un día suelto no se mueve de zona.
  assert.equal(fechaLarga('2026-03-29'), 'dom 29 mar 2026')
  assert.equal(fechaCorta(new Date('2026-08-15T12:00:00Z')), '15 ago')
  assert.throws(() => fechaCorta('no es fecha'), RangeError)
})

test('meses', () => {
  assert.equal(mesLargo('2026-12'), 'diciembre 2026')
  assert.equal(mesCorto('2026-01'), 'ene')
  assert.equal(esMes('2026-12'), true)
  assert.equal(esMes('2026-13'), false)
  assert.equal(esMes('2026-1'), false)
})

test('nombres de planes y enlaces', () => {
  assert.equal(nombrePlan('price_1UmDyMPWbSNeoAkn7sVUl3Et', 19, true), 'Web + mantenimiento')
  assert.equal(nombrePlan('price_1UmFOoPWbSNeoAknFnn8PSD7', 500, false), 'Diseño y puesta en marcha')
  // Precio desconocido (sandbox) con el mismo importe que uno conocido.
  assert.equal(nombrePlan('price_test_x', 19, true), 'Web + mantenimiento')
  assert.equal(nombrePlan(null, 200, false), 'Diseño y puesta en marcha')
  assert.equal(nombrePlan(null, 100, false), `Pago único de 100,00${NB}€`)
  assert.equal(nombrePlan('price_x', 29, true), `Cuota de 29,00${NB}€/mes`)
  assert.equal(nombrePlan(null, null, true), 'Cuota mensual')
  assert.equal(nombreEnlace('plink_1UmFXrPWbSNeoAknXroxLOrl'), 'Web por recomendación')
  assert.equal(nombreEnlace('plink_otro'), null)
  assert.equal(nombreEnlace('toString'), null)
})
