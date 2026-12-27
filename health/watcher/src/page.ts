/** La página de estado. HTML ligero, sin JavaScript; todo texto se escapa. */

import type { LogRow } from './store.ts'
import { addDays, duration, madrid, startOfDay } from './time.ts'
import type { Check, List, Result, State } from './types.ts'

const h = (v: unknown) =>
  String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export type Overall = 'ok' | 'bad' | 'warn' | 'down'
export type View = {
  overall: Overall; sentence: string; status: 200 | 503
  now: number; lastRun: number; rehearsal: boolean; slackError: string | null
}

const STOPPED = 30 * 60_000 // 6 pasadas

export function overview(list: List, s: State | null, practice: State | null, now: number, slackSet: boolean): View {
  const lastRun = Math.max(s?.lastRun ?? 0, practice?.lastRun ?? 0)
  const rehearsal = (practice?.lastRun ?? 0) > (s?.lastRun ?? 0)
  const slackError = slackSet ? ((rehearsal ? practice : s)?.slackError ?? null) : 'SLACK_WEBHOOK_URL is missing'
  const v = (overall: Overall, sentence: string, status: 200 | 503 = 200): View => ({ overall, sentence, status, now, lastRun, rehearsal, slackError })
  if (now - lastRun > STOPPED) return v('down', lastRun ? `The watcher stopped ${duration(now - lastRun)} ago` : 'The watcher has not run yet', 503)
  if (slackError) return v('down', `Slack alerts don't work: ${slackError}`, 503)
  if (rehearsal) return v('warn', 'Rehearsal: the real site is not being watched')
  const real = Object.values(s!.failing).filter((f) => f.real).length
  if (real) return v('bad', real === 1 ? '1 thing is broken' : `${real} things are broken`)
  const missing = list.features.flatMap((f) => f.live ?? []).filter((c) => s!.last[c.id]?.ok == null).length
  if (missing) return v('warn', `${missing} ${missing === 1 ? 'check has' : 'checks have'} not run yet`)
  if (Object.keys(s!.failing).length) return v('warn', 'Something failed once. Checking again')
  return v('ok', 'Everything works')
}

type DayBar = { day: string; min: number | null }

/** Minutos caídos por día (de España), a partir de los incidentes. `null` = sin datos. */
export function downtime(s: State, id: string, daysWithData: Set<string>, today: string, n: number, now: number): DayBar[] {
  const spans = s.incidents.filter((i) => i.id === id).map((i) => [i.since, i.until])
  if (s.failing[id]?.real) spans.push([s.failing[id].since, now])
  return Array.from({ length: n }, (_, k) => {
    const day = addDays(today, k - n + 1)
    if (!daysWithData.has(day)) return { day, min: null }
    if (!spans.length) return { day, min: 0 }
    const [a, b] = [startOfDay(day), startOfDay(addDays(day, 1))]
    const ms = spans.reduce((t, [x, y]) => t + Math.max(0, Math.min(y, b) - Math.max(x, a)), 0)
    return { day, min: Math.ceil(ms / 60_000) }
  })
}

/** Nunca redondea hacia arriba: con un minuto caído ya no es 100 %. */
export function uptime(bars: DayBar[]): string {
  const known = bars.filter((b) => b.min !== null)
  if (!known.length) return 'no data'
  const down = known.reduce((t, b) => t + b.min!, 0)
  return down ? `${(Math.floor((1 - down / (known.length * 1440)) * 10_000) / 100).toFixed(2)}%` : '100%'
}

const ICON = {
  ok: '<svg class="i ok" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7"/><path d="M4.8 8.3 7 10.5l4.2-4.8"/></svg>',
  bad: '<svg class="i bad" viewBox="0 0 16 16" aria-hidden="true"><path class="f" d="M5 1h6l4 4v6l-4 4H5l-4-4V5z"/><path d="m5.5 5.5 5 5m0-5-5 5"/></svg>',
  warn: '<svg class="i warn" viewBox="0 0 16 16" aria-hidden="true"><path class="f" d="M8 1 15.5 14.5H.5z"/><path d="M8 6v4m0 2v.2"/></svg>',
  none: '<svg class="i none" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/></svg>',
}

