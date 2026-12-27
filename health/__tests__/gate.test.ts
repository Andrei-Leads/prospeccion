import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { check, discover, type List } from '../gate.ts'

const root = path.resolve(import.meta.dirname, '../..')
const real = () => JSON.parse(readFileSync(path.join(root, 'health/features.json'), 'utf8')) as List
const found = discover(root)
const exists = (f: string) => existsSync(path.join(root, f))
const run = (l: List) => check(l, found, exists)

test('la lista real pasa', () => assert.deepEqual(run(real()), []))

test('quitar cualquier entrada de la lista hace fallar la puerta', () => {
  for (const f of real().features) {
    const l = real()
    l.features = l.features.filter((x) => x.id !== f.id)
    assert.ok(run(l).some((e) => e.includes('is in the code but not in')), `sin «${f.id}» debería fallar`)
  }
})

test('quitar una sola cosa cubierta hace fallar la puerta', () => {
  real().features.forEach((f, i) => f.covers.forEach((c, k) => {
    const l = real()
    l.features[i].covers.splice(k, 1)
    assert.ok(run(l).some((e) => e.startsWith(`«${c}»`)), `sin «${c}» debería fallar`)
  }))
})

const broken: [string, (l: List) => void, string][] = [
  ['una página que ya no existe', (l) => l.features[0].covers.push('web:/nope'), 'no longer exists'],
  ['un comodín', (l) => l.features[0].covers.push('web:/clientes/*'), 'wildcard'],
  ['algo cubierto dos veces', (l) => l.features[0].covers.push('web:/login'), 'already in'],
  ['un id repetido', (l) => { l.features[1].id = l.features[0].id }, 'is repeated'],
  ['un test que no existe', (l) => l.features[0].tests.push('nope.test.ts'), 'does not exist'],
  ['una entrada sin test', (l) => { l.features[0].tests = [] }, 'needs a test'],
  ['nivel 1 sin plan B', (l) => { delete l.features[0].backup }, 'backup plan'],
  ['sin comprobación ni motivo', (l) => { delete l.features.find((f) => f.id === 'leads')!.noLive }, 'one of the two'],
  ['una ruta pública sin comprobación', (l) => { const f = l.features[0]; delete f.live; f.noLive = 'x' }, 'is public'],
  ['una página sin texto que la pruebe', (l) => { delete l.features.find((f) => f.id === 'app')!.live![0].match }, '«match»'],
  ['un tipo desconocido', (l) => { l.features[0].live![0].type = 'x' }, 'unknown type'],
  ['una frecuencia rara', (l) => { l.features[0].live![0].every = 7 }, 'must run every'],
]
for (const [name, spoil, msg] of broken) {
  test(`falla con ${name}`, () => {
    const l = real()
    spoil(l)
    assert.ok(run(l).some((e) => e.includes(msg)), run(l).join('\n') || 'no falló')
  })
}
