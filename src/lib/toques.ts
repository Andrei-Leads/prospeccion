/**
 * Piezas puras del histórico de toques: lo que la ficha necesita para pintar
 * «Quedaste en · 21 oct · ayer». El punto de color de cada resultado está en
 * `resultados.ts` (`tonoResultado`). Sin E/S: se prueban en
 * `__tests__/toques.test.ts`.
 */

/**
 * ¿Móvil o fijo? En España los móviles empiezan por 6 o 7 y los fijos por 8 o
 * 9. Un móvil de un taller pequeño casi siempre lo coge el dueño: es una pista
 * para saber con quién vas a hablar. Recibe el número sin «+» (como en la base).
 */
export function tipoTelefono(e164: string | null): 'movil' | 'fijo' | null {
  const n = (e164 ?? '').replace(/\D/g, '')
  const nacional = n.startsWith('34') && n.length === 11 ? n.slice(2) : n.length === 9 ? n : null
  if (!nacional) return null
  if (/^[67]/.test(nacional)) return 'movil'
  if (/^[89]/.test(nacional)) return 'fijo'
  return null
}

/** «hoy», «ayer», «hace 3 días»… a partir de dos fechas `YYYY-MM-DD` de Madrid. */
export function relativo(dia: string | null, hoy: string): string {
  if (!dia) return ''
  const dias = Math.round((Date.parse(`${hoy}T12:00:00Z`) - Date.parse(`${dia}T12:00:00Z`)) / 86_400_000)
  if (Number.isNaN(dias)) return ''
  if (dias <= 0) return 'hoy'
  if (dias === 1) return 'ayer'
  if (dias < 7) return `hace ${dias} días`
  if (dias < 14) return 'hace una semana'
  return `hace ${Math.floor(dias / 7)} semanas`
}
