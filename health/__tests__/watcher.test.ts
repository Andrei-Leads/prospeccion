/** El vigilante con reloj, base y respuestas de mentira. Nunca toca Slack ni servicios reales. */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
// @ts-expect-error: los tipos de Node 20 no traen node:sqlite (Node 22 sí lo trae)
import { DatabaseSync } from 'node:sqlite'
import path from 'node:path'
import test from 'node:test'
import { runCheck } from '../watcher/src/checks.ts'
import { downtime, uptime } from '../watcher/src/page.ts'
import { checksOf, pass, type Deps } from '../watcher/src/run.ts'
import { addDays, madrid, startOfDay } from '../watcher/src/time.ts'
import { emptyState, type Check, type DB, type Env, type List, type Stmt } from '../watcher/src/types.ts'
import { handle } from '../watcher/src/web.ts'

const list = JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../features.json'), 'utf8')) as List
const MIN = 60_000
const SECRETS = {
  SLACK_WEBHOOK_URL: 'https://hooks.slack.com/services/TOPSECRET',
  SALUD_CLAVE: 'secret-salud', STRIPE_READ_KEY: 'secret-stripe', GITHUB_TOKEN: 'secret-github', TEST_PASSWORD: 'secret-test',
}

function fakeDB(): DB {
  const db = new DatabaseSync(':memory:')
  type Fake = Stmt & { exec(): void }
  const stmt = (sql: string, v: (string | number)[] = []): Fake => ({
    bind: (...x) => stmt(sql, x as (string | number)[]),
    first: async <T>() => (db.prepare(sql).get(...v) as T) ?? null,
    all: async <T>() => ({ results: db.prepare(sql).all(...v) as T[] }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...v).changes) } }),
    exec: () => void db.prepare(sql).run(...v),
  })
  return { prepare: (sql) => stmt(sql), batch: async (s) => s.forEach((x) => (x as Fake).exec()) }
}

/** Un mundo de mentira: todo va bien salvo lo que el test rompa. */
function world(at: string, env: Partial<Env> = {}) {
  const w = {
    now: Date.parse(at),
    slack: [] as string[],
    slackStatus: 200,
    calls: [] as string[],
    buildOk: true,
    buildMinutes: 10,
    builds: [] as number[],
    broken: new Map<string, () => Response | Promise<Response>>(),
    env: { ...SECRETS, ...env, DB: fakeDB() } as Env,
    async run(manual = false) { return pass(w.env, w.deps, manual) },
    async go(minutes: number) {
      for (let t = 0; t < minutes; t += 5) { await w.run(); w.now += 5 * MIN }
    },
    get: (p: string, init?: RequestInit) => handle(new Request(`https://status.test${p}`, init), w.env, w.deps),
    deps: null as unknown as Deps,
  }
  const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status })
  const answer = (url: string, init?: RequestInit): Response | Promise<Response> => {
    for (const [k, f] of w.broken) if (url.includes(k)) return f()
    const u = new URL(url)
    if (u.host === 'hooks.slack.com') {
      if (w.slackStatus === 200) w.slack.push(JSON.parse(String(init?.body)).text)
      return new Response(w.slackStatus === 200 ? 'ok' : 'no_service', { status: w.slackStatus })
    }
    if (u.host === 'api.github.com') {
      if (init?.method === 'POST') return json({ workflow_run_id: w.builds.push(w.now) })
      const started = w.builds[Number(u.pathname.split('/')[6]) - 1]
      const done = w.now - started >= w.buildMinutes * MIN
      return json({ jobs: [{ status: done ? 'completed' : 'in_progress', conclusion: done ? (w.buildOk ? 'success' : 'failure') : null, steps: [{ name: 'Build', conclusion: w.buildOk ? 'success' : 'failure' }] }] })
    }
    if (u.host === 'api.stripe.com') {
      if (u.pathname === '/v1/events') return json({ data: [] })
      if (u.pathname === '/v1/webhook_endpoints') return json({ data: [{ url: `${list.site}/api/stripe/webhook`, status: 'enabled' }] })
      return u.pathname.startsWith('/v1/payment_links/') ? json({ active: true }) : json({ data: [{}] })
    }
    if (u.pathname.startsWith('/rehearsal')) return new Response('', { status: 307, headers: { location: '/login' } })
    if (u.pathname === '/login') return new Response('<input type="password">')
    if (u.pathname === '/api/salud') return json({ ok: true })
    if (u.pathname === '/api/stripe/webhook') return json({ error: 'sin_cabecera' }, 400)
    return u.pathname.startsWith('/api/') ? json({}, 401) : new Response('', { status: 307, headers: { location: '/login' } })
  }
  w.deps = { list, now: () => w.now, wait: async () => {}, fetch: async (url, init) => { w.calls.push(url); return answer(url, init) } }
  return w
}
const down = () => new Response('', { status: 500 })
const winter = '2026-12-28T00:00:00+01:00'

