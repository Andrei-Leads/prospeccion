/**
 * Lecturas extra de las pantallas de la fase 3 de «Clientes» (13/12/2026):
 * Cobros, Sin asignar, Impagos, Facturas, Webs y Ajustes. SOLO SERVIDOR.
 *
 * Completan lo que ya da `consultas.ts` (que no se toca) con los datos que
 * piden esas pantallas: NIF y dirección para la factura, enlace de pago de un
 * pago sin asignar, población del lead de un impago, notas de «Webs», avisos de
 * Stripe con su negocio… Todo filtrado por el modo de Stripe del despliegue.
 *
 * Solo lecturas (SELECT). Nunca escribe en `leads`.
 */

import { consulta } from '@/lib/db'
import { livemodeVisible } from './modo.ts'
import type { EstadoCliente, WebEstado } from './consultas.ts'
import { claveTelefono } from './stripe-eventos.ts'

type Fila = Record<string, unknown>

const iso = (v: unknown): string | null => (v == null ? null : new Date(v as string | Date).toISOString())
const txt = (v: unknown): string | null => (v == null || v === '' ? null : String(v))

// ───────── Cobros ─────────

/** Clientes «Sin asignar» de este modo: id → email (o nombre) para la tabla de cobros. */
export async function pendientesDeAsignar(): Promise<Map<number, string>> {
  const filas = await consulta<Fila>(
    `SELECT id, coalesce(email, nombre) AS quien FROM public.clientes WHERE livemode = $1 AND asignacion = 'pendiente'`,
    [livemodeVisible()],
  )
  return new Map(filas.map((f) => [Number(f.id), String(f.quien)]))
}

// ───────── Facturas ─────────

export type DatosClienteFactura = {
  clienteId: number
  nombre: string
  nif: string | null
  direccion: string | null
  planNombre: string | null
  estado: EstadoCliente
  metodoPago: string | null
}

/** Datos fiscales de los clientes con cobros pendientes de factura. */
export async function datosParaFacturas(clienteIds: number[]): Promise<Map<number, DatosClienteFactura>> {
  if (!clienteIds.length) return new Map()
  const filas = await consulta<Fila>(
    `SELECT id, nombre, nif, direccion, plan_nombre, estado, metodo_pago FROM public.clientes
      WHERE livemode = $1 AND id = ANY($2::bigint[])`,
    [livemodeVisible(), clienteIds],
  )
  return new Map(
    filas.map((f) => [
      Number(f.id),
      {
        clienteId: Number(f.id),
        nombre: String(f.nombre),
        nif: txt(f.nif)?.trim() || null,
        direccion: txt(f.direccion),
        planNombre: txt(f.plan_nombre),
        estado: f.estado as EstadoCliente,
        metodoPago: txt(f.metodo_pago),
      },
    ]),
  )
}

/** Fecha («AAAA-MM-DD») de la última factura emitida de ese año, o null. */
export async function ultimaFechaFactura(anio: number): Promise<string | null> {
  const [f] = await consulta<Fila>(
    `SELECT max(fecha)::text AS d FROM public.facturas WHERE anio = $1 AND livemode = $2`,
    [anio, livemodeVisible()],
  )
  return txt(f?.d)
}

// ───────── Sin asignar ─────────

export type ExtraSinAsignar = { paymentLinkId: string | null; cobroAt: string | null }

/** Enlace de pago y fecha del último pago de cada cliente sin asignar. */
export async function extrasSinAsignar(ids: number[]): Promise<Map<number, ExtraSinAsignar>> {
  if (!ids.length) return new Map()
  const filas = await consulta<Fila>(
    `SELECT c.id, c.stripe_payment_link_id,
            (SELECT max(b.fecha) FROM public.cobros b WHERE b.cliente_id = c.id AND b.estado = 'pagado') AS cobro_at
       FROM public.clientes c WHERE c.livemode = $1 AND c.id = ANY($2::bigint[])`,
    [livemodeVisible(), ids],
  )
  return new Map(filas.map((f) => [Number(f.id), { paymentLinkId: txt(f.stripe_payment_link_id), cobroAt: iso(f.cobro_at) }]))
}

export type DetalleLead = {
  leadKey: string
  titulo: string | null
  ciudad: string | null
  telefono: string | null
  ticketId: number | null
  /** Email del ticket o, si no, el primero de la ficha del lead. */
  email: string | null
  emails: string[]
}

const COLS_LEAD = `l.lead_key, l.title, coalesce(l.ciudad_real, l.ciudad) AS ciudad, l.phone, l.emails,
  t.id AS ticket_id, t.email_contacto`

