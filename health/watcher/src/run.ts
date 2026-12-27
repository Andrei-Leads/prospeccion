/**
 * Una pasada del vigilante: cada 5 minutos, o al pulsar «Test now».
 *
 * Avisos en Slack: rojo cuando algo se rompe de verdad (dos fallos seguidos),
 * verde cuando se arregla, y un resumen diario a las 15:00, vaya bien o mal.
 */

import { readBuild, runCheck, startBuild, type Fetch } from './checks.ts'
import { esc, send } from './slack.ts'
import { endRehearsal, forgetOld, load, lock, save, setup, unlock } from './store.ts'
import { duration, madrid } from './time.ts'
import { emptyState, type Check, type Env, type List, type Result, type State } from './types.ts'

export const STATUS_PAGE = 'https://status.andreileads.com'
const REPORT_AT = '15:00'
/** Si la web de prueba sigue construyéndose a las 15:00, el resumen la espera hasta aquí. */
const REPORT_LATEST = '15:20'
const MIN = 60_000
const BUILD_LIMIT = 40 * MIN
const KEEP_INCIDENTS = 400 * 1440 * MIN

export type Deps = { list: List; fetch: Fetch; now: () => number; wait: (ms: number) => Promise<void> }
export type Outcome = { state: State; results: Record<string, Result>; rehearsal: boolean }

export const checksOf = (list: List): Check[] => list.features.flatMap((f) => f.live ?? [])

/** Apunta un resultado. Un fallo solo es real (`real`) al segundo seguido, con 4 min entre medias. */
export function note(s: State, id: string, r: Result, now: number) {
  // Algo que ya se miraba y pierde su clave es un fallo, no «sin configurar».
  if (r.ok === null && typeof s.last[id]?.ok === 'boolean') r = { ...r, ok: false }
  s.last[id] = { at: now, ok: r.ok, ...(r.why ? { why: r.why } : {}) }
  const f = s.failing[id]
  if (r.ok === false) {
    if (!f) {
      s.failing[id] = { since: now, times: r.blocked ? 0 : 1, why: r.why ?? '', told: false, blocked: Boolean(r.blocked), real: false }
      return
    }
    if (!r.blocked) {
      f.times++
      f.blocked = false
      f.why = r.why ?? ''
      if (f.times >= 2 && now - f.since >= 4 * MIN) f.real = true
    } else if (f.blocked && now - f.since >= 60 * MIN) {
      f.real = true // «No pude mirar» durante una hora ya no es casualidad.
    }
    return
  }
  if (!f) return
  if (f.real) {
    const i = { id, since: f.since, until: now, why: f.why }
    s.incidents.push(i)
    if (f.told) s.fixed.push(i)
  }
  delete s.failing[id]
}

async function build(s: State, c: Check, env: Env, d: Deps, manual: boolean, out: Record<string, Result>) {
  const now = d.now()
  const { day, time } = madrid(now)
  const done = (r: Result) => {
    out[c.id] = r
    note(s, c.id, r, now)
  }
  const start = async (attempt: number, byHand: boolean) => {
    const r = await startBuild(c, env, d.fetch)
    if (typeof r === 'number') {
      s.build = { day, startedAt: now, runId: r, attempt, manual: byHand }
      if (time >= c.at!) s.buildDay = day
      return
    }
    s.build = null
    done(r)
    // Si no arrancó, se reintenta en la pasada siguiente hasta que el fallo sea real.
    if (time >= c.at!) s.buildDay = s.last[c.id].ok === null || s.failing[c.id]?.real ? day : ''
    if (byHand) s.pending.push(`🧪 Manual test of the website build: ${r.ok === null ? 'not set up yet' : 'it failed'} (${esc(r.why ?? '')})`)
  }

  if (s.build) {
    if (manual) s.build.manual = true
    const b = s.build
    const r = (await readBuild(c, env, d.fetch, b.runId)) ?? (now - b.startedAt > BUILD_LIMIT ? { ok: false, why: 'the test build did not finish in 40 minutes' } : null)
    if (!r) return
    s.build = null
    done(r)
    if (r.ok === false && b.attempt === 1 && !s.failing[c.id].real) return start(2, b.manual)
    if (b.manual) s.pending.push(r.ok ? `🧪 Manual test of the website build: it works. It took ${duration(now - b.startedAt)}.` : `🧪 Manual test of the website build: it failed, ${esc(r.why ?? '')}`)
    return
  }
  if (manual || (s.buildDay !== day && time >= c.at!)) await start(1, manual)
}

