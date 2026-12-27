/**
 * Lo que responde `/api/salud` al vigilante (27/12/2026, `health/README.md`).
 *
 * 🔴 Solo síes, noes y recuentos: ni nombres, ni teléfonos, ni emails, ni el
 *    texto de un error (podría traer datos). Solo lee; no envía ni escribe nada.
 *
 * Las dependencias entran por parámetro para poder probarlo sin base ni Zoho.
 */

import { createHash, timingSafeEqual } from 'node:crypto'

export type Deps = {
  consulta: (sql: string, valores?: unknown[]) => Promise<Record<string, unknown>[]>
  zohoAcepta: () => Promise<boolean>
  /** `fuenteCola('sin_web')` y `fuenteCola('con_web')`: las mismas que usan las listas. */
  colas: readonly string[]
  stripe: { secreto: boolean; modo: 'live' | 'test' }
}

export type Respuesta = { status: number; cuerpo: Record<string, unknown> }

export const PARTES = ['bd', 'cola', 'stripe', 'zoho'] as const
type Parte = (typeof PARTES)[number]

const huella = (s: string) => createHash('sha256').update(s).digest()

/** `Authorization: Bearer <SALUD_CLAVE>`. Sin clave configurada, nadie entra. */
export function claveValida(cabecera: string | null, clave: string | undefined): boolean {
  const c = clave?.trim()
  if (!c || !cabecera?.startsWith('Bearer ')) return false
  return timingSafeEqual(huella(cabecera.slice(7).trim()), huella(c))
}

async function mirar(parte: Parte, d: Deps): Promise<Record<string, unknown> & { ok: boolean }> {
  if (parte === 'bd') {
    const [f] = await d.consulta('SELECT EXISTS (SELECT 1 FROM leads) AS hay')
    return { ok: f?.hay === true }
  }
  if (parte === 'cola') {
    // Repite a propósito el filtro de Robinson y «no llamar» sobre la lista ya
    // filtrada: si alguien rompe el filtro de `seccion.ts`, aquí deja de dar 0.
    const [f] = await d.consulta(
      `SELECT count(*) AS total,
              count(*) FILTER (WHERE EXISTS (SELECT 1 FROM robinson_consultas r WHERE r.lead_key = l.lead_key AND r.figura)) AS robinson,
              count(*) FILTER (WHERE COALESCE(l.no_llamar, false)) AS no_llamar
         FROM (${d.colas.map((c) => `SELECT lead_key FROM ${c} c`).join(' UNION ALL ')}) x
         JOIN leads l ON l.lead_key = x.lead_key`,
    )
    const [total, robinson, noLlamar] = [f?.total, f?.robinson, f?.no_llamar].map(Number)
    return { ok: robinson === 0 && noLlamar === 0, total, robinson, noLlamar }
  }
  if (parte === 'stripe') {
    const [f] = await d.consulta(
      `SELECT count(*) AS errores FROM stripe_eventos
        WHERE livemode AND resultado = 'error' AND recibido_at > now() - interval '3 days'`,
    )
    const errores = Number(f?.errores)
    return { ok: errores === 0 && d.stripe.secreto && d.stripe.modo === 'live', errores, ...d.stripe }
  }
  return { ok: await d.zohoAcepta() }
}

export async function salud(parte: string | null, d: Deps): Promise<Respuesta> {
  if (!PARTES.includes(parte as Parte)) return { status: 400, cuerpo: { ok: false, motivo: 'parte' } }
  try {
    return { status: 200, cuerpo: await mirar(parte as Parte, d) }
  } catch (e) {
    console.error('[salud]', parte, e)
    return { status: 503, cuerpo: { ok: false, motivo: 'no responde' } }
  }
}
