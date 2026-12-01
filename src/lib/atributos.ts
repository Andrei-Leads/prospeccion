/**
 * Los atributos de Google ("Opciones de servicio", "Pagos", "Clientela"…).
 *
 * ⚠️ `leads.about` es una columna TEXT, no JSONB: el driver la devuelve como
 * cadena, no como objeto ya parseado. Hay 2.643 filas con contenido y todas se
 * romperían si se tratara como un array sin parsear antes.
 *
 * Forma real:
 *   [{"id":"payments","name":"Pagos","options":[
 *       {"name":"Pagos con móvil vía NFC","enabled":true},
 *       {"name":"Tarjetas de crédito","enabled":false,"values":[...]}]}]
 *
 * `enabled:false` significa que Google sabe que ese atributo NO se cumple, así
 * que esas opciones no se pintan: un distintivo que dice "Tarjetas de crédito"
 * cuando el negocio no las acepta es peor que no decir nada.
 */

type Grupo = { name?: string; options?: { name?: string; enabled?: boolean }[] }

export function atributosDeGoogle(about: string | null | undefined): string[] {
  if (!about || !about.trim()) return []

  let crudo: unknown
  try {
    crudo = JSON.parse(about)
  } catch {
    return []
  }
  if (!Array.isArray(crudo)) return []

  const vistos = new Set<string>()
  for (const grupo of crudo as Grupo[]) {
    for (const opcion of grupo?.options ?? []) {
      const nombre = typeof opcion?.name === 'string' ? opcion.name.trim() : ''
      if (nombre && opcion.enabled !== false) vistos.add(nombre)
    }
  }
  return [...vistos]
}
