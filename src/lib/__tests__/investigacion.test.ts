/**
 * Pruebas de la investigación previa.
 *
 * Los JSON de `data/fichas/` los escriben agentes con lo que encuentran en
 * internet. Lo que se protege aquí: que un archivo raro o a medias nunca rompa
 * la ficha, y que ningún enlace que no sea `http(s)` llegue a ser clicable.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizarInvestigacion, resumir } from '../investigacion.ts'

const completo = {
  lead_key: 'ChIJabc',
  posible_dueno: { nombre: ' Antonio Antúnez ', cargo: 'administrador único', fuente: 'BORME', confianza: 'Alta' },
  otros_nombres: [{ nombre: 'Manolo', contexto: 'instalador' }, { contexto: 'sin nombre' }],
  web: { tiene: 'solo_redes', urls: ['https://facebook.com/x', 'javascript:alert(1)', 'www.sin-esquema.es'] },
  se_dedica_a: ['persianas', '', 7, 'toldos'],
  forma_juridica: 'S.L.',
  cif: null,
  nota_llamada: 'Preguntar por Antonio.',
  avisos: ['Una reseña dice que el teléfono está mal', ''],
  template_sugerido: 'carpinteria-metalica-3',
  fuentes: ['https://borme.es/1', 'reseña de María G.'],
  fecha: '2026-10-22',
}

test('un archivo completo se normaliza entero', () => {
  const inv = normalizarInvestigacion(completo)
  assert.ok(inv)
  assert.equal(inv.dueno.nombre, 'Antonio Antúnez')
  assert.equal(inv.dueno.confianza, 'alta')
  assert.deepEqual(inv.otrosNombres, [{ nombre: 'Manolo', contexto: 'instalador' }])
  assert.deepEqual(inv.seDedicaA, ['persianas', 'toldos'])
  assert.equal(inv.cif, null)
  assert.equal(inv.template, 'carpinteria-metalica-3')
  assert.deepEqual(inv.avisos, ['Una reseña dice que el teléfono está mal'])
  // Las citas que no son enlace se conservan: se pintan como texto.
  assert.deepEqual(inv.fuentes, ['https://borme.es/1', 'reseña de María G.'])
})

test('en web.urls solo pasan enlaces http(s)', () => {
  const inv = normalizarInvestigacion(completo)
  assert.deepEqual(inv?.web.urls, ['https://facebook.com/x'])
})

test('«sí» con tilde y variantes cuentan como tiene web; lo desconocido, como sin comprobar', () => {
  const tiene = (t: unknown) => normalizarInvestigacion({ web: { tiene: t } })?.web.tiene
  assert.equal(tiene('sí'), 'si')
  assert.equal(tiene('SI'), 'si')
  assert.equal(tiene('solo redes'), 'solo_redes')
  assert.equal(tiene('quizá'), null)
})

test('una confianza inventada no se pinta', () => {
  const inv = normalizarInvestigacion({ posible_dueno: { nombre: 'Ana', confianza: 'segurísimo' } })
  assert.equal(inv?.dueno.confianza, null)
})

test('vacío, array o basura dan null; nunca una excepción', () => {
  for (const crudo of [null, undefined, {}, [], 'texto', 42]) {
    assert.equal(normalizarInvestigacion(crudo), null)
  }
})

test('campos con forma equivocada se ignoran sin tumbar el resto', () => {
  const inv = normalizarInvestigacion({ posible_dueno: 'Juan', web: ['x'], se_dedica_a: 'rejas', nota_llamada: 'Ok' })
  assert.ok(inv)
  assert.equal(inv.dueno.nombre, null)
  assert.deepEqual(inv.web, { tiene: null, urls: [] })
  assert.deepEqual(inv.seDedicaA, [])
  assert.equal(inv.notaLlamada, 'Ok')
})

test('el resumen de la lista lleva lo justo', () => {
  const inv = normalizarInvestigacion(completo)
  assert.ok(inv)
  assert.deepEqual(resumir(inv), {
    dueno: 'Antonio Antúnez',
    confianza: 'alta',
    tieneWeb: 'solo_redes',
    seDedicaA: ['persianas', 'toldos'],
    calidadWeb: null,
  })
})

test('evaluación de la web (leads con web): valida calidad, booleanos, año y enlaces', () => {
  const inv = normalizarInvestigacion({
    lead_key: 'x',
    evaluacion_web: {
      url: 'javascript:alert(1)',
      calidad: 'MALA',
      carga: true,
      https: 'no',
      movil: false,
      anio: 2014,
      problemas: ['sin HTTPS', '', 3],
      pitch: ' Ofrecer la versión nueva ',
    },
  })
  assert.ok(inv)
  assert.deepEqual(inv.evaluacionWeb, {
    url: null,
    calidad: 'mala',
    carga: true,
    https: null,
    movil: false,
    anio: 2014,
    problemas: ['sin HTTPS'],
    pitch: 'Ofrecer la versión nueva',
  })
  assert.equal(resumir(inv).calidadWeb, 'mala')
  assert.equal(normalizarInvestigacion({ lead_key: 'y' })?.evaluacionWeb, null)
  assert.equal(normalizarInvestigacion({ lead_key: 'z', evaluacion_web: { calidad: 'regular', anio: 1850 } })?.evaluacionWeb?.calidad, null)
})
