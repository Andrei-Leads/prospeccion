'use server'

/** «Marcar emitida» (Facturas pendientes, 13/12/2026): numera la factura de un cobro. */

import { refresh } from 'next/cache'
import { hayUsuario } from '@/lib/supabase/servidor'
import { emitirFactura, traducirErrorClientes } from '@/lib/clientes/consultas'

export type ResultadoEmitir = { ok: true; codigo: string } | { ok: false; error: string }

export async function accionEmitirFactura(cobroId: number, numero: string, fecha: string): Promise<ResultadoEmitir> {
  if (!(await hayUsuario())) return { ok: false, error: 'Sin sesión. Vuelve a entrar.' }
  if (!Number.isSafeInteger(cobroId) || cobroId <= 0 || typeof numero !== 'string' || typeof fecha !== 'string') {
    return { ok: false, error: 'Datos no válidos.' }
  }
  try {
    const f = await emitirFactura(cobroId, numero.trim(), fecha)
    refresh()
    return { ok: true, codigo: f.codigo }
  } catch (e) {
    const t = traducirErrorClientes(e)
    if (!t) console.error('[clientes] emitir factura', e)
    return { ok: false, error: t?.error ?? 'No se ha podido emitir. Vuelve a intentarlo.' }
  }
}
