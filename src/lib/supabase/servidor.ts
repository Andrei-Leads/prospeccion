/**
 * Login con Supabase Auth (01/12/2026). Solo servidor.
 *
 * Supabase se usa ÚNICAMENTE para el login: los datos se leen y escriben por
 * `pg` (ver `db.ts`), no por la API de Supabase, que está cerrada (RLS sin
 * políticas y sin permisos para `anon`/`authenticated`).
 *
 * Solo hay un usuario (Ysst) y el registro está desactivado en el panel.
 */

import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!

/** Cliente de Supabase con la sesión de las cookies de esta petición. */
export async function supabaseServidor() {
  const almacen = await cookies()
  return createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll: () => almacen.getAll(),
      setAll: (lista) => {
        try {
          for (const { name, value, options } of lista) almacen.set(name, value, options)
        } catch {
          // Desde un Server Component no se pueden escribir cookies. No pasa
          // nada: `proxy.ts` ya renueva la sesión en cada petición.
        }
      },
    },
  })
}

/**
 * Email del usuario con sesión válida, o null. `getClaims()` comprueba la
 * firma del token (no se fía de la cookie a ciegas).
 */
export async function usuarioActual(): Promise<string | null> {
  const supabase = await supabaseServidor()
  const { data, error } = await supabase.auth.getClaims()
  if (error || !data?.claims?.sub) return null
  return (data.claims.email as string | undefined) ?? data.claims.sub
}

/**
 * Segunda barrera, además de `proxy.ts`: las páginas y rutas de la API la
 * llaman antes de tocar datos. Si el proxy fallara o se saltara, no se sirve
 * nada sin sesión.
 */
export async function hayUsuario(): Promise<boolean> {
  return (await usuarioActual()) !== null
}
