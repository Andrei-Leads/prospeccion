/**
 * Piezas comunes de las rutas `/api/tickets/*`. Solo servidor.
 *
 * Los errores propios de las funciones de la base (TK001…) se traducen a
 * 409/422/404 con su mensaje en español (`traducirErrorTicket`); cualquier
 * otro error se registra y sale como 500 sin detalles.
 */

import { NextResponse } from 'next/server'
import { traducirErrorTicket } from './tickets'
import { hayUsuario } from './supabase/servidor'

export const sinSesion = () => NextResponse.json({ error: 'Sin sesión. Vuelve a entrar.' }, { status: 401 })

export const malaPeticion = (error: string) => NextResponse.json({ error }, { status: 400 })

/** null si hay sesión; si no, la respuesta 401. */
export async function exigirSesion(): Promise<NextResponse | null> {
  return (await hayUsuario()) ? null : sinSesion()
}

export async function leerCuerpo(peticion: Request): Promise<Record<string, unknown> | null> {
  try {
    const c = await peticion.json()
    return c && typeof c === 'object' && !Array.isArray(c) ? (c as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** El `[id]` de la URL como entero positivo, o null. */
export async function idDeRuta(params: Promise<{ id: string }>): Promise<number | null> {
  const { id } = await params
  if (!/^\d{1,12}$/.test(id)) return null
  const n = Number(id)
  return n > 0 ? n : null
}

export const esVersion = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1

/** Error de la base → respuesta. Lo desconocido, 500 genérico. */
export function responderError(e: unknown, contexto: string): NextResponse {
  const t = traducirErrorTicket(e)
  if (t) {
    const cuerpo: Record<string, unknown> = { error: t.error, tipo: t.tipo }
    if (t.tipo === 'conflicto_version') cuerpo.recargar = true
    return NextResponse.json(cuerpo, { status: t.status })
  }
  console.error(`[tickets] ${contexto}:`, e)
  return NextResponse.json({ error: 'Error inesperado en la base de datos.' }, { status: 500 })
}