const JOIN_TICKET = `LEFT JOIN LATERAL (
    SELECT k.id, k.email_contacto FROM public.tickets k WHERE k.lead_key = l.lead_key
     ORDER BY k.abierto DESC, k.creado_at DESC LIMIT 1) t ON true`

function aDetalle(f: Fila): DetalleLead {
  const emails = (txt(f.emails) ?? '')
    .split(/[\s,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes('@'))
  return {
    leadKey: String(f.lead_key),
    titulo: txt(f.title),
    ciudad: txt(f.ciudad),
    telefono: txt(f.phone),
    ticketId: f.ticket_id == null ? null : Number(f.ticket_id),
    email: txt(f.email_contacto)?.toLowerCase() ?? emails[0] ?? null,
    emails,
  }
}

/** Población, ticket y emails de los leads sugeridos. */
export async function detallesLeads(leadKeys: string[]): Promise<Map<string, DetalleLead>> {
  if (!leadKeys.length) return new Map()
  const filas = await consulta<Fila>(
    `SELECT ${COLS_LEAD} FROM public.leads l ${JOIN_TICKET} WHERE l.lead_key = ANY($1::text[])`,
    [leadKeys],
  )
  return new Map(filas.map((f) => [String(f.lead_key), aDetalle(f)]))
}

export const MAX_BUSQUEDA = 8

/** «Buscar otro lead…»: por nombre (sin tildes) o por teléfono (≥ 4 cifras). */
export async function buscarLeads(texto: string): Promise<DetalleLead[]> {
  const q = texto.trim().toLowerCase().slice(0, 100)
  if (q.length < 2) return []
  const digitos = q.replace(/\D/g, '')
  const valores: unknown[] = []
  const donde: string[] = []
  const sinTildes = (s: string) => `translate(lower(${s}), 'áéíóúàèìòùäëïöüâêîôûç', 'aeiouaeiouaeiouaeiouc')`
  const nombre = q.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\\%_]/g, (m) => `\\${m}`)
  if (/\p{L}/u.test(q)) {
    valores.push(`%${nombre}%`)
    donde.push(`${sinTildes("coalesce(l.title, '')")} LIKE $${valores.length}`)
  }
  if (digitos.length >= 4) {
    const clave = claveTelefono(digitos)
    valores.push(`%${digitos}%`)
    donde.push(`regexp_replace(coalesce(l.phone, ''), '\\D', '', 'g') LIKE $${valores.length}`)
    if (clave) {
      valores.push(clave)
      donde.push(`l.phone_normalizado = $${valores.length}`)
    }
  }
  if (!donde.length) return []
  valores.push(MAX_BUSQUEDA)
  const filas = await consulta<Fila>(
    `SELECT ${COLS_LEAD} FROM public.leads l ${JOIN_TICKET}
      WHERE ${donde.join(' OR ')}
      ORDER BY l.review_count DESC NULLS LAST, l.lead_key LIMIT $${valores.length}`,
    valores,
  )
  return filas.map(aDetalle)
}

// ───────── Impagos ─────────

export type ExtraImpago = { ciudad: string | null; telefono: string | null; motivo: string | null }

/** Población y teléfono (del lead, si no hay del cliente) y motivo del último fallo. */
export async function extrasImpagos(ids: number[]): Promise<Map<number, ExtraImpago>> {
  if (!ids.length) return new Map()
  const filas = await consulta<Fila>(
    `SELECT c.id, coalesce(l.ciudad_real, l.ciudad) AS ciudad, coalesce(c.telefono, l.phone) AS telefono,
            (SELECT b.motivo_fallo FROM public.cobros b WHERE b.cliente_id = c.id AND b.estado = 'fallido'
              ORDER BY b.fecha DESC LIMIT 1) AS motivo
       FROM public.clientes c LEFT JOIN public.leads l ON l.lead_key = c.lead_key
      WHERE c.livemode = $1 AND c.id = ANY($2::bigint[])`,
    [livemodeVisible(), ids],
  )
  return new Map(filas.map((f) => [Number(f.id), { ciudad: txt(f.ciudad), telefono: txt(f.telefono), motivo: txt(f.motivo) }]))
}

// ───────── Webs ─────────

export type WebFila = {
  clienteId: number
  nombre: string
  estado: EstadoCliente
  webDominio: string | null
  webUrl: string | null
  webEstado: WebEstado
  dominioDelCliente: boolean
  altaAt: string
  cancelaAt: string | null
  bajaAt: string | null
  despublicarDesde: string | null
  despublicadaAt: string | null
}

/**
 * Webs de los clientes: «Despublicar» primero, luego publicadas (las de clientes
 * que cancelan o no pagan, arriba), sin publicar y despublicadas.
 */
