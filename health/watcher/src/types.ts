export type Check = {
  id: string; name: string; type: string; every: number
  path?: string; match?: string; part?: string; pages?: string[]; apis?: string[]
  webhook?: string; links?: string[]; codes?: string[]; repo?: string; workflow?: string; at?: string
}
export type Feature = { id: string; name: string; group: string; live?: Check[]; noLive?: string; backup?: string }
export type List = { site: string; features: Feature[] }

/** Lo mínimo de D1 que se usa. */
export type DB = {
  prepare(sql: string): Stmt
  batch(s: Stmt[]): Promise<unknown>
}
export type Stmt = {
  bind(...v: unknown[]): Stmt
  first<T>(): Promise<T | null>
  all<T>(): Promise<{ results: T[] }>
  run(): Promise<{ meta: { changes: number } }>
}

export type Env = {
  DB: DB
  SLACK_WEBHOOK_URL?: string
  SALUD_CLAVE?: string
  STRIPE_READ_KEY?: string
  GITHUB_TOKEN?: string
  TEST_PASSWORD?: string
  /** Solo para el ensayo: una dirección que no existe. */
  SITE?: string
}

/** ok: true/false; null = no se puede mirar porque falta configurar algo. */
export type Result = { ok: boolean | null; why?: string; blocked?: boolean }

export type Failing = { since: number; times: number; why: string; told: boolean; blocked: boolean; real: boolean }
export type Incident = { id: string; since: number; until: number; why: string }
export type Last = { at: number; ok: boolean | null; why?: string }

/** La construcción de prueba de `kit`: va por pasos, entre una pasada y otra. */
export type Build = { day: string; startedAt: number; runId: number; attempt: number; manual: boolean }

export type State = {
  lastRun: number
  last: Record<string, Last>
  failing: Record<string, Failing>
  incidents: Incident[]
  /** Arreglados cuyo aviso verde aún no ha aceptado Slack. */
  fixed: Incident[]
  /** Otros mensajes que Slack aún no ha aceptado. */
  pending: string[]
  reportDay: string
  buildDay: string
  build: Build | null
  /** Último error de Slack; null si aceptó el último mensaje. */
  slackError: string | null
}

export const emptyState = (): State => ({
  lastRun: 0, last: {}, failing: {}, incidents: [], fixed: [], pending: [], reportDay: '', buildDay: '', build: null, slackError: null,
})
