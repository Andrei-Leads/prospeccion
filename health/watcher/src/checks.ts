/**
 * Las comprobaciones. Ninguna escribe, envía ni crea nada en la app, en Stripe
 * ni en Zoho. El motivo de un fallo (`why`) es siempre un texto nuestro o un
 * código: nunca lo que respondió el otro lado, que podría traer datos.
 */

import type { Check, Env, Result } from './types.ts'

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>
const LIMIT = 10_000

export class NotSetUp extends Error {}

/** Vercel a veces enseña a los robots una página de control en vez de la web. */
const challenged = (r: Response) => r.headers.get('x-vercel-mitigated') === 'challenge'
const BLOCKED: Result = { ok: false, blocked: true, why: "Vercel's robot filter did not let the watcher look" }

const need = (v: string | undefined, name: string): string => {
  if (!v?.trim()) throw new NotSetUp(`${name} is missing`)
  return v.trim()
}

export async function runCheck(c: Check, env: Env, site: string, fetch_: Fetch, now: number): Promise<Result> {
  const signal = AbortSignal.timeout(LIMIT)
  const get = (url: string, init: RequestInit = {}) =>
    fetch_(url, { redirect: 'manual', signal, ...init, headers: { 'User-Agent': 'andrei-leads-watcher', ...init.headers } })
  try {
    switch (c.type) {
      case 'page': return await page(c, site, get)
      case 'private': return await privada(c, site, get)
      case 'health': return await health(c, env, site, get)
      case 'webhook': return await webhook(c, site, get)
      case 'stripe-delivery': return await stripeDelivery(env, get, now)
      case 'stripe-links': return await stripeLinks(c, env, get)
      default: return { ok: false, why: `unknown kind of check: ${c.type}` }
    }
  } catch (e) {
    if (e instanceof NotSetUp) return { ok: null, why: e.message }
    return { ok: false, why: signal.aborted ? 'no answer in 10 seconds' : 'the connection failed' }
  }
}

type Get = (url: string, init?: RequestInit) => Promise<Response>

async function page(c: Check, site: string, get: Get): Promise<Result> {
  const r = await get(site + c.path)
  if (challenged(r)) return BLOCKED
  if (r.status !== 200) return { ok: false, why: `it answers ${r.status}` }
  return new RegExp(c.match!).test(await r.text()) ? { ok: true } : { ok: false, why: 'it opens, but its key text is missing' }
}

async function privada(c: Check, site: string, get: Get): Promise<Result> {
  const all = await Promise.all([
    ...(c.pages ?? []).map(async (p) => {
      const r = await get(site + p)
      const ok = r.status >= 300 && r.status < 400 && (r.headers.get('location') ?? '').includes('/login')
      return { p, r, ok }
    }),
    ...(c.apis ?? []).map(async (p) => {
      const r = await get(site + p)
      return { p, r, ok: r.status === 401 }
    }),
  ])
  await Promise.all(all.map(({ r }) => r.body?.cancel()))
  const bad = all.filter((x) => !x.ok && !challenged(x.r))
  if (bad.length) return { ok: false, why: `without a login, ${bad.map((x) => `${x.p} answers ${x.r.status}`).join(', ')}` }
  return all.some((x) => challenged(x.r)) ? BLOCKED : { ok: true }
}

async function health(c: Check, env: Env, site: string, get: Get): Promise<Result> {
  const key = need(env.SALUD_CLAVE, 'SALUD_CLAVE')
  const r = await get(`${site}/api/salud?parte=${c.part}`, { headers: { Authorization: `Bearer ${key}` } })
  if (challenged(r)) return BLOCKED
  if (r.status === 401) return { ok: false, why: 'the app does not accept SALUD_CLAVE' }
  if (r.status !== 200) return { ok: false, why: c.part === 'zoho' ? 'Zoho does not accept the key, or does not answer' : `the app answers ${r.status}` }
  const j = (await r.json()) as Record<string, unknown>
  if (j.ok === true) return { ok: true }
  const n = (k: string) => Number(j[k]) || 0
  if (c.part === 'cola') return { ok: false, why: `${n('robinson')} from Lista Robinson and ${n('noLlamar')} «no llamar» in the call list` }
  if (c.part === 'stripe') {
    if (j.secreto === false) return { ok: false, why: 'STRIPE_WEBHOOK_SECRET is missing in Vercel' }
    if (j.modo !== 'live') return { ok: false, why: 'the app is in Stripe test mode' }
    return { ok: false, why: `${n('errores')} Stripe messages failed in the CRM in the last 3 days` }
  }
  return { ok: false, why: c.part === 'zoho' ? 'Zoho accepts the key, but without permission to send' : 'the database has no leads' }
}

/** Un aviso sin firma: la app debe rechazarlo con su error exacto. No se guarda nada. */
async function webhook(c: Check, site: string, get: Get): Promise<Result> {
  const r = await get(site + c.path, { method: 'POST', body: '{}' })
  if (challenged(r)) return BLOCKED
  const t = await r.text()
  if (r.status === 400 && t.includes('sin_cabecera')) return { ok: true }
  if (t.includes('sin_secreto')) return { ok: false, why: 'STRIPE_WEBHOOK_SECRET is missing in Vercel' }
  return { ok: false, why: `it answers ${r.status} instead of its usual refusal` }
}