export async function websClientes(): Promise<WebFila[]> {
  const filas = await consulta<Fila>(
    `SELECT * FROM public.clientes
      WHERE livemode = $1 AND asignacion <> 'pendiente' AND sustituido_por IS NULL
        AND (web_estado <> 'sin_publicar' OR web_dominio IS NOT NULL OR estado <> 'baja')
      ORDER BY CASE web_estado WHEN 'despublicar' THEN 0 WHEN 'publicada' THEN 1 WHEN 'sin_publicar' THEN 2 ELSE 3 END,
               web_despublicar_desde NULLS LAST,
               CASE WHEN estado IN ('cancela', 'impago') THEN 0 ELSE 1 END, alta_at DESC, id`,
    [livemodeVisible()],
  )
  return filas.map((f) => ({
    clienteId: Number(f.id),
    nombre: String(f.nombre),
    estado: f.estado as EstadoCliente,
    webDominio: txt(f.web_dominio),
    webUrl: txt(f.web_url),
    webEstado: f.web_estado as WebEstado,
    dominioDelCliente: Boolean(f.dominio_del_cliente),
    altaAt: iso(f.alta_at)!,
    cancelaAt: iso(f.cancela_at),
    bajaAt: iso(f.baja_at),
    despublicarDesde: iso(f.web_despublicar_desde),
    despublicadaAt: iso(f.web_despublicada_at),
  }))
}

// ───────── Ajustes: conexión con Stripe ─────────

export type SaludStripe = {
  ultimoEventoAt: string | null
  errores7d: number
  ultimoError: { id: string; tipo: string; recibidoAt: string; error: string | null } | null
}

export async function saludStripe(): Promise<SaludStripe> {
  const lm = livemodeVisible()
  const [[s], [e]] = await Promise.all([
    consulta<Fila>(
      `SELECT max(recibido_at) AS ultimo,
              count(*) FILTER (WHERE resultado = 'error' AND recibido_at > now() - interval '7 days') AS errores
         FROM public.stripe_eventos WHERE livemode = $1`,
      [lm],
    ),
    consulta<Fila>(
      `SELECT id, tipo, recibido_at, error FROM public.stripe_eventos
        WHERE livemode = $1 AND resultado = 'error' ORDER BY recibido_at DESC LIMIT 1`,
      [lm],
    ),
  ])
  return {
    ultimoEventoAt: iso(s?.ultimo),
    errores7d: Number(s?.errores ?? 0),
    ultimoError: e ? { id: String(e.id), tipo: String(e.tipo), recibidoAt: iso(e.recibido_at)!, error: txt(e.error) } : null,
  }
}

export type AvisoStripe = {
  id: string
  tipo: string
  recibidoAt: string
  resultado: 'ok' | 'error' | 'ignorado' | null
  error: string | null
  repeticiones: number
  /** Si el aviso pide cancelar al final del periodo (suscripción actualizada). */
  cancelaAlFinal: boolean
  clienteNombre: string | null
  sinAsignar: boolean
  email: string | null
}

/** Últimos avisos de Stripe con el negocio al que se refieren (por `customer`). */
export async function avisosStripe(n = 10): Promise<AvisoStripe[]> {
  const filas = await consulta<Fila>(
    `SELECT e.id, e.tipo, e.recibido_at, e.resultado, e.error, e.repeticiones,
            (e.payload #>> '{data,object,cancel_at_period_end}') = 'true'
              OR (e.payload #>> '{data,object,cancel_at}') IS NOT NULL AS cancela_al_final,
            coalesce(e.payload #>> '{data,object,customer_details,email}', e.payload #>> '{data,object,customer_email}') AS email,
            c.nombre AS cliente_nombre, c.asignacion = 'pendiente' AS sin_asignar, c.email AS cliente_email
       FROM public.stripe_eventos e
       LEFT JOIN LATERAL (
            SELECT k.nombre, k.asignacion, k.email FROM public.clientes k
             WHERE k.livemode = e.livemode AND k.stripe_customer_id = e.payload #>> '{data,object,customer}'
             LIMIT 1) c ON true
      WHERE e.livemode = $1 ORDER BY e.recibido_at DESC LIMIT $2`,
    [livemodeVisible(), Math.max(1, Math.min(50, Math.floor(n)))],
  )
  return filas.map((f) => ({
    id: String(f.id),
    tipo: String(f.tipo),
    recibidoAt: iso(f.recibido_at)!,
    resultado: (txt(f.resultado) as AvisoStripe['resultado']) ?? null,
    error: txt(f.error),
    repeticiones: Number(f.repeticiones ?? 0),
    cancelaAlFinal: f.cancela_al_final === true,
    clienteNombre: txt(f.cliente_nombre),
    sinAsignar: f.sin_asignar === true,
    email: txt(f.email) ?? txt(f.cliente_email),
  }))
}