const line = (list: List, id: string, why: string, since: number, now: number) => {
  const f = list.features.find((x) => x.live?.some((l) => l.id === id))
  const name = f?.live?.find((l) => l.id === id)?.name ?? id
  return `• *${esc(name)}* — ${esc(why)}. Since ${madrid(since).time} (${duration(now - since)}).${f?.backup ? `\n   _Meanwhile:_ ${esc(f.backup)}` : ''}`
}
const nameOf = (list: List, id: string) => checksOf(list).find((c) => c.id === id)?.name ?? id

export function report(list: List, s: State, now: number): string {
  const all = checksOf(list)
  const real = Object.entries(s.failing).filter(([, f]) => f.real)
  const maybe = Object.entries(s.failing).filter(([, f]) => !f.real)
  const missing = all.filter((c) => !s.last[c.id] || s.last[c.id].ok === null)
  const fixed = s.incidents.filter((i) => i.until > now - 1440 * MIN)
  const good = all.length - real.length - maybe.length - missing.length
  const out = [
    real.length ? `🔴 *${real.length} of ${all.length} checks are failing*`
      : maybe.length || missing.length ? `🟡 *${good} of ${all.length} checks work*`
        : `✅ *Everything works* (${all.length} checks)`,
  ]
  for (const [id, f] of real) out.push(line(list, id, f.why, f.since, now))
  for (const [id, f] of maybe) out.push(`• *${esc(nameOf(list, id))}* — ${f.blocked ? 'could not look' : 'failed once'}, checking again. I'll write if it is real.`)
  for (const c of missing) out.push(`• *${esc(c.name)}* — not checked yet${s.last[c.id]?.why ? `: ${esc(s.last[c.id].why!)}` : ''}.`)
  for (const i of fixed) out.push(`• Broke and got fixed: ${esc(nameOf(list, i.id))}, ${duration(i.until - i.since)}.`)
  if (s.build) out.push("• The website build is still running. I'll write if it fails.")
  out.push(`<${STATUS_PAGE}|Status page>`)
  return out.join('\n')
}

async function tell(s: State, env: Env, d: Deps, rehearsal: boolean, daily: string | null) {
  const now = d.now()
  const tag = rehearsal ? '🎭 REHEARSAL · ' : ''
  // Devuelve si Slack lo aceptó. Solo entonces se da por avisado.
  const say = async (text: string) => {
    s.slackError = await send(env.SLACK_WEBHOOK_URL, text, d.fetch)
    return s.slackError === null
  }
  const red = Object.entries(s.failing).filter(([, f]) => f.real && !f.told)
  if (red.length) {
    const t = `<!channel> 🔴 ${tag}*Something important is broken*\n${red.map(([id, f]) => line(d.list, id, f.why, f.since, now)).join('\n')}\n<${STATUS_PAGE}|Status page>`
    if (await say(t)) for (const [, f] of red) f.told = true
  }
  if (s.fixed.length) {
    const t = `🟢 ${tag}*It works again*\n${s.fixed.map((i) => `• *${esc(nameOf(d.list, i.id))}* — it was broken for ${duration(i.until - i.since)}.`).join('\n')}`
    if (await say(t)) s.fixed = []
  }
  while (s.pending.length && (await say(s.pending[0]))) s.pending.shift()
  if (daily && (await say(daily))) s.reportDay = madrid(now).day
  if (!env.SLACK_WEBHOOK_URL?.trim()) s.slackError = 'SLACK_WEBHOOK_URL is missing'
  else if (s.slackError === 'SLACK_WEBHOOK_URL is missing') s.slackError = null
}

