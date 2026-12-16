/**
 * Lecturas y escrituras de la lista de clientes y de la ficha de un cliente
 * (fase 2, 13/12/2026). SOLO SERVIDOR. Completa `consultas.ts` sin tocarlo:
 *
 *   · `filasLista`: la lista, sin los «Sin asignar», con la ciudad y el
 *     nicho del lead y el id de cliente de Stripe (para «Ver en Stripe»).
 *   · `buscarLeads`: el buscador del diálogo «Añadir cliente».
 *   · `anotarNota`: «Añadir una nota al historial».
 *   · `altaManual`: «Añadir cliente» = `crearClienteManual` + forma de pago
 *     y, en el pago único, su cobro.
 *
 * Nunca escribe en `leads`. Todo filtra por el modo de Stripe del despliegue.
 */

import { consulta, pool } from '@/lib/db'
import { livemodeVisible } from './modo.ts'
import {
  crearClienteManual,
  ErrorClientes,
  listaClientes,
  registrarCobroManual,
  type ClienteFila,
  type NuevoClienteManual,
} from './consultas.ts'

export type FilaLista = ClienteFila & {
  leadCiudad: string | null
  leadNicho: string | null
  stripeCustomerId: string | null
}

type Fila = Record<string, unknown>
const txt = (v: unknown): string | null => (v == null || v === '' ? null : String(v))

/** Clientes de la lista (todos los estados), sin los pendientes de asignar. */
export async function filasLista(): Promise<FilaLista[]> {
  const filas = (await listaClientes({ estado: 'todos', orden: 'alta' })).filter((f) => f.asignacion !== 'pendiente')
  if (!filas.length) return []
  const extra = await consulta<Fila>(
    `SELECT c.id, c.stripe_customer_id, coalesce(l.ciudad_real, l.ciudad) AS ciudad, l.nicho
       FROM public.clientes c LEFT JOIN public.leads l ON l.lead_key = c.lead_key
      WHERE c.livemode = $1 AND c.id = ANY($2::bigint[])`,
    [livemodeVisible(), filas.map((f) => f.id)],
  )
  const porId = new Map(extra.map((e) => [Number(e.id), e]))
  return filas.map((f) => {
    const e = porId.get(f.id)
    return { ...f, leadCiudad: txt(e?.ciudad), leadNicho: txt(e?.nicho), stripeCustomerId: txt(e?.stripe_customer_id) }
  })
}

export type LeadEncontrado = {
  leadKey: string
  titulo: string
  ciudad: string | null
  nicho: string | null
  telefono: string | null
  ticketId: number | null
  /** Ya es cliente (vinculado a otro cliente de este modo). */
  yaCliente: boolean
}

/** Leads por nombre o teléfono (≥ 2 letras o ≥ 4 cifras), los 6 mejores. */
export async function buscarLeads(texto: string): Promise<LeadEncontrado[]> {
  const q = (texto ?? '').trim().toLowerCase().slice(0, 100)
  const digitos = q.replace(/\D/g, '')
  if (q.length < 2 && digitos.length < 4) return []
  const patron = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`
  const filas = await consulta<Fila>(
    `SELECT l.lead_key, l.title, coalesce(l.ciudad_real, l.ciudad) AS ciudad, l.nicho, l.phone,
            (SELECT t.id FROM public.tickets t WHERE t.lead_key = l.lead_key
              ORDER BY t.abierto DESC, t.creado_at DESC LIMIT 1) AS ticket_id,
            EXISTS (SELECT 1 FROM public.clientes c WHERE c.lead_key = l.lead_key AND c.livemode = $3) AS ya_cliente
       FROM public.leads l
      WHERE l.title IS NOT NULL
        AND (lower(l.title) LIKE $1 OR (length($2::text) >= 6 AND regexp_replace(coalesce(l.phone, ''), '\\D', '', 'g') LIKE $2::text))
      ORDER BY (lower(l.title) LIKE $4) DESC, length(l.title), l.lead_key
      LIMIT 6`,
    [patron, `%${digitos}%`, livemodeVisible(), `${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`],
  )
  return filas.map((f) => ({
    leadKey: String(f.lead_key),
    titulo: String(f.title),
    ciudad: txt(f.ciudad),
    nicho: txt(f.nicho),
    telefono: txt(f.phone),
    ticketId: f.ticket_id == null ? null : Number(f.ticket_id),
    yaCliente: f.ya_cliente === true,
  }))
}

/** «Añadir una nota al historial»: evento `notas` («Nota: …»). */
export async function anotarNota(clienteId: number, texto: string): Promise<void> {
  const t = (texto ?? '').trim()
  if (!t) throw new ErrorClientes('Escribe la nota.', 400)
  if (t.length > 2000) throw new ErrorClientes('La nota es demasiado larga (máximo 2.000 caracteres).', 400)
  const { rowCount } = await pool.query(
    `INSERT INTO public.cliente_eventos (cliente_id, tipo, texto, origen)
     SELECT id, 'notas', $3, 'ysst' FROM public.clientes WHERE id = $1 AND livemode = $2`,
    [clienteId, livemodeVisible(), `Nota: ${t}`],
  )
  if (!rowCount) throw new ErrorClientes('El cliente no existe.', 404)
}

export const FORMAS_PAGO = ['Transferencia', 'Efectivo', 'Otro'] as const
export type FormaPago = (typeof FORMAS_PAGO)[number]

/**
 * «Añadir cliente» (sin Stripe). Con cuota → `activo`; sin cuota → pago
 * único, y entonces `importeUnico` se apunta como cobrado el día del alta.
 */
export async function altaManual(
  datos: NuevoClienteManual,
  formaPago: FormaPago,
  importeUnico: number | null,
): Promise<number> {
  if (!FORMAS_PAGO.includes(formaPago)) throw new ErrorClientes('Forma de pago inválida.', 400)
  if (datos.cuota == null && (importeUnico == null || !(importeUnico > 0))) {
    throw new ErrorClientes('Falta el importe del pago único.', 400)
  }
  const id = await crearClienteManual(datos)
  await pool.query('UPDATE public.clientes SET metodo_pago = $2 WHERE id = $1', [id, formaPago.toLowerCase()])
  if (datos.cuota == null && importeUnico != null) {
    await registrarCobroManual(id, { importe: importeUnico, fecha: datos.alta ?? null, concepto: datos.planNombre ?? null })
  }
  return id
}
