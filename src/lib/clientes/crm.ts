/**
 * Lo que el CRM lee y escribe de «Clientes» (fase 4, 13/12/2026).
 * SOLO SERVIDOR.
 *
 *   · `clienteDeLead`: el chip «Cliente · …» de la ficha y «Cliente en
 *     Clientes ›» del ticket cerrado. Filtrado por el modo de Stripe de este
 *     despliegue (`livemodeVisible()`). Si la tabla no existe todavía o la
 *     consulta falla, devuelve null: el CRM sale igual, sin el enlace.
 *   · `clienteAlCerrarComoCliente`: tras cerrar un ticket Sin web como
 *     «Cliente», crea el cliente a mano («Sin Stripe») si el lead aún no
 *     tiene uno. Si luego paga por Stripe con el enlace del lead, el webhook
 *     lo enlaza a este mismo cliente (`stripe-eventos.ts`, fusión).
 */

import { consulta } from '@/lib/db'
import { crearClienteManual, type EstadoCliente } from './consultas.ts'
import { fechaCorta } from './dinero.ts'
import { livemodeVisible } from './modo.ts'

export type TonoCliente = 'si' | 'ojo' | 'no' | 'ne' | 'en'

export type ClienteDeLead = {
  id: number
  estado: EstadoCliente
  /** «Activo desde 13 dic», «Cancela el 2 ene», «Impago», «Baja», «Pago único». */
  etiqueta: string
  tono: TonoCliente
}

/** Texto y tono del estado (los de `est.*` del lienzo «ComponentesClientes»). */
export function etiquetaCliente(
  estado: EstadoCliente,
  altaAt: string | Date,
  cancelaAt: string | Date | null,
): { etiqueta: string; tono: TonoCliente } {
  switch (estado) {
    case 'activo':
      return { etiqueta: `Activo desde ${fechaCorta(altaAt)}`, tono: 'si' }
    case 'cancela':
      return { etiqueta: cancelaAt ? `Cancela el ${fechaCorta(cancelaAt)}` : 'Cancela', tono: 'ojo' }
    case 'impago':
      return { etiqueta: 'Impago', tono: 'no' }
    case 'baja':
      return { etiqueta: 'Baja', tono: 'ne' }
    case 'pago_unico':
      return { etiqueta: 'Pago único', tono: 'en' }
  }
}

/**
 * El cliente de un lead en el modo de este despliegue; si tiene varios, el
 * vigente más reciente (una baja antigua no tapa un alta nueva).
 */
export async function clienteDeLead(leadKey: string): Promise<ClienteDeLead | null> {
  try {
    const [f] = await consulta<{ id: string | number; estado: EstadoCliente; alta_at: Date; cancela_at: Date | null }>(
      `SELECT id, estado, alta_at, cancela_at
         FROM public.clientes
        WHERE lead_key = $1 AND livemode = $2 AND sustituido_por IS NULL
        ORDER BY (estado <> 'baja') DESC, alta_at DESC, id DESC
        LIMIT 1`,
      [leadKey, livemodeVisible()],
    )
    if (!f) return null
    return { id: Number(f.id), estado: f.estado, ...etiquetaCliente(f.estado, f.alta_at, f.cancela_at) }
  } catch (e) {
    console.error('[clientes] cliente del lead:', e)
    return null
  }
}

/**
 * Después de cerrar un ticket Sin web como «Cliente»: crea el cliente a mano
 * con la cuota y la fecha de inicio del diálogo, si el lead no tiene ya un
 * cliente vigente (p. ej. porque el pago de Stripe llegó antes). Cuota 0 →
 * pago único. El alta (€) va a las notas: aún no es un cobro.
 * Devuelve el id del cliente creado, o null si no hacía falta.
 */
export async function clienteAlCerrarComoCliente(
  ticketId: number,
  datos: { alta: number | null; cuota: number | null; inicio: string | null; nota: string | null },
): Promise<number | null> {
  const [t] = await consulta<{ lead_key: string; title: string | null; phone: string | null }>(
    `SELECT t.lead_key, l.title, l.phone
       FROM public.tickets t JOIN public.leads l ON l.lead_key = t.lead_key
      WHERE t.id = $1`,
    [ticketId],
  )
  if (!t) return null
  const ya = await clienteDeLead(t.lead_key)
  if (ya && ya.estado !== 'baja') return null
  const notas = [
    datos.alta ? `Alta acordada al cerrar el ticket: ${String(datos.alta).replace('.', ',')} €.` : null,
    datos.nota,
  ]
    .filter(Boolean)
    .join('\n')
  return crearClienteManual({
    nombre: t.title?.trim() || t.lead_key,
    leadKey: t.lead_key,
    cuota: datos.cuota && datos.cuota > 0 ? datos.cuota : null,
    alta: datos.inicio,
    telefono: t.phone,
    notas: notas || null,
  })
}
