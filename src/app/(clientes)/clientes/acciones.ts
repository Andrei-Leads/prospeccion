'use server'

/**
 * Acciones de la app «Clientes» que se lanzan desde las pantallas (13/12/2026).
 * Cada una comprueba la sesión, llama a `consultas.ts` y refresca la página.
 * Los errores esperables vuelven como `{ error }` (para el aviso); lo
 * inesperado se registra y vuelve con un texto genérico.
 */

import { refresh } from 'next/cache'
import { hayUsuario } from '@/lib/supabase/servidor'
import { marcarDespublicada, traducirErrorClientes } from '@/lib/clientes/consultas'

export type Resultado = { ok: true } | { ok: false; error: string }

async function ejecutar(nombre: string, hacer: () => Promise<unknown>): Promise<Resultado> {
  if (!(await hayUsuario())) return { ok: false, error: 'Sin sesión. Vuelve a entrar.' }
  try {
    await hacer()
    refresh()
    return { ok: true }
  } catch (e) {
    const t = traducirErrorClientes(e)
    if (!t) console.error(`[clientes] ${nombre}`, e)
    return { ok: false, error: t?.error ?? 'No se ha podido guardar. Vuelve a intentarlo.' }
  }
}

/** «Marcar despublicada» (Para hacer, Webs). */
export async function accionMarcarDespublicada(clienteId: number): Promise<Resultado> {
  if (!Number.isSafeInteger(clienteId) || clienteId <= 0) return { ok: false, error: 'Cliente no válido.' }
  return ejecutar('marcar despublicada', () => marcarDespublicada(clienteId))
}
