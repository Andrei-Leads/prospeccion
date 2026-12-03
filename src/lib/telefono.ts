/**
 * Búsqueda de un lead por su teléfono (3/12/2026). Lógica pura, sin base ni
 * React: la usan el buscador (en el navegador) y la ruta de la API (servidor).
 *
 * Caso de uso: un lead devuelve la llamada y en el móvil solo tienes el número.
 * Se pega o se teclea en cualquier formato y se abre su ficha.
 *
 * En la base, `phone_normalizado` es siempre `34` + 9 dígitos (comprobado el
 * 2/12/2026: 3.489 de 3.622 leads; los 4 extranjeros sin normalizar usan los
 * dígitos de `phone`). Esa cadena es la «clave» de cada fila del índice.
 */

/** Una fila del índice: [clave (solo dígitos), lead_key, nombre, ciudad, etapa]. */
export type FilaTelefono = [clave: string, leadKey: string, nombre: string, ciudad: string, etapa: string]

/** Con menos dígitos que esto no se busca: saldría media base. */
export const MIN_DIGITOS = 4
/** Máximo de resultados que se pintan. */
export const MAX_RESULTADOS = 8

/**
 * Lo tecleado → solo dígitos, sin el `00` internacional.
 * «+34 635 48 90 12», «0034635489012», «635.48.90.12» → «34635489012» / «635489012».
 */
export function limpiar(texto: string): string {
  const d = texto.replace(/\D/g, '')
  return d.startsWith('00') ? d.slice(2) : d
}

/**
 * La clave exacta que buscar, si lo tecleado es un número completo; si no, null.
 *   · 9 dígitos              → `34` + dígitos (número español sin prefijo).
 *   · `34` + 9 dígitos       → tal cual.
 *   · otro número largo (≥ 10, extranjero) → tal cual.
 */
export function claveExacta(texto: string): string | null {
  const d = limpiar(texto)
  if (d.length === 9) return `34${d}`
  if (d.length >= 10) return d
  return null
}

export type Resultado = {
  /** Filas que coinciden (como mucho `MAX_RESULTADOS`). */
  filas: FilaTelefono[]
  /** true si lo tecleado es un número completo y las filas son coincidencias exactas. */
  exacto: boolean
  /** Total de coincidencias, aunque solo se devuelvan `MAX_RESULTADOS`. */
  total: number
}

const VACIO: Resultado = { filas: [], exacto: false, total: 0 }

/**
 * Busca en el índice. Con un número completo, coincidencia exacta; con un
 * trozo (≥ 4 dígitos), las claves que lo contienen. 3.500 filas: < 1 ms.
 */
export function buscarTelefono(indice: readonly FilaTelefono[], texto: string): Resultado {
  const exacta = claveExacta(texto)
  if (exacta) {
    const filas = indice.filter((f) => f[0] === exacta)
    return { filas: filas.slice(0, MAX_RESULTADOS), exacto: true, total: filas.length }
  }
  const d = limpiar(texto)
  if (d.length < MIN_DIGITOS) return VACIO
  const filas: FilaTelefono[] = []
  let total = 0
  for (const f of indice) {
    if (f[0].includes(d)) {
      total++
      if (filas.length < MAX_RESULTADOS) filas.push(f)
    }
  }
  return { filas, exacto: false, total }
}

/** URL de la ficha de un lead. */
export const urlFicha = (leadKey: string) => `/negocio/${encodeURIComponent(leadKey)}`
