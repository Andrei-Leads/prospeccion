/**
 * The gate: fails if something in the project is not in `health/features.json`,
 * or if the list says something that is no longer true. Runs on every push
 * (`.github/workflows/health.yml`). By hand: `node health/gate.ts`
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export type Live = { id: string; name: string; type: string; every: number; path?: string; [k: string]: unknown }
export type Feature = {
  id: string; name: string; group: string; level: number; why: string
  covers: string[]; tests: string[]; status: string
  live?: Live[]; noLive?: string; backup?: string
}
export type List = { site: string; ignoredHosts: Record<string, string>; features: Feature[] }
export type Found = { things: Set<string>; publicRoutes: Set<string>; hosts: Set<string> }

const files = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => path.join(e.parentPath, e.name))
        .sort()
    : []

/** Reads the code and returns everything that has to be on the list. */
export function discover(root: string): Found {
  const things = new Set<string>()
  const hosts = new Set<string>()
  const app = path.join(root, 'src/app')

  for (const f of files(app)) {
    const kind = /^page\.[jt]sx?$/.test(path.basename(f)) ? 'web' : /^route\.[jt]s$/.test(path.basename(f)) ? 'api' : null
    if (!kind) continue
    const route = path.relative(app, path.dirname(f)).split(path.sep).filter((p) => p && !/^\(.*\)$/.test(p)).join('/')
    things.add(`${kind}:/${route}`)
  }
  for (const f of files(path.join(root, 'supabase/functions'))) {
    if (path.basename(f) === 'index.ts') things.add(`function:${path.basename(path.dirname(f))}`)
  }
  for (const f of files(path.join(root, '.github/workflows'))) {
    if (/^\s*schedule:/m.test(readFileSync(f, 'utf8'))) things.add(`cron:${path.basename(f)}`)
  }
  const vercel = path.join(root, 'vercel.json')
  if (existsSync(vercel)) {
    for (const c of JSON.parse(readFileSync(vercel, 'utf8')).crons ?? []) things.add(`cron:${c.path}`)
  }
  if (/"crons"\s*:\s*\[\s*"/.test(leer(root, 'health/watcher/wrangler.jsonc'))) things.add('cron:watcher')
  for (const f of files(path.join(root, 'supabase/migrations'))) {
    for (const m of readFileSync(f, 'utf8').matchAll(/cron\.schedule\(\s*'([^']+)'/g)) things.add(`cron:${m[1]}`)
  }

  // Outside services: every https host written in code that runs.
  const code = [...files(path.join(root, 'src')), ...files(path.join(root, 'supabase/functions')), ...files(path.join(root, 'health/watcher/src'))]
  for (const f of code) {
    if (!/\.[jt]sx?$/.test(f) || f.includes('__tests__')) continue
    const sinComentarios = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '')
    for (const m of sinComentarios.matchAll(/https:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/g)) hosts.add(m[1])
  }

  const proxy = leer(root, 'src/proxy.ts')
  const abiertas = proxy.match(/RUTAS_SIN_LOGIN = new Set\(\[([^\]]*)\]/)?.[1] ?? ''
  const publicRoutes = new Set(['/login', ...[...abiertas.matchAll(/'([^']+)'/g)].map((m) => m[1])])
  return { things, publicRoutes, hosts }
}

const leer = (root: string, f: string) => (existsSync(path.join(root, f)) ? readFileSync(path.join(root, f), 'utf8') : '')
const texto = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''
const TIPOS = ['page', 'private', 'health', 'webhook', 'stripe-delivery', 'stripe-links', 'kit']

export function check(list: List, found: Found, exists: (file: string) => boolean): string[] {
  const errors: string[] = []
  const ids = new Set<string>()
  const covered = new Map<string, string>()
  const id = (x: string, where: string) => {
    if (ids.has(x)) errors.push(`${where}: the id «${x}» is repeated`)
    ids.add(x)
  }
  const things = new Set(found.things)
  for (const h of found.hosts) if (!(h in list.ignoredHosts)) things.add(`service:${h}`)
  for (const h of Object.keys(list.ignoredHosts)) if (!found.hosts.has(h)) errors.push(`ignoredHosts: «${h}» is no longer in the code`)

  for (const f of list.features) {
    const where = f.id || '(no id)'
    id(f.id, where)
    for (const k of ['id', 'name', 'group', 'why'] as const) if (!texto(f[k])) errors.push(`${where}: «${k}» is missing`)
    if (![1, 2, 3].includes(f.level)) errors.push(`${where}: level must be 1, 2 or 3`)
    if (!['planned', 'active'].includes(f.status)) errors.push(`${where}: status must be planned or active`)
    if (!Array.isArray(f.covers) || !f.covers.length) errors.push(`${where}: «covers» is empty`)
    if (f.level === 1 && !texto(f.backup)) errors.push(`${where}: level 1 needs a backup plan`)
    if (Boolean(f.live?.length) === texto(f.noLive)) errors.push(`${where}: write «live» or «noLive», one of the two`)

    for (const c of f.covers ?? []) {
      if (c.includes('*')) errors.push(`${where}: «${c}» has a wildcard`)
      if (covered.has(c)) errors.push(`${where}: «${c}» is already in ${covered.get(c)}`)
      covered.set(c, where)
      if (f.status === 'active' && !things.has(c)) errors.push(`${where}: «${c}» no longer exists in the code`)
      if (f.status === 'planned' && things.has(c)) errors.push(`${where}: «${c}» already has code; make it active`)
    }
    if (f.status === 'active') {
      if (!f.tests?.length) errors.push(`${where}: an active entry needs a test`)
      for (const t of f.tests ?? []) if (!exists(t)) errors.push(`${where}: the test ${t} does not exist`)
    }
    for (const l of f.live ?? []) {
      id(l.id, where)
      if (!texto(l.id) || !texto(l.name)) errors.push(`${where}: a live check has no id or name`)
      if (!TIPOS.includes(l.type)) errors.push(`${where}: ${l.id} has an unknown type «${l.type}»`)
      if (![5, 60, 1440].includes(l.every)) errors.push(`${where}: ${l.id} must run every 5, 60 or 1440 minutes`)
      if (l.type === 'page' && !texto(l.match)) errors.push(`${where}: ${l.id} needs «match», the text that proves it works`)
    }
  }
  for (const t of things) if (!covered.has(t)) errors.push(`«${t}» is in the code but not in health/features.json`)
  for (const r of found.publicRoutes) {
    const f = list.features.find((x) => x.covers?.some((c) => c === `web:${r}` || c === `api:${r}`))
    if (f && !f.live?.length && f.id !== 'watcher') errors.push(`${f.id}: ${r} is public and has no live check`)
  }
  return errors
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const list = JSON.parse(readFileSync(path.join(root, 'health/features.json'), 'utf8')) as List
  const errors = check(list, discover(root), (t) => existsSync(path.join(root, t)))
  for (const e of errors) console.error(`✗ ${e}`)
  if (errors.length) process.exit(1)
  console.log(`✓ ${list.features.length} features, ${list.features.flatMap((f) => f.live ?? []).length} live checks`)
}
