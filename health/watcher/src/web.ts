import { dayLog, dayPage, doc, overview, statusPage, testPage } from './page.ts'
import { pass, type Deps } from './run.ts'
import { days, load, logOf, setup } from './store.ts'
import { addDays, madrid } from './time.ts'
import type { Env } from './types.ts'

const HEAD = {
  'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
}
const html = (body: string, status = 200) => new Response(body, { status, headers: { ...HEAD, 'Content-Type': 'text/html; charset=utf-8' } })
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body, null, 2), { status, headers: { ...HEAD, 'Content-Type': 'application/json' } })

async function same(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([a, b].map(async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))))
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i]
  return diff === 0
}

export async function handle(req: Request, env: Env, d: Deps): Promise<Response> {
  const { pathname } = new URL(req.url)
  if (pathname === '/test') {
    if (req.method !== 'POST') return html(doc('Test', '<p><a href="/">← Status</a></p>'), 405)
    const given = String((await req.formData().catch(() => new FormData())).get('password') ?? '')
    const want = env.TEST_PASSWORD?.trim()
    if (!want || !(await same(given.trim(), want))) {
      return html(doc('Test · Andrei Leads', `<p><a href="/">← Status</a></p><h1>${want ? 'Wrong password' : 'TEST_PASSWORD is missing in Cloudflare'}</h1>`), 403)
    }
    const r = await pass(env, d, true)
    return html(testPage(d.list, r?.results ?? null, Boolean(r?.state.build)), r ? 200 : 409)
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return json({ error: 'method' }, 405)
  if (pathname === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n', { headers: HEAD })

  const day = pathname.match(/^\/(\d{4}-\d{2}-\d{2})(\.json)?$/)
  if (pathname !== '/' && pathname !== '/status.json' && !day) return html(doc('Not found', '<h1>Not found</h1><p><a href="/">Status</a></p>'), 404)
  await setup(env.DB)
  if (day) {
    const l = dayLog(d.list, day[1], await logOf(env.DB, day[1]))
    return day[2] ? json(l) : html(dayPage(l))
  }

  const now = d.now()
  const [s, practice, rows] = await Promise.all([load(env.DB, 'main'), load(env.DB, 'rehearsal'), days(env.DB, addDays(madrid(now).day, -89))])
  const v = overview(d.list, s, practice, now, Boolean(env.SLACK_WEBHOOK_URL?.trim()))
  if (pathname === '/') return html(statusPage(d.list, s, v, rows), v.status)
  return json({
    ok: v.overall === 'ok', state: v.overall, sentence: v.sentence, lastRun: v.lastRun ? new Date(v.lastRun).toISOString() : null, rehearsal: v.rehearsal, slackError: v.slackError,
    checks: d.list.features.flatMap((f) => (f.live ?? []).map((c) => ({ id: c.id, name: c.name, ok: s?.last[c.id]?.ok ?? null, at: s?.last[c.id] ? new Date(s.last[c.id].at).toISOString() : null, why: s?.last[c.id]?.why ?? null, broken: s?.failing[c.id]?.real ?? false }))),
  }, v.status)
}
