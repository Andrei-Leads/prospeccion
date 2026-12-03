/**
 * Lecturas para la búsqueda por teléfono (3/12/2026). Solo SELECT.
 *
 * El índice entero (≈ 3.500 filas) se manda una vez al navegador y allí se
 * busca en < 1 ms: así, al pegar un número no hay que esperar a la red. Esta
 * consulta tarda ~5 ms en la base (escaneo de 5 MB; un índice no compensa).
 */

import { consulta } from './db'
import { claveExacta, MAX_RESULTADOS, type FilaTelefono } from './telefono'

// Clave = `phone_normalizado` o, si falta (4 extranjeros), los dígitos de `phone`.
const CLAVE = `COALESCE(NULLIF(l.phone_normalizado, ''), regexp_replace(l.phone, '\\D', '', 'g'))`

const SELECT_FILAS = `
  SELECT ${CLAVE} AS clave, l.lead_key,
         COALESCE(l.title, '') AS nombre,
         COALESCE(l.ciudad_real, l.ciudad, '') AS ciudad,
         COALESCE(e.etapa, 'nuevo') AS etapa
    FROM leads l
    LEFT JOIN lead_estado e USING (lead_key)
`

type Cruda = { clave: string; lead_key: string; nombre: string; ciudad: string; etapa: string }

const aFila = (f: Cruda): FilaTelefono => [f.clave, f.lead_key, f.nombre, f.ciudad, f.etapa]

/** Todos los leads con teléfono, en el formato compacto del índice. */
export async function indiceTelefonos(): Promise<FilaTelefono[]> {
  const filas = await consulta<Cruda>(
    `${SELECT_FILAS} WHERE COALESCE(l.phone_normalizado, l.phone, '') <> '' ORDER BY l.lead_key`,
  )
  return filas.map(aFila)
}

/**
 * Búsqueda exacta en la base, para cuando el índice del navegador no ha
 * cargado todavía o es anterior al lead (scrapeado después). Solo números
 * completos: con un trozo no se va a la base.
 */
export async function buscarTelefonoEnBase(texto: string): Promise<FilaTelefono[]> {
  const clave = claveExacta(texto)
  if (!clave) return []
  const filas = await consulta<Cruda>(`${SELECT_FILAS} WHERE ${CLAVE} = $1 ORDER BY l.lead_key LIMIT $2`, [
    clave,
    MAX_RESULTADOS,
  ])
  return filas.map(aFila)
}
