/**
 * Acceso a la base de datos.
 *
 * 🔴 REGLA QUE NO SE ROMPE: los leads son INTOCABLES.
 *
 * Esta aplicación hace SELECT sobre `leads` y nada más. Lo único que escribe
 * es un INSERT en `interacciones`. No hay UPDATE ni DELETE sobre `leads` en
 * ningún camino de esta app, y no debe haberlo.
 *
 * No es una preferencia de estilo: en este mismo proyecto ya hubo un
 * `sin_web = excluded.sin_web` en el ingest que borraba del embudo al cliente
 * al que se le acababa de entregar la web. Los datos de Google son un registro
 * de lo que se scrapeó; el estado comercial vive en `interacciones`.
 *
 * La conexión va contra el Postgres que ya está levantado en docker-compose,
 * por el puerto publicado en localhost. Esta app corre en el host, no dentro
 * de Docker, y no toca el contenedor del CRM viejo (puerto 8090).
 */

import { Pool } from 'pg'

// Next.js recarga los módulos en desarrollo en cada cambio. Sin guardar el
// pool en el objeto global se abriría uno nuevo en cada recarga hasta agotar
// las conexiones de Postgres.
const global_ = globalThis as typeof globalThis & { _pool?: Pool }

export const pool =
  global_._pool ??
  new Pool({
    host: process.env.PGHOST ?? 'localhost',
    port: Number(process.env.PGPORT ?? 5432),
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    database: process.env.PGDATABASE,
    max: 5,
    idleTimeoutMillis: 30_000,
  })

if (process.env.NODE_ENV !== 'production') global_._pool = pool

export async function consulta<T>(sql: string, valores: unknown[] = []): Promise<T[]> {
  const { rows } = await pool.query(sql, valores)
  return rows as T[]
}
