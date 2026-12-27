import { test } from 'node:test'
import assert from 'node:assert/strict'
import { claveValida, salud, type Deps } from '../salud.ts'

const deps = (fila: Record<string, unknown>, mas: Partial<Deps> = {}): Deps => ({
  consulta: async () => [fila],
  zohoAcepta: async () => true,
  colas: ['(a)', '(b)'],
  stripe: { secreto: true, modo: 'live' },
  ...mas,
})

test('clave: solo la exacta, y sin clave configurada no entra nadie', () => {
  assert.equal(claveValida('Bearer abc', 'abc'), true)
  assert.equal(claveValida('Bearer abd', 'abc'), false)
  assert.equal(claveValida(null, 'abc'), false)
  assert.equal(claveValida('Bearer ', ''), false)
  assert.equal(claveValida('Bearer undefined', undefined), false)
})

test('cola: un solo lead de Robinson o «no llamar» ya es un fallo', async () => {
  const ok = await salud('cola', deps({ total: '554', robinson: '0', no_llamar: '0' }))
  assert.deepEqual(ok, { status: 200, cuerpo: { ok: true, total: 554, robinson: 0, noLlamar: 0 } })
  assert.equal((await salud('cola', deps({ total: '9', robinson: '1', no_llamar: '0' }))).cuerpo.ok, false)
  assert.equal((await salud('cola', deps({ total: '9', robinson: '0', no_llamar: '1' }))).cuerpo.ok, false)
})

test('stripe: falla con errores, sin secreto o en modo test', async () => {
  assert.equal((await salud('stripe', deps({ errores: '0' }))).cuerpo.ok, true)
  assert.equal((await salud('stripe', deps({ errores: '1' }))).cuerpo.ok, false)
  assert.equal((await salud('stripe', deps({ errores: '0' }, { stripe: { secreto: false, modo: 'live' } }))).cuerpo.ok, false)
  assert.equal((await salud('stripe', deps({ errores: '0' }, { stripe: { secreto: true, modo: 'test' } }))).cuerpo.ok, false)
})

test('un error no sale en la respuesta (podría llevar datos)', async () => {
  const callar = console.error
  console.error = () => {}
  try {
    const r = await salud('zoho', deps({}, { zohoAcepta: async () => { throw new Error('ana@ejemplo.es') } }))
    assert.deepEqual(r, { status: 503, cuerpo: { ok: false, motivo: 'no responde' } })
  } finally {
    console.error = callar
  }
  assert.equal((await salud('otra', deps({}))).status, 400)
})
