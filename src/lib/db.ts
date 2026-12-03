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
 * (Desde el 01/12/2026 también escribe en `webs_mejorables`, la marca manual
 * que antes era un archivo en `data/`.)
 *
 * Conexión (01/12/2026): si existe `SUPABASE_DB_URL_TRANSACTION` (o `POSTGRES_URL`
 * de la integración de Vercel), va contra
 * Supabase por el pooler en modo transacción (puerto 6543), tanto en Vercel
 * como en el PC. Si no, contra el Postgres local de docker-compose (PG*), que
 * desde el corte es solo una copia congelada.
 *
 * TLS: el certificado del pooler lo firma la CA propia de Supabase, no una
 * pública; se verifica siempre con esa CA (`supabase-ca.ts`).
 */

import { Pool } from 'pg'
import { SUPABASE_CA } from './supabase-ca'

// Next.js recarga los módulos en desarrollo en cada cambio. Sin guardar el
// pool en el objeto global se abriría uno nuevo en cada recarga hasta agotar
// las conexiones de Postgres.
const global_ = globalThis as typeof globalThis & { _pool?: Pool }

/**
 * URL de Supabase (pooler en modo transacción, puerto 6543).
 *
 * 1. `SUPABASE_DB_URL_TRANSACTION`: la que se pone a mano (PC, sesión en la nube).
 * 2. `POSTGRES_URL`: la que crea la integración Vercel ↔ Supabase (02/12/2026).
 *    Se mantiene sola cuando cambia la contraseña de la base.
 *
 * Se le quitan los parámetros (`?sslmode=require&supa=…` en la de la
 * integración): node-postgres deja que los de la URL pisen la opción `ssl`, y
 * con `sslmode=require` verificaría contra las CA públicas en vez de contra la
 * de Supabase, y fallaría.
 */
function urlSupabase(): string | undefined {
  const cruda = process.env.SUPABASE_DB_URL_TRANSACTION || process.env.POSTGRES_URL
  if (!cruda) return undefined
  const url = new URL(cruda)
  url.search = ''
  return url.toString()
}

const URL_SUPABASE = urlSupabase()

export const pool =
  global_._pool ??
  new Pool(
    URL_SUPABASE
      ? {
          connectionString: URL_SUPABASE,
          ssl: { ca: SUPABASE_CA, rejectUnauthorized: true },
          // En Vercel cada instancia es efímera: pocas conexiones y que se
          // suelten pronto. El pooler de Supabase hace el resto.
          // (3/12/2026) 6 en vez de 3: la ficha lanza 7 consultas a la vez y
          // con 3 iban en tres tandas. Y 5 min en vez de 10 s: cada conexión
          // nueva paga TCP + TLS + SCRAM (3–4 viajes a la base); con 10 s casi
          // nunca quedaba una abierta entre dos aperturas de ficha.
          max: 6,
          idleTimeoutMillis: 300_000,
        }
      : {
          host: process.env.PGHOST ?? 'localhost',
          port: Number(process.env.PGPORT ?? 5432),
          user: process.env.PGUSER,
          password: process.env.PGPASSWORD,
          database: process.env.PGDATABASE,
          max: 5,
          idleTimeoutMillis: 30_000,
        },
  )

if (process.env.NODE_ENV !== 'production') global_._pool = pool

export async function consulta<T>(sql: string, valores: unknown[] = []): Promise<T[]> {
  const { rows } = await pool.query(sql, valores)
  return rows as T[]
}