/** `null`: ya hay otra pasada en marcha. */
export async function pass(env: Env, d: Deps, manual = false): Promise<Outcome | null> {
  await setup(env.DB)
  if (!(await lock(env.DB, d.now()))) {
    if (manual) return null
    await d.wait(20_000)
    if (!(await lock(env.DB, d.now()))) return null
  }
  try {
    return await locked(env, d, manual)
  } finally {
    await unlock(env.DB)
  }
}

async function locked(env: Env, d: Deps, manual: boolean): Promise<Outcome> {
  const now = d.now()
  const { day, time } = madrid(now)
  const rehearsal = Boolean(env.SITE?.trim())
  const site = (env.SITE?.trim() || d.list.site).replace(/\/$/, '')
  const s = (await load(env.DB, rehearsal ? 'rehearsal' : 'main')) ?? emptyState()

  // Lo que ya no está en la lista se olvida: si no, seguiría roto para siempre.
  const checks = checksOf(d.list)
  const ids = new Set(checks.map((c) => c.id))
  for (const k of Object.keys(s.failing)) if (!ids.has(k)) delete s.failing[k]
  for (const k of Object.keys(s.last)) if (!ids.has(k)) delete s.last[k]
  s.incidents = s.incidents.filter((i) => i.until > now - KEEP_INCIDENTS)

  const practice = rehearsal ? null : await load(env.DB, 'rehearsal')
  const reportDue = !rehearsal && time >= REPORT_AT && s.reportDay !== day
  // El ensayo solo cambia la dirección de la app: Stripe y `kit` no cuentan en él.
  const own = (c: Check) => c.type !== 'kit' && !(rehearsal && c.type.startsWith('stripe-'))
  const due = checks.filter(own).filter(
    (c) => manual || reportDue || s.last[c.id]?.ok == null || s.failing[c.id] || practice?.failing[c.id] || now - s.last[c.id].at >= c.every * MIN - 2 * MIN,
  )
  const results: Record<string, Result> = {}
  await Promise.all(due.map(async (c) => { results[c.id] = await runCheck(c, env, site, d.fetch, now) }))
  for (const c of due) note(s, c.id, results[c.id], now)
  const kit = checks.find((c) => c.type === 'kit')
  if (kit && !rehearsal) await build(s, kit, env, d, manual, results)

  const daily = reportDue && (!s.build || time >= REPORT_LATEST) ? report(d.list, s, now) : null
  if (daily) await forgetOld(env.DB, now)
  if (manual) {
    const bad = due.filter((c) => results[c.id].ok !== true)
    s.pending.push(
      `🧪 ${rehearsal ? 'REHEARSAL · ' : ''}*Manual test:* ${due.length - bad.length} of ${due.length} quick checks work.` +
        bad.map((c) => `\n• *${esc(c.name)}* — ${esc(results[c.id].why ?? '')}`).join('') +
        (s.build ? '\nThe website build has started. I\'ll write when it finishes, in 5 to 15 minutes.' : ''),
    )
  }
  await tell(s, env, d, rehearsal, daily)
  if (practice) await closePractice(practice, results, env, d, now)

  s.lastRun = now
  await save(env.DB, rehearsal ? 'rehearsal' : 'main', s, { at: now, day, ms: d.now() - now, manual, results })
  return { state: s, results, rehearsal }
}

/** Al quitar `SITE`: el verde del ensayo, y se borra. No deja nada en el historial. */
async function closePractice(p: State, results: Record<string, Result>, env: Env, d: Deps, now: number) {
  const told = Object.entries(p.failing).filter(([, f]) => f.told)
  if (told.some(([id]) => results[id] && results[id].ok !== true)) return
  if (told.length) {
    const t = `🟢 🎭 REHEARSAL OVER · *It works again*\n${told.map(([id, f]) => `• *${esc(nameOf(d.list, id))}* — ${duration(now - f.since)}.`).join('\n')}\nThe watcher looks at the real site again.`
    if ((await send(env.SLACK_WEBHOOK_URL, t, d.fetch)) !== null) return
  }
  await endRehearsal(env.DB)
}
