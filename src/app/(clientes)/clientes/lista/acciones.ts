'use server'

/**
 * Acciones de la lista de clientes (fase 2): «Añadir cliente» y su buscador
 * de leads. Comprueban la sesión; los errores esperables vuelven como
 * `{ ok: false, error }` para el aviso.
 */

import { refresh } from 'next/cache'
import { hayUsuario } from '@/lib/supabase/servidor'
import { traducirErrorClientes } from '@/lib/clientes/consultas'
import { altaManual, buscarLeads, type FormaPago, type LeadEncontrado } from '@/lib/clientes/ficha'

export type DatosAlta = {
  nombre: string
  leadKey: string | null
  planNombre: string
  /** null → pago único. */
  cuota: number | null
  importeUnico: number | null
  alta: string
  webDominio: string | null
  formaPago: FormaPago
}

export async function accionBuscarLeads(texto: string): Promise<LeadEncontrado[]> {
  if (!(await hayUsuario())) return []
  if (typeof texto !== 'string') return []
  try {
    return await buscarLeads(texto)
  } catch (e) {
    console.error('[clientes] buscar leads', e)
    return []
  }
}

export async function accionAltaManual(d: DatosAlta): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  if (!(await hayUsuario())) return { ok: false, error: 'Sin sesión. Vuelve a entrar.' }
  try {
    const id = await altaManual(
      {
        nombre: String(d?.nombre ?? ''),
        leadKey: d.leadKey || null,
        planNombre: d.planNombre || null,
        cuota: d.cuota,
        alta: d.alta || null,
        webDominio: d.webDominio || null,
      },
      d.formaPago,
      d.importeUnico,
    )
    refresh()
    return { ok: true, id }
  } catch (e) {
    const t = traducirErrorClientes(e)
    if (!t) console.error('[clientes] alta manual', e)
    return { ok: false, error: t?.error ?? 'No se ha podido guardar. Vuelve a intentarlo.' }
  }
}
