/**
 * Pruebas del orden de la lista.
 *
 * Lo que de verdad se está protegiendo aquí es una sola regla: **el dato que
 * falta nunca gana una ordenación**. Un negocio sin reseñas tiene la nota a 0
 * en la base, y si se ordenara como un cero, al pedir «peor valorados primero»
 * saldrían 124 negocios que a lo mejor son de los mejores candidatos.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leerOrden, escribirOrden, ordenar, siguienteOrden, ordenable, soloAbiertos, estaAbierto, vecino } from '../orden.ts'
import type { EstadoHorario } from '../horario.ts'

const abierto: EstadoHorario = { estado: 'abierto', cierraA: '20:00', minutosParaCierre: 300 }
const pronto: EstadoHorario = { estado: 'cierra_pronto', cierraA: '14:00', minutosParaCierre: 10 }
const cerradoHoy: EstadoHorario = { estado: 'cerrado_hoy', abreDia: 'lunes', abreA: '08:00' }
const sinHorario: EstadoHorario = { estado: 'sin_horario' }

const fila = (id: string, nota: number | null, nResenas: number, horario: EstadoHorario) => ({
  id,
  nota,
  nResenas,
  horario,
})

const ids = (fs: { id: string }[]) => fs.map((f) => f.id).join(' ')

test('sin orden devuelve la lista tal cual, sin copiarla en balde', () => {
  const l = [fila('a', 4, 10, abierto), fila('b', 5, 2, sinHorario)]
  assert.equal(ordenar(l, null), l)
})

test('reseñas descendente: la nota más alta primero', () => {
  const l = [fila('a', 3.5, 10, abierto), fila('b', 4.9, 10, abierto), fila('c', 4.1, 10, abierto)]
  assert.equal(ids(ordenar(l, { campo: 'resenas', desc: true })), 'b c a')
})

test('reseñas ascendente: la más baja primero', () => {
  const l = [fila('a', 3.5, 10, abierto), fila('b', 4.9, 10, abierto), fila('c', 4.1, 10, abierto)]
  assert.equal(ids(ordenar(l, { campo: 'resenas', desc: false })), 'a c b')
})

test('🔴 los «sin reseñas» van al final EN LAS DOS direcciones', () => {
  const l = [fila('sin', null, 0, abierto), fila('alta', 4.9, 10, abierto), fila('baja', 2.1, 10, abierto)]
  assert.equal(ids(ordenar(l, { campo: 'resenas', desc: true })), 'alta baja sin')
  // Esta es la que importa: sin la regla, «sin» saldría el primero como si
  // fuera un cero, y son 124 de los 674.
  assert.equal(ids(ordenar(l, { campo: 'resenas', desc: false })), 'baja alta sin')
})

test('a igual nota, primero quien la tiene sobre más reseñas', () => {
  const l = [fila('pocas', 5, 3, abierto), fila('muchas', 5, 200, abierto)]
  assert.equal(ids(ordenar(l, { campo: 'resenas', desc: true })), 'muchas pocas')
})

test('apertura descendente: abiertos, luego los que cierran pronto, luego cerrados', () => {
  const l = [fila('c', 4, 1, cerradoHoy), fila('a', 4, 1, abierto), fila('p', 4, 1, pronto)]
  assert.equal(ids(ordenar(l, { campo: 'abierto', desc: true })), 'a p c')
})

test('apertura ascendente: los cerrados primero', () => {
  const l = [fila('a', 4, 1, abierto), fila('c', 4, 1, cerradoHoy), fila('p', 4, 1, pronto)]
  assert.equal(ids(ordenar(l, { campo: 'abierto', desc: false })), 'c p a')
})

test('🔴 «sin horario» va al final en las dos direcciones: no es «más cerrado»', () => {
  const l = [fila('s', 4, 1, sinHorario), fila('a', 4, 1, abierto), fila('c', 4, 1, cerradoHoy)]
  assert.equal(ids(ordenar(l, { campo: 'abierto', desc: true })), 'a c s')
  assert.equal(ids(ordenar(l, { campo: 'abierto', desc: false })), 'c a s')
})

test('el 24 h cuenta como abierto', () => {
  const h24: EstadoHorario = { estado: 'abierto_24h' }
  const l = [fila('c', 4, 1, cerradoHoy), fila('h', 4, 1, h24)]
  assert.equal(ids(ordenar(l, { campo: 'abierto', desc: true })), 'h c')
})

test('los empates conservan el orden que traían de la cola', () => {
  const l = [fila('primero', 4, 5, abierto), fila('segundo', 4, 5, abierto), fila('tercero', 4, 5, abierto)]
  assert.equal(ids(ordenar(l, { campo: 'resenas', desc: true })), 'primero segundo tercero')
})

test('ordenar no toca la lista original', () => {
  const l = [fila('a', 1, 1, abierto), fila('b', 5, 1, abierto)]
  ordenar(l, { campo: 'resenas', desc: true })
  assert.equal(ids(l), 'a b')
})

test('los tres estados del clic: mejor arriba, al revés, y apagado', () => {
  const uno = siguienteOrden(null, 'resenas')
  assert.deepEqual(uno, { campo: 'resenas', desc: true })
  const dos = siguienteOrden(uno, 'resenas')
  assert.deepEqual(dos, { campo: 'resenas', desc: false })
  // El tercero devuelve el orden de la cola, que es la recomendación del
  // sistema: sin él, un clic de curiosidad te la quitaría para toda la tanda.
  assert.equal(siguienteOrden(dos, 'resenas'), null)
})

test('cambiar de columna empieza otra vez por «mejor arriba»', () => {
  const r = { campo: 'resenas', desc: false } as const
  assert.deepEqual(siguienteOrden(r, 'abierto'), { campo: 'abierto', desc: true })
})

test('la URL se lee y se escribe sin perder nada', () => {
  assert.deepEqual(leerOrden('resenas'), { campo: 'resenas', desc: true })
  assert.deepEqual(leerOrden('-abierto'), { campo: 'abierto', desc: false })
  assert.equal(escribirOrden({ campo: 'abierto', desc: true }), 'abierto')
  assert.equal(escribirOrden({ campo: 'resenas', desc: false }), '-resenas')
  assert.equal(escribirOrden(null), null)
})

test('una URL manipulada no rompe nada: se ignora', () => {
  assert.equal(leerOrden('DROP TABLE leads'), null)
  assert.equal(leerOrden(''), null)
  assert.equal(leerOrden(undefined), null)
  assert.equal(leerOrden('-inventado'), null)
})

test('`ordenable` trata el 0 sin reseñas como ausencia de dato', () => {
  assert.equal(ordenable(null, 0, null).nota, null)
  assert.equal(ordenable(4.5, 12, null).nota, 4.5)
  assert.equal(ordenable(null, 0, null).horario.estado, 'sin_horario')
})

test('«abiertos primero» activa el salto a abiertos; el resto de órdenes, no', () => {
  assert.equal(soloAbiertos(leerOrden('abierto')), true)
  assert.equal(soloAbiertos(leerOrden('-abierto')), false)
  assert.equal(soloAbiertos(leerOrden('resenas')), false)
  assert.equal(soloAbiertos(null), false)
})

test('«siguiente» salta los cerrados y los sin horario; null si no queda ninguno abierto', () => {
  const l = [fila('a', 4, 1, abierto), fila('b', 4, 1, cerradoHoy), fila('c', 4, 1, sinHorario), fila('d', 4, 1, pronto), fila('e', 4, 1, cerradoHoy)]
  const vale = (f: { horario: EstadoHorario }) => estaAbierto(f.horario)
  assert.equal(vecino(l, 0, 1, vale)?.id, 'd')
  assert.equal(vecino(l, 3, -1, vale)?.id, 'a')
  assert.equal(vecino(l, 3, 1, vale), null)
  assert.equal(vecino(l, 1, 1, () => true)?.id, 'c')
})
