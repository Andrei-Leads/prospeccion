/**
 * Pruebas de la marca «🌐 Web mejorable». Lo que se protege: que un motivo
 * inventado no se guarde y que ninguna URL que no sea http(s) sea clicable.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizarUrl, normalizarWebMejorable } from '../web-mejorable.ts'

test('acepta una marca válida y recorta los textos', () => {
  const m = normalizarWebMejorable({ motivo: 'no_funciona', url: 'ejemplo.es', nota: '  da error 500  ' }, '2026-11-23')
  assert.deepEqual(m, { motivo: 'no_funciona', url: 'https://ejemplo.es/', nota: 'da error 500', fecha: '2026-11-23' })
})

test('rechaza motivos desconocidos o ausentes', () => {
  assert.equal(normalizarWebMejorable({ motivo: 'inventado' }, '2026-11-23'), null)
  assert.equal(normalizarWebMejorable({}, '2026-11-23'), null)
  assert.equal(normalizarWebMejorable(null, '2026-11-23'), null)
})

test('la fecha del archivo manda; sin fecha válida ni por defecto, no hay marca', () => {
  assert.equal(normalizarWebMejorable({ motivo: 'otro', fecha: '2026-01-02' }, '2026-11-23')?.fecha, '2026-01-02')
  assert.equal(normalizarWebMejorable({ motivo: 'otro', fecha: 'ayer' }), null)
})

test('solo http(s): un javascript: nunca llega a enlace', () => {
  assert.equal(normalizarUrl('javascript:alert(1)'), null)
  assert.equal(normalizarUrl('ftp://x.es'), null)
  assert.equal(normalizarUrl('http://x.es/a'), 'http://x.es/a')
  assert.equal(normalizarUrl('   '), null)
})
