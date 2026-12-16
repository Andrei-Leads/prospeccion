'use server'

/**
 * Acciones de la ficha de un cliente (fase 2): notas, nota al historial,
 * datos de la web, despublicada, cobro y baja a mano. Cada una comprueba la
 * sesión, llama a `src/lib/clientes` y refresca la página.
 */

import { refresh } from 'next/cache'
import { hayUsuario } from '@/lib/supabase/servidor'
import {
  darDeBajaManual,
  deshacerVinculo,
  guardarNotas,
  guardarWeb,
  marcarDespublicada,
  registrarCobroManual,
  traducirErrorClientes,
  type DatosWeb,
} from '@/lib/clientes/consultas'
import { anotarNota } from '@/lib/clientes/ficha'

export type Resultado = { ok: true } | { ok: false; error: string }

async function ejecutar(nombre: string, id: unknown, hacer: (id: number) => Promise<unknown>, refrescar = true): Promise<Resultado> {
  if (!(await hayUsuario())) return { ok: false, error: 'Sin sesión. Vuelve a entrar.' }
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) return { ok: false, error: 'Cliente no válido.' }
  try {
    await hacer(id)
    if (refrescar) refresh()
    return { ok: true }
  } catch (e) {
    const t = traducirErrorClientes(e)
    if (!t) console.error(`[clientes] ${nombre}`, e)
    return { ok: false, error: t?.error ?? 'No se ha podido guardar. Vuelve a intentarlo.' }
  }
}

export async function accionGuardarNotas(id: number, notas: string): Promise<Resultado> {
  return ejecutar('notas', id, (i) => guardarNotas(i, String(notas ?? '')))
}

export async function accionAnotarNota(id: number, texto: string): Promise<Resultado> {
  return ejecutar('nota', id, (i) => anotarNota(i, String(texto ?? '')))
}

export async function accionGuardarWeb(id: number, datos: DatosWeb): Promise<Resultado> {
  const d: DatosWeb = {
    webDominio: typeof datos?.webDominio === 'string' ? datos.webDominio : null,
    webUrl: typeof datos?.webUrl === 'string' ? datos.webUrl : null,
    webRepo: typeof datos?.webRepo === 'string' ? datos.webRepo : null,
    dominioDelCliente: datos?.dominioDelCliente === true,
    ...(datos?.webEstado ? { webEstado: datos.webEstado } : {}),
  }
  return ejecutar('web', id, (i) => guardarWeb(i, d))
}

export async function accionMarcarDespublicada(id: number): Promise<Resultado> {
  return ejecutar('despublicada', id, (i) => marcarDespublicada(i))
}

export async function accionRegistrarCobro(id: number, datos: { importe: number; fecha: string; concepto: string }): Promise<Resultado> {
  return ejecutar('cobro manual', id, (i) =>
    registrarCobroManual(i, { importe: Number(datos?.importe), fecha: datos?.fecha || null, concepto: datos?.concepto || null }),
  )
}

export async function accionDarDeBaja(id: number, fecha: string): Promise<Resultado> {
  return ejecutar('baja manual', id, (i) => darDeBajaManual(i, fecha || null))
}

/**
 * «Vincular» desde la ficha de un cliente sin lead: vuelve a «Sin asignar»
 * (allí están las sugerencias y el buscador). Un «Crear cliente sin lead»
 * anterior se deshace; uno ya pendiente no cambia.
 */
export async function accionPasarASinAsignar(id: number): Promise<Resultado> {
  return ejecutar('pasar a sin asignar', id, (i) => deshacerVinculo(i), false)
}