test('un día sano: 288 pasadas, todo mirado y un solo mensaje, a las 15:00', async () => {
  const w = world(winter)
  let sentAt = ''
  for (let i = 0; i < 288; i++) {
    const before = w.slack.length
    await w.run()
    if (w.slack.length > before) sentAt = madrid(w.now).time
    w.now += 5 * MIN
  }
  assert.equal(w.slack.length, 1)
  assert.match(w.slack[0], /Everything works/)
  assert.doesNotMatch(w.slack[0], /<!channel>/)
  assert.equal(sentAt, '15:00')
  assert.equal(w.builds.length, 1)
  assert.equal(madrid(w.builds[0]).time, '14:30')
  const day = await (await w.get('/2026-12-28.json')).json() as { runs: number; checks: { id: string; ok: number; failed: number }[] }
  assert.equal(day.runs, 288)
  assert.deepEqual(day.checks.map((c) => c.id).sort(), checksOf(list).map((c) => c.id).sort())
  for (const c of day.checks) assert.ok(c.ok >= 1 && c.failed === 0, c.id)
  assert.equal(day.checks.find((c) => c.id === 'app-login')!.ok, 288)
  assert.equal(day.checks.find((c) => c.id === 'zoho')!.ok, 24)
})

test('también el día del cambio de hora llega a las 15:00 de España', async () => {
  const w = world('2027-03-28T14:55:00+02:00')
  await w.run()
  assert.equal(w.slack.length, 0)
  w.now += 5 * MIN
  await w.run()
  w.now += 5 * MIN
  await w.run()
  assert.equal(w.slack.length, 1)
})

test('un fallo suelto no avisa; dos, un aviso; arreglado, otro', async () => {
  const w = world(winter)
  await w.go(5)
  w.broken.set('/login', down)
  await w.go(5)
  w.broken.clear()
  await w.go(10)
  assert.equal(w.slack.length, 0)
  w.broken.set('/login', down)
  await w.go(5)
  assert.equal(w.slack.length, 0)
  await w.go(55)
  assert.equal(w.slack.length, 1)
  assert.match(w.slack[0], /<!channel> 🔴[\s\S]*The app opens[\s\S]*it answers 500[\s\S]*Meanwhile/)
  w.broken.clear()
  await w.go(30)
  assert.equal(w.slack.length, 2)
  assert.match(w.slack[1], /🟢[\s\S]*The app opens[\s\S]*1 h 0 min/)
})

test('una página que abre sin su texto falla', async () => {
  const w = world(winter)
  w.broken.set('/login', () => new Response('<h1>Oops</h1>'))
  await w.go(10)
  assert.match(w.slack[0], /key text is missing/)
})

test('con algo roto, el mensaje de las 15:00 llega y lo dice', async () => {
  const w = world('2026-12-28T14:40:00+01:00')
  w.broken.set('parte=zoho', down)
  await w.go(25)
  assert.equal(w.slack.length, 2)
  assert.match(w.slack[1], /🔴 \*1 of 10 checks are failing[\s\S]*Zoho/)
})