const CSS = `:root{color-scheme:light dark;--bg:#fbfaf8;--card:#fff;--ink:#1d1a16;--soft:#655f57;--line:#e4dfd8;--ok:#1a7f4b;--bad:#c22f24;--warn:#a86200;--none:#c9c3ba}
@media(prefers-color-scheme:dark){:root{--bg:#141210;--card:#1d1a17;--ink:#f1ede7;--soft:#aaa298;--line:#35302a;--ok:#45b97c;--bad:#f0665a;--warn:#e5a13a;--none:#4b453d}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif}main{max-width:720px;margin:0 auto;padding:32px 16px 64px}
h1{font-size:26px;line-height:1.2;margin:0;display:flex;gap:12px;align-items:center;text-wrap:balance}h1 .i{width:30px;height:30px}h2{font-size:16px;margin:36px 0 10px}p{margin:8px 0}.soft{color:var(--soft);font-size:14px}a{color:inherit;text-underline-offset:3px}
.i{width:18px;height:18px;flex:none;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.i.ok circle{fill:var(--ok)}.i.ok path,.i.bad path,.i.warn path{stroke:var(--bg)}.i.bad .f{fill:var(--bad);stroke:none}.i.warn .f{fill:var(--warn);stroke:none}.i.none circle{stroke:var(--soft);stroke-dasharray:2 3}
details,.box{background:var(--card);border:1px solid var(--line);border-radius:10px;margin:8px 0}summary{display:flex;gap:10px;align-items:center;padding:14px 16px;cursor:pointer;font-weight:600;list-style:none}summary::-webkit-details-marker{display:none}summary::after{content:"+";margin-left:auto;color:var(--soft);font-weight:400}details[open]>summary::after{content:"–"}
.c{padding:12px 16px;border-top:1px solid var(--line)}.c b{font-weight:500}.r{display:flex;gap:10px;align-items:baseline}.r .i{align-self:center}.r .soft{margin-left:auto;white-space:nowrap;font-variant-numeric:tabular-nums}
.why{color:var(--bad);margin:4px 0 0 28px;font-size:15px}.why.w{color:var(--warn)}.why.n{color:var(--soft)}.bars{display:block;width:100%;height:26px;margin-top:10px}.bars .o{fill:var(--ok)}.bars .x{fill:var(--bad)}.bars .n{fill:var(--none)}
.box{padding:14px 16px}form{display:flex;gap:8px;flex-wrap:wrap}input,button{font:inherit;padding:10px 14px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:inherit}input{flex:1 1 180px;min-width:0}button{background:var(--ink);color:var(--bg);border-color:var(--ink);font-weight:600;cursor:pointer}:focus-visible{outline:2px solid var(--warn);outline-offset:2px}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{text-align:left;padding:8px 6px;border-top:1px solid var(--line);vertical-align:top}th{color:var(--soft);font-weight:500;border:0}.v{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}`

