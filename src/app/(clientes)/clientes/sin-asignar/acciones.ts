'use server'

/**
 * Acciones de «Sin asignar» (13/12/2026): vincular un pago a un lead, marcarlo
 * como cliente sin lead, deshacerlo y buscar leads (solo lectura).
 */

import { refresh } from 'next/cache'
import { hayUsuario } from '@/lib/supabase/servidor'
import { crearSinLead, deshacerVinculo, traducirErrorClientes, vincularLead } from '@/lib/clientes/consultas'
import { buscarLeads, type DetalleLead } from '@/lib/clientes/area-cobros'

export type ResultadoVinculo = { ok: true; ticket: boolean } | { ok: false; error: string }
export type Resultado = { ok: true } | { ok: false; error: string }

const idValido = (id: number) => Number.isSafeInteger(id) && id > 0

function fallo(nombre: string, e: unknown): { ok: false; error: string } {
  const t = traducirErrorClientes(e)
  if (!t) console.error(`[clientes] ${nombre}`, e)
  return { ok: false, error: t?.error ?? 'No se ha podido guardar. Vuelve a intentarlo.' }
}

export async function accionVincular(clienteId: number, leadKey: string): Promise<ResultadoVinculo> {
  if (!(await hayUsuario())) return { ok: false, error: 'Sin sesión. Vuelve a entrar.' }
  if (!idValido(clienteId) || typeof leadKey !== 'string' || !leadKey) return { ok: false, error: 'Datos no válidos.' }
  try {
    const r = await vincularLead(clienteId, leadKey)
    refresh()
    return { ok: true, ticket: r.ticket }
  } catch (e) {
    return fallo('vincular', e)
  }
}

export async function accionSinLead(clienteId: number): Promise<Resultado> {
  if (!(await hayUsuario())) return { ok: false, error: 'Sin sesión. Vuelve a entrar.' }
  if (!idValido(clienteId)) return { ok: false, error: 'Cliente no válido.' }
  try {
    await crearSinLead(clienteId)
    refresh()
    return { ok: true }
  } catch (e) {
    return fallo('crear sin lead', e)
  }
}

export async function accionDeshacer(clienteId: number): Promise<Resultado> {
  if (!(await hayUsuario())) return { ok: false, error: 'Sin sesión. Vuelve a entrar.' }
  if (!idValido(clienteId)) return { ok: false, error: 'Cliente no válido.' }
  try {
    await deshacerVinculo(clienteId)
    refresh()
    return { ok: true }
  } catch (e) {
    return fallo('deshacer vínculo', e)
  }
}

export async function accionBuscarLeads(texto: string): Promise<DetalleLead[]> {
  if (!(await hayUsuario()) || typeof texto !== 'string') return []
  try {
    return await buscarLeads(texto)
  } catch (e) {
    console.error('[clientes] buscar leads', e)
    return []
  }
}