test('Slack no responde: el aviso llega después y la página lo dice', async () => {
  const w = world(winter)
  await w.go(5)
  w.broken.set('/login', down)
  w.slackStatus = 404
  await w.go(15)
  const r = await w.get('/')
  assert.equal(r.status, 503)
  assert.match(await r.text(), /Slack alerts don&#39;t work/)
  w.slackStatus = 200
  await w.go(5)
  assert.equal(w.slack.length, 1)
  assert.equal((await w.get('/')).status, 200)
})

test('Slack rechaza el mensaje diario: se reintenta', async () => {
  const w = world('2026-12-28T15:00:00+01:00')
  w.slackStatus = 500
  await w.go(15) // la web de prueba termina a las 15:10
  w.slackStatus = 200
  await w.go(15)
  assert.equal(w.slack.length, 1)
})

test('el vigilante parado da 503, nunca verde', async () => {
  const w = world(winter)
  assert.equal((await w.get('/')).status, 503)
  await w.go(5)
  w.now += 24 * MIN
  assert.equal((await w.get('/')).status, 200)
  w.now += 3 * MIN
  const r = await w.get('/')
  assert.equal(r.status, 503)
  assert.match(await r.text(), /The watcher stopped/)
})

test('la página solo es verde si se ha mirado todo', async () => {
  const w = world(winter)
  await w.go(5)
  assert.match(await (await w.get('/')).text(), /1 check has not run yet/) // la web de prueba, hasta las 14:30
  await w.go(15 * 60)
  assert.match(await (await w.get('/')).text(), /<h1>.*Everything works/)
  assert.equal((await (await w.get('/status.json')).json() as { ok: boolean }).ok, true)
})

test('lo que falta por configurar no avisa, pero sale en el mensaje diario', async () => {
  const w = world('2026-12-28T14:50:00+01:00', { STRIPE_READ_KEY: undefined })
  await w.go(15)
  assert.equal(w.slack.length, 1)
  assert.match(w.slack[0], /🟡[\s\S]*not checked yet: STRIPE_READ_KEY is missing/)
})

test('al añadir una clave que faltaba, se mira en la pasada siguiente', async () => {
  const w = world(winter, { STRIPE_READ_KEY: undefined })
  await w.go(5)
  w.env.STRIPE_READ_KEY = SECRETS.STRIPE_READ_KEY
  await w.go(5)
  const { checks } = await (await w.get('/status.json')).json() as { checks: { id: string; ok: boolean | null }[] }
  assert.equal(checks.find((c) => c.id === 'stripe-links')!.ok, true)
})

test('una clave que desaparece es un fallo, no un «arreglado»', async () => {
  const w = world(winter)
  await w.go(60)
  delete w.env.STRIPE_READ_KEY
  await w.go(70)
  assert.equal(w.slack.length, 1)
  assert.match(w.slack[0], /🔴[\s\S]*STRIPE_READ_KEY is missing/)
})

test('el filtro de robots de Vercel solo avisa tras una hora', async () => {
  const w = world(winter)
  w.broken.set('/login', () => new Response('', { status: 403, headers: { 'x-vercel-mitigated': 'challenge' } }))
  await w.go(60)
  assert.equal(w.slack.length, 0)
  await w.go(5)
  assert.equal(w.slack.length, 1)
})

test('un filtro de robots seguido de un fallo suelto no avisa', async () => {
  const w = world(winter)
  w.broken.set('/login', () => new Response('', { status: 403, headers: { 'x-vercel-mitigated': 'challenge' } }))
  await w.go(15)
  w.broken.set('/login', down)
  await w.go(5)
  w.broken.clear()
  await w.go(5)
  assert.equal(w.slack.length, 0)
})

test('la web de prueba falla dos veces: un aviso, con el paso', async () => {
  const w = world('2026-12-28T14:30:00+01:00')
  w.buildOk = false
  await w.go(60)
  assert.equal(w.builds.length, 2)
  const red = w.slack.filter((t) => t.includes('<!channel>'))
  assert.equal(red.length, 1)
  assert.match(red[0], /stopped at step «Build»/)
  w.buildOk = true
  await w.go(24 * 60)
  assert.equal(w.slack.filter((t) => t.includes('🟢')).length, 1)
})

test('GitHub no arranca la prueba: se reintenta y avisa', async () => {
  const w = world('2026-12-28T14:30:00+01:00')
  w.broken.set('/dispatches', () => new Response('', { status: 403 }))
  await w.go(15)
  assert.equal(w.slack.length, 1)
  assert.match(w.slack[0], /did not start the test build/)
})

test('una prueba que no termina en 40 minutos es un fallo', async () => {
  const w = world('2026-12-28T14:30:00+01:00')
  w.buildMinutes = 999
  await w.go(110)
  assert.ok(w.slack.some((t) => t.includes('🔴') && t.includes('did not finish in 40 minutes')))
})

test('el mensaje diario espera a la web de prueba, como mucho hasta las 15:20', async () => {
  const w = world('2026-12-28T14:30:00+01:00')
  w.buildMinutes = 999
  await w.go(50)
  assert.equal(w.slack.length, 0)
  await w.go(5)
  assert.match(w.slack[0], /still running/)
})

test('«Test now»: con contraseña mira todo, escribe en Slack y construye la web', async () => {
  const w = world('2026-12-28T10:00:00+01:00')
  const press = (password: string) => w.get('/test', { method: 'POST', body: new URLSearchParams({ password }) })
  assert.equal((await press('no')).status, 403)
  assert.equal(w.calls.length, 0)
  const r = await press('secret-test')
  assert.equal(r.status, 200)
  assert.match(await r.text(), /Test done/)
  assert.match(w.slack[0], /🧪[\s\S]*9 of 9 quick checks work[\s\S]*website build has started/)
  w.now += 5 * MIN
  await w.go(10)
  assert.match(w.slack[1], /🧪[\s\S]*it works/)
  // Y no quita la prueba de las 14:30.
  await w.go(5 * 60)
  assert.equal(w.builds.length, 2)
})

test('dos pasadas a la vez no se pisan', async () => {
  const w = world(winter)
  const [a, b] = await Promise.all([w.run(true), w.run(true)])
  assert.equal([a, b].filter(Boolean).length, 1)
})

test('ni secretos ni datos personales en la página, el registro o Slack', async () => {
  const w = world('2026-12-28T14:50:00+01:00')
  const leak = () => new Response('Error: Pepe Pérez pepe@example.com +34600111222', { status: 500 })
  for (const k of ['/login', '/api/salud', '/api/stripe/webhook', 'api.stripe.com']) w.broken.set(k, leak)
  w.broken.set('/api/menu', () => { throw new Error('secret-salud pepe@example.com') })
  await w.go(30)
  const all = [...w.slack, ...await Promise.all(['/', '/status.json', '/2026-12-28', '/2026-12-28.json'].map(async (p) => (await w.get(p)).text()))].join('\n')
  assert.match(all, /it answers 500/)
  for (const x of [...Object.values(SECRETS), 'TOPSECRET', 'Pepe', 'pepe@', '600111222']) assert.ok(!all.includes(x), `se ha colado ${x}`)
})

test('una caída que cruza la medianoche cuenta en los dos días', () => {
  const s = emptyState()
  s.incidents = [{ id: 'x', since: Date.parse('2026-12-27T23:30:00+01:00'), until: Date.parse('2026-12-28T00:45:00+01:00'), why: '' }]
  const b = downtime(s, 'x', new Set(['2026-12-27', '2026-12-28']), '2026-12-28', 3, Date.parse('2026-12-28T12:00:00+01:00'))
  assert.deepEqual(b.map((d) => d.min), [null, 30, 45])
  assert.notEqual(uptime(b), '100%')
  assert.equal(uptime([...Array(89)].map(() => ({ day: '', min: 0 as number | null })).concat({ day: '', min: 1 })), '99.99%')
})

test('los días de España empiezan bien con el cambio de hora', () => {
  assert.equal(startOfDay('2026-12-28'), Date.parse('2026-12-27T23:00:00Z'))
  assert.equal(startOfDay('2026-07-01'), Date.parse('2026-06-30T22:00:00Z'))
  assert.equal(startOfDay('2027-03-28'), Date.parse('2027-03-27T23:00:00Z'))
  assert.equal(addDays('2027-03-28', 1), '2027-03-29')
})

test('el ensayo avisa en rojo y en verde y no deja nada en el historial', async () => {
  const w = world(winter)
  await w.go(5)
  w.env.SITE = `${list.site}/rehearsal`
  await w.go(15)
  assert.equal(w.slack.length, 1)
  assert.match(w.slack[0], /🔴 🎭 REHEARSAL/)
  assert.match(await (await w.get('/')).text(), /the real site is not being watched/)
  delete w.env.SITE
  await w.go(10)
  assert.equal(w.slack.length, 2)
  assert.match(w.slack[1], /🟢 🎭 REHEARSAL OVER/)
  const page = await (await w.get('/')).text()
  assert.match(page, /Incidents, last 14 days<\/h2><p class="soft">None/)
  const day = await (await w.get('/2026-12-28.json')).json() as { failures: unknown[] }
  assert.deepEqual(day.failures, [])
})

test('una comprobación que sale de la lista se olvida', async () => {
  const w = world(winter)
  w.broken.set('/login', down)
  await w.go(10)
  w.deps.list = { ...list, features: list.features.filter((f) => f.id !== 'app') }
  await w.go(5)
  assert.doesNotMatch(await (await w.get('/')).text(), /broken/)
})

test('cada comprobación ve lo que tiene que ver', async () => {
  const w = world(winter)
  const cases: [string, string, () => Response, RegExp][] = [
    ['app-private', '/api/tickets', () => new Response('{}'), /\/api\/tickets answers 200/],
    ['app-private', '/clientes', () => new Response('hola'), /\/clientes answers 200/],
    ['app-private', '/clientes', () => new Response('', { status: 307, headers: { location: '/otra' } }), /\/clientes answers 307/],
    ['stripe-delivery', '/v1/events', () => new Response('{"data":[{}]}'), /could not deliver/],
    ['stripe-links', '/v1/payment_links/', () => new Response('{"active":false}'), /payment link 1 is switched off/],
    ['stripe-links', '/v1/promotion_codes', () => new Response('{"data":[]}'), /WEBINCLUIDA/],
    ['stripe-links', '/v1/webhook_endpoints', () => new Response('{"data":[]}'), /CRM address is switched off/],
    ['stripe-links', '/v1/webhook_endpoints', () => new Response(JSON.stringify({ data: [{ url: `${list.site}/api/stripe/webhook`, status: 'disabled' }] })), /CRM address is switched off/],
    ['stripe-errors', 'parte=stripe', () => new Response('{"ok":false,"secreto":true,"modo":"test"}'), /test mode/],
    ['stripe-errors', 'parte=stripe', () => new Response('{"ok":false,"secreto":true,"modo":"live","errores":2}'), /2 Stripe messages/],
    ['stripe-webhook', '/api/stripe/webhook', () => new Response('{"error":"sin_secreto"}', { status: 500 }), /STRIPE_WEBHOOK_SECRET/],
    ['zoho', 'parte=zoho', () => new Response('{"ok":false}'), /without permission to send/],
    ['call-list', 'parte=cola', () => new Response('{"ok":false,"robinson":3,"noLlamar":1}'), /3 from Lista Robinson and 1/],
    ['app-database', 'parte=bd', () => new Response('', { status: 401 }), /SALUD_CLAVE/],
  ]
  const by = (id: string) => checksOf(list).find((c) => c.id === id) as Check
  for (const [id, url, answer, why] of cases) {
    w.broken.clear()
    assert.equal((await runCheck(by(id), w.env, list.site, w.deps.fetch, w.now)).ok, true, `${id} sano`)
    w.broken.set(url, answer)
    const r = await runCheck(by(id), w.env, list.site, w.deps.fetch, w.now)
    assert.equal(r.ok, false, id)
    assert.match(r.why!, why)
  }
})
