/**
 * Métricas de la web de un lead: velocidad en móvil (Chrome local), nota de
 * PageSpeed, captura y emails. Las escribe `scripts/metricas_web.py` en
 * `data/metricas-web/<lead_key>.json` (25/11/2026).
 *
 * 🔴 Vienen de webs de terceros: se normaliza todo aquí y solo pasan enlaces
 *    http(s) y emails con forma de email.
 *
 * Sin E/S: lo importan también los componentes de cliente. El disco está en
 * `metricas-web-disco.ts`.
 */

export type Semaforo = 'bien' | 'regular' | 'mal'

export type MetricasWeb = {
  url: string | null
  movil: {
    carga: boolean | null
    https: boolean | null
    lcpMs: number | null
    fcpMs: number | null
    ttfbMs: number | null
    cargaMs: number | null
    cls: number | null
    pesoKb: number | null
    peticiones: number | null
    cabeEnMovil: boolean | null
    error: string | null
  }
  pagespeed: {
    rendimiento: number | null
    seo: number | null
    accesibilidad: number | null
    buenasPracticas: number | null
    informe: string | null
  } | null
  pagespeedError: string | null
  emails: string[]
  /** Hay captura del móvil (se sirve por /api/captura/<lead_key>). */
  captura: boolean
  fecha: string | null
}

/** Lo justo para una fila de la lista. */
export type ResumenMetricas = {
  email: string | null
  nota: number | null
  lcpMs: number | null
  carga: boolean | null
}

const objeto = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null)
const nota = (v: unknown): number | null => {
  const n = numero(v)
  return n !== null && n <= 100 ? Math.round(n) : null
}
const booleano = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null)
const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const enlace = (v: unknown): string | null => {
  const t = texto(v)
  return t && /^https?:\/\//i.test(t) ? t : null
}
const RE_EMAIL = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i

export function normalizarMetricas(crudo: unknown): MetricasWeb | null {
  const o = objeto(crudo)
  if (Object.keys(o).length === 0) return null
  const m = objeto(o.movil)
  const p = o.pagespeed ? objeto(o.pagespeed) : null
  return {
    url: enlace(o.url_final) ?? enlace(o.url),
    movil: {
      carga: booleano(m.carga),
      https: booleano(m.https),
      lcpMs: numero(m.lcp_ms),
      fcpMs: numero(m.fcp_ms),
      ttfbMs: numero(m.ttfb_ms),
      cargaMs: numero(m.carga_ms),
      cls: numero(m.cls),
      pesoKb: numero(m.peso_kb),
      peticiones: numero(m.peticiones),
      cabeEnMovil: booleano(m.cabe_en_movil),
      error: texto(m.error),
    },
    pagespeed: p
      ? {
          rendimiento: nota(p.rendimiento),
          seo: nota(p.seo),
          accesibilidad: nota(p.accesibilidad),
          buenasPracticas: nota(p.buenas_practicas),
          informe: enlace(p.informe),
        }
      : null,
    pagespeedError: texto(o.pagespeed_error),
    emails: (Array.isArray(o.emails) ? o.emails : [])
      .map(texto)
      .filter((e): e is string => e !== null && RE_EMAIL.test(e))
      .slice(0, 6),
    // Las capturas son imágenes locales: en Vercel no existen.
    captura: !process.env.VERCEL && Boolean(texto(o.captura)),
    fecha: texto(o.fecha),
  }
}

export function resumirMetricas(m: MetricasWeb): ResumenMetricas {
  return {
    email: m.emails[0] ?? null,
    nota: m.pagespeed?.rendimiento ?? null,
    lcpMs: m.movil.lcpMs,
    carga: m.movil.carga,
  }
}

/** Umbrales de Google (Core Web Vitals): LCP ≤2,5 s bien, >4 s mal. */
export const semaforoLcp = (ms: number): Semaforo => (ms <= 2500 ? 'bien' : ms <= 4000 ? 'regular' : 'mal')
/** CLS ≤0,1 bien, >0,25 mal. */
export const semaforoCls = (v: number): Semaforo => (v <= 0.1 ? 'bien' : v <= 0.25 ? 'regular' : 'mal')
/** Notas de PageSpeed: 90-100 verde, 50-89 naranja, 0-49 rojo (como Google). */
export const semaforoNota = (n: number): Semaforo => (n >= 90 ? 'bien' : n >= 50 ? 'regular' : 'mal')
/** Peso de la portada: ≤2 MB bien, >5 MB mal (criterio propio, orientativo). */
export const semaforoPeso = (kb: number): Semaforo => (kb <= 2048 ? 'bien' : kb <= 5120 ? 'regular' : 'mal')

export const segundos = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`
export const megas = (kb: number) => (kb >= 1024 ? `${(kb / 1024).toFixed(1).replace('.', ',')} MB` : `${kb} KB`)
