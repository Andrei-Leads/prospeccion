/**
 * Marca «🌐 Web mejorable»: negocios que SÍ tienen web, pero rota, anticuada o
 * mal hecha. Se guardan para volver a ellos con el pitch de «te he mejorado la
 * web» (pedido por Ysst el 23/11/2026).
 *
 * ⚠️ No es un resultado de llamada a propósito. La etapa la deriva la vista
 *    `lead_estado` de una lista fija de códigos: un código nuevo dejaría al
 *    lead como «nuevo» y arreglarlo obliga a tocar el esquema, que no se toca.
 *    Por eso vive en disco, en `data/webs-mejorables/<lead_key>.json`, igual
 *    que la investigación en `data/fichas/`, y es independiente del embudo.
 *
 * Este módulo no hace E/S: lo importa el cliente. El disco está en
 * `web-mejorable-disco.ts`.
 */

export const MOTIVOS = {
  no_funciona: 'No funciona',
  anticuada: 'Anticuada o mal hecha',
  no_movil: 'No sirve en el móvil',
  otro: 'Otro',
} as const

export type Motivo = keyof typeof MOTIVOS

export type WebMejorable = {
  motivo: Motivo
  url: string | null
  nota: string | null
  /** AAAA-MM-DD, hora de Madrid. */
  fecha: string
}

const recortar = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null
  const t = v.trim().slice(0, max)
  return t || null
}

/** URL tal como la pegas: se le pone `https://` si no lleva esquema. Solo http(s). */
export function normalizarUrl(v: unknown): string | null {
  const t = recortar(v, 500)
  if (!t) return null
  const conEsquema = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`
  try {
    const u = new URL(conEsquema)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null
  } catch {
    return null
  }
}

/**
 * De lo que llega (formulario o JSON del disco) a una marca válida, o null si
 * no lo es. Un motivo desconocido no se acepta: mejor «sin marca» que una
 * etiqueta que la pantalla no sabe pintar.
 */
export function normalizarWebMejorable(crudo: unknown, fechaPorDefecto?: string): WebMejorable | null {
  if (!crudo || typeof crudo !== 'object') return null
  const c = crudo as Record<string, unknown>
  if (typeof c.motivo !== 'string' || !(c.motivo in MOTIVOS)) return null
  const fecha =
    typeof c.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.fecha) ? c.fecha : fechaPorDefecto
  if (!fecha) return null
  return {
    motivo: c.motivo as Motivo,
    url: normalizarUrl(c.url),
    nota: recortar(c.nota, 1000),
    fecha,
  }
}
