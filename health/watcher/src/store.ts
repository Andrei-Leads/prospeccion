/** Todo lo que se guarda, en D1: estado, registro (400 días) y días con datos. */

import { emptyState, type DB, type State, type Result } from './types.ts'

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS log (at INTEGER PRIMARY KEY, day TEXT NOT NULL, ms INTEGER NOT NULL, rehearsal INTEGER NOT NULL, manual INTEGER NOT NULL, results TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS log_day ON log (day)',
  'CREATE TABLE IF NOT EXISTS days (day TEXT PRIMARY KEY, runs INTEGER NOT NULL)',
  "INSERT OR IGNORE INTO state (key, value) VALUES ('lock', '0')",
]
const KEEP_DAYS = 400
export type Key = 'main' | 'rehearsal'
export type LogRow = { at: number; day: string; ms: number; rehearsal: number; manual: number; results: string }

export const setup = (db: DB) => db.batch(SCHEMA.map((s) => db.prepare(s)))

export async function load(db: DB, key: Key): Promise<State | null> {
  const r = await db.prepare('SELECT value FROM state WHERE key = ?').bind(key).first<{ value: string }>()
  return r ? { ...emptyState(), ...(JSON.parse(r.value) as State) } : null
}

/** Una pasada a la vez: el botón «Test now» y el reloj no se pisan. */
export async function lock(db: DB, now: number): Promise<boolean> {
  const r = await db
    .prepare("UPDATE state SET value = ? WHERE key = 'lock' AND CAST(value AS INTEGER) < ?")
    .bind(String(now), now - 120_000)
    .run()
  return r.meta.changes === 1
}
export const unlock = (db: DB) => db.prepare("UPDATE state SET value = '0' WHERE key = 'lock'").run()

const put = (db: DB, key: Key, s: State) =>
  db.prepare('INSERT INTO state (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').bind(key, JSON.stringify(s))

export async function save(
  db: DB, key: Key, s: State,
  run: { at: number; day: string; ms: number; manual: boolean; results: Record<string, Result> },
) {
  const rehearsal = key === 'rehearsal'
  const w = [
    put(db, key, s),
    db.prepare('INSERT OR REPLACE INTO log (at, day, ms, rehearsal, manual, results) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(run.at, run.day, run.ms, rehearsal ? 1 : 0, run.manual ? 1 : 0, JSON.stringify(run.results)),
  ]
  if (!rehearsal) w.push(db.prepare('INSERT INTO days (day, runs) VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET runs = runs + 1').bind(run.day))
  await db.batch(w)
}

export const endRehearsal = (db: DB) => db.prepare("DELETE FROM state WHERE key = 'rehearsal'").run()

export const forgetOld = (db: DB, now: number) =>
  db.prepare('DELETE FROM log WHERE at < ?').bind(now - KEEP_DAYS * 86_400_000).run()

export const days = async (db: DB, from: string) =>
  (await db.prepare('SELECT day, runs FROM days WHERE day >= ? ORDER BY day').bind(from).all<{ day: string; runs: number }>()).results

export const logOf = async (db: DB, day: string) =>
  (await db.prepare('SELECT * FROM log WHERE day = ? AND rehearsal = 0 ORDER BY at').bind(day).all<LogRow>()).results