async function stripe(env: Env, get: Get, path: string): Promise<{ data?: Record<string, unknown>[] } & Record<string, unknown>> {
  const key = need(env.STRIPE_READ_KEY, 'STRIPE_READ_KEY')
  const r = await get(`https://api.stripe.com/v1/${path}`, { headers: { Authorization: `Bearer ${key}` } })
  if (!r.ok) {
    await r.body?.cancel()
    throw new StripeError(r.status === 401 || r.status === 403 ? 'Stripe does not accept STRIPE_READ_KEY for this' : `Stripe answers ${r.status}`)
  }
  return r.json()
}
class StripeError extends Error {}
const orWhy = async (f: () => Promise<Result>): Promise<Result> => {
  try {
    return await f()
  } catch (e) {
    if (e instanceof StripeError) return { ok: false, why: e.message }
    throw e
  }
}

/** ¿Hay avisos de los últimos 3 días (lo que dura el reintento) sin entregar? */
const stripeDelivery = (env: Env, get: Get, now: number) =>
  orWhy(async () => {
    const s = Math.floor(now / 1000)
    // Hasta hace 10 min: uno recién creado aún está de camino.
    const j = await stripe(env, get, `events?delivery_success=false&limit=1&created[gte]=${s - 3 * 86_400}&created[lte]=${s - 600}`)
    return j.data?.length === 0 ? { ok: true } : { ok: false, why: 'Stripe could not deliver a message to the CRM in the last 3 days' }
  })

const stripeLinks = (c: Check, env: Env, get: Get) =>
  orWhy(async () => {
    const [hooks, links, codes] = await Promise.all([
      stripe(env, get, 'webhook_endpoints?limit=100'),
      Promise.all((c.links ?? []).map((l) => stripe(env, get, `payment_links/${l}`))),
      Promise.all((c.codes ?? []).map((x) => stripe(env, get, `promotion_codes?active=true&limit=1&code=${x}`))),
    ])
    const bad: string[] = []
    if (!hooks.data?.some((h) => h.url === c.webhook && h.status === 'enabled')) bad.push('the CRM address is switched off in Stripe')
    links.forEach((l, i) => l.active === true || bad.push(`payment link ${i + 1} is switched off`))
    codes.forEach((x, i) => x.data?.length === 1 || bad.push(`the discount ${c.codes![i]} does not work`))
    return bad.length ? { ok: false, why: bad.join('; ') } : { ok: true }
  })

// ───────── La construcción de prueba de `kit` (GitHub Actions) ─────────

const gh = (c: Check, env: Env, fetch_: Fetch, path: string, init: RequestInit = {}) =>
  fetch_(`https://api.github.com/repos/${c.repo}/actions/${path}`, {
    ...init,
    signal: AbortSignal.timeout(LIMIT),
    headers: {
      Authorization: `Bearer ${need(env.GITHUB_TOKEN, 'GITHUB_TOKEN')}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'andrei-leads-watcher',
      'X-GitHub-Api-Version': '2026-03-10',
    },
  })

/** Lanza la prueba. Devuelve el número de la ejecución, o el motivo por el que no pudo. */
export async function startBuild(c: Check, env: Env, fetch_: Fetch): Promise<number | Result> {
  try {
    const r = await gh(c, env, fetch_, `workflows/${c.workflow}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: 'main' }) })
    if (!r.ok) {
      await r.body?.cancel()
      return { ok: false, why: `GitHub did not start the test build (it answers ${r.status})` }
    }
    const id = Number(((await r.json().catch(() => ({}))) as { workflow_run_id?: number }).workflow_run_id)
    return id > 0 ? id : { ok: false, why: 'GitHub started the test build but did not say which one' }
  } catch (e) {
    return e instanceof NotSetUp ? { ok: null, why: e.message } : { ok: false, why: 'GitHub does not answer' }
  }
}

/** Cómo va la prueba. `null`: sigue en marcha. */
export async function readBuild(c: Check, env: Env, fetch_: Fetch, runId: number): Promise<Result | null> {
  try {
    const r = await gh(c, env, fetch_, `runs/${runId}/jobs`)
    if (!r.ok) return null
    const { jobs } = (await r.json()) as { jobs: { status: string; conclusion: string | null; steps?: { name: string; conclusion: string | null }[] }[] }
    if (!jobs.length || jobs.some((j) => j.status !== 'completed')) return null
    const bad = jobs.find((j) => j.conclusion !== 'success')
    if (!bad) return { ok: true }
    const step = bad.steps?.find((s) => s.conclusion === 'failure')
    return { ok: false, why: step ? `it stopped at step «${step.name}»` : `the test build ended as ${bad.conclusion}` }
  } catch {
    return null
  }
}