export const doc = (title: string, body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${h(title)}</title><link rel="icon" href="data:,"><style>${CSS}</style></head><body><main>${body}</main></body></html>`

const bars = (b: DayBar[]) =>
  `<svg class="bars" viewBox="0 0 ${b.length * 4 - 1} 26" preserveAspectRatio="none" role="img" aria-label="Last ${b.length} days: ${uptime(b)} working">${b
    .map((d, i) => (d.min === null ? `<rect class="n" x="${i * 4}" y="20" width="3" height="6"/>` : d.min ? `<rect class="x" x="${i * 4}" y="0" width="3" height="26"/>` : `<rect class="o" x="${i * 4}" y="8" width="3" height="18"/>`))
    .join('')}</svg>`

const when = (ms: number) => { const m = madrid(ms); return `${m.day} ${m.time}` }

export function statusPage(list: List, state: State | null, v: View, dayRows: { day: string }[]): string {
  const s = state
  const withData = new Set(dayRows.map((d) => d.day))
  const today = madrid(v.now).day
  const stale = v.overall === 'down' && v.now - v.lastRun > STOPPED

  const row = (c: Check) => {
    const f = s?.failing[c.id]
    const l = s?.last[c.id]
    const k = stale || !l || l.ok === null ? 'none' : f?.real ? 'bad' : f ? 'warn' : 'ok'
    const b = s ? downtime(s, c.id, withData, today, 90, v.now) : []
    const why = f ? `<p class="why${f.real ? '' : ' w'}">${f.real ? '' : 'Failed once, checking again: '}${h(f.why)}. Since ${when(f.since)}.</p>` : l?.ok === null ? `<p class="why n">Not set up: ${h(l.why ?? '')}</p>` : ''
    const say = { ok: 'works', bad: 'broken', warn: 'checking again', none: 'no data' }[k]
    return `<div class="c"><div class="r">${ICON[k]}<b>${h(c.name)}</b><span class="v">${say}</span><span class="soft">${l ? h(madrid(l.at).time) : '–'}</span></div>${why}${b.length ? bars(b) : ''}<p class="soft">${b.length ? `${uptime(b)} in 90 days · ` : ''}checked ${c.every === 5 ? 'every 5 minutes' : c.every === 60 ? 'every hour' : `every day at ${h(c.at ?? '')}`}</p></div>`
  }
  const groups = list.features.filter((f) => f.live?.length).map((f) => {
    const real = f.live!.some((c) => s?.failing[c.id]?.real)
    const maybe = f.live!.some((c) => s?.failing[c.id])
    const none = stale || f.live!.some((c) => s?.last[c.id]?.ok == null)
    const k = real ? 'bad' : none ? 'none' : maybe ? 'warn' : 'ok'
    return { rank: { bad: 0, warn: 1, none: 2, ok: 3 }[k], html: `<details${real ? ' open' : ''}><summary>${ICON[k]}${h(f.name)}</summary>${f.live!.map(row).join('')}${real && f.backup ? `<div class="c"><b>Meanwhile:</b> ${h(f.backup)}</div>` : ''}</details>` }
  }).sort((a, b) => a.rank - b.rank)

  const since = v.now - 14 * 86_400_000
  const names = new Map(list.features.flatMap((f) => f.live ?? []).map((c) => [c.id, c.name]))
  const incidents = (s?.incidents ?? []).filter((i) => i.until > since).sort((a, b) => b.since - a.since)
  const icon = v.overall === 'ok' ? ICON.ok : v.overall === 'warn' ? ICON.warn : ICON.bad
  const dayLinks = dayRows.slice(-14).reverse().map((d) => `<a href="/${d.day}">${d.day.slice(5)}</a>`).join(' · ')

  return doc(`${v.sentence} · Andrei Leads`, `<h1>${icon}<span>${h(v.sentence)}</span></h1>
<p class="soft">Last run: ${v.lastRun ? when(v.lastRun) : 'never'} (Spanish time).${s?.build ? ' A test website is being built now.' : ''}</p>
${groups.map((g) => g.html).join('')}
<h2>Test now</h2><div class="box"><form method="post" action="/test"><label class="v" for="p">Password</label><input id="p" name="password" type="password" autocomplete="current-password" placeholder="Password" required><button>Test everything</button></form><p class="soft">Runs every check, builds a test website and sends the result to Slack.</p></div>
<h2>Incidents, last 14 days</h2>${incidents.length ? `<table><tr><th>What</th><th>When</th><th>Lasted</th></tr>${incidents.map((i) => `<tr><td>${h(names.get(i.id) ?? i.id)}<br><span class="soft">${h(i.why)}</span></td><td>${when(i.since)}</td><td>${duration(i.until - i.since)}</td></tr>`).join('')}</table>` : '<p class="soft">None.</p>'}
<h2>Log by day</h2><p class="soft">${dayLinks || 'No data yet.'}</p>`)
}

export type DayLog = { day: string; runs: number; checks: { id: string; name: string; ok: number; failed: number }[]; failures: { at: string; id: string; why: string }[] }

export function dayLog(list: List, day: string, rows: LogRow[]): DayLog {
  const names = new Map(list.features.flatMap((f) => f.live ?? []).map((c) => [c.id, c.name]))
  const n = new Map([...names.keys()].map((id) => [id, { ok: 0, failed: 0 }]))
  const failures: DayLog['failures'] = []
  for (const r of rows) {
    for (const [id, x] of Object.entries(JSON.parse(r.results) as Record<string, Result>)) {
      const t = n.get(id) ?? { ok: 0, failed: 0 }
      n.set(id, t)
      if (x.ok) t.ok++
      else if (x.ok === false) {
        t.failed++
        failures.push({ at: madrid(r.at).time, id, why: x.why ?? '' })
      }
    }
  }
  return { day, runs: rows.length, checks: [...n].map(([id, t]) => ({ id, name: names.get(id) ?? id, ...t })), failures }
}

export const dayPage = (d: DayLog) =>
  doc(`${d.day} · Andrei Leads`, `<p><a href="/">← Status</a></p><h1>${h(d.day)}</h1><p class="soft">${d.runs} runs of the watcher.</p>
<table><tr><th>Check</th><th>Worked</th><th>Failed</th></tr>${d.checks.map((c) => `<tr><td>${h(c.name)}</td><td>${c.ok}</td><td>${c.failed}</td></tr>`).join('')}</table>
<h2>Failures</h2>${d.failures.length ? `<table><tr><th>Time</th><th>What</th></tr>${d.failures.map((f) => `<tr><td>${h(f.at)}</td><td>${h(d.checks.find((c) => c.id === f.id)?.name ?? f.id)}<br><span class="soft">${h(f.why)}</span></td></tr>`).join('')}</table>` : '<p class="soft">None.</p>'}`)

export const testPage = (list: List, results: Record<string, Result> | null, building: boolean) =>
  doc('Test · Andrei Leads', `<p><a href="/">← Status</a></p>${results
    ? `<h1>Test done</h1><p class="soft">${building ? 'The test website is being built. Slack will tell you when it finishes, in 5 to 15 minutes.' : 'The result is in Slack too.'}</p><table>${Object.entries(results).map(([id, r]) => `<tr><td>${r.ok ? ICON.ok : r.ok === null ? ICON.none : ICON.bad}</td><td>${h(list.features.flatMap((f) => f.live ?? []).find((c) => c.id === id)?.name ?? id)}<br><span class="soft">${r.ok ? 'Works' : h(r.why ?? '')}</span></td></tr>`).join('')}</table>`
    : '<h1>Another test is running</h1><p>Try again in two minutes.</p>'}`)
