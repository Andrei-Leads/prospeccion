/**
 * Eventos de Stripe → clientes y cobros (13/12/2026, `docs/clientes.md`).
 *
 * Dos piezas:
 *
 *   1. `interpretar(evento)`: PURA. Convierte el JSON de Stripe en una acción
 *      pequeña y tipada (`checkout`, `factura_pagada`, `factura_fallida`,
 *      `suscripcion`, `suscripcion_borrada` o `ignorar`). Aguanta las dos
 *      formas de la API:
 *        · la suscripción de una factura, en `invoice.subscription` (antigua)
 *          o en `invoice.parent.subscription_details.subscription` (2025+);
 *        · el precio de una línea, en `line.price` (antigua) o en
 *          `line.pricing.price_details.price` (2025+);
 *        · el fin de periodo, en `subscription.current_period_end` (antigua)
 *          o en `items.data[0].current_period_end` (2025+).
 *      Los campos «expandibles» pueden llegar como id o como objeto `{id}`.
 *
 *   2. `procesarEvento(payload)`: aplica la acción en UNA transacción:
 *        · idempotencia en `stripe_eventos` (un repetido solo suma
 *          `repeticiones`; uno que falló antes se vuelve a procesar);
 *        · cliente, cobro, estado e historial (`cliente_eventos`);
 *        · busca el lead (referencia → teléfono único → email único) y pasa
 *          su ticket a «Cliente» dentro de un SAVEPOINT (si falla, se anota y
 *          el cliente se guarda igual);
 *        · si algo falla, se deshace todo, el evento queda `error` y se lanza
 *          la excepción (el webhook responde 500 y Stripe reintenta).
 *
 * Orden de llegada: Stripe no lo garantiza. Los cobros son idempotentes por
 * sí solos; los cambios de ESTADO de un evento más antiguo que el último
 * aplicado (`clientes` no guarda columna para eso: se compara con la fecha del
 * último evento de Stripe que dejó rastro en `cliente_eventos`) se
 * ignoran, para que un `payment_failed` atrasado no deje en impago a quien ya
 * pagó.
 *
 * Solo importa `@/lib/db` (y de forma diferida, para que las pruebas puras no
 * necesiten base).
 */

import { centimosAEuros, euros, fechaCorta } from './dinero.ts'
import { nombreEnlace, nombrePlan, precioConocido } from './planes.ts'

// ───────────────────────── Tipos ─────────────────────────

export type Contacto = {
  nombre: string | null
  email: string | null
  telefono: string | null
  nif: string | null
  direccion: string | null
}

export type LineaFactura = {
  priceId: string | null
  /** € IVA incluido (importe de la línea). */
  importe: number
  recurrente: boolean
  prorrateo: boolean
  descripcion: string | null
  /** Fin del periodo que paga la línea (ISO). */
  periodoFin: string | null
  /**
   * €/mes de la línea recurrente, ya con sus descuentos. Null si no es
   * recurrente o si el payload no dice cada cuánto se cobra (precio que no
   * está en `planes.ts` y sin `price.recurring` / `plan.interval`).
   */
  mensual: number | null
}

export type Accion =
  | {
      tipo: 'checkout'
      modo: 'subscription' | 'payment'
      sesionId: string
      clienteStripe: string | null
      suscripcion: string | null
      factura: string | null
      enlacePago: string | null
      /** `client_reference_id`: el `lead_key` si el enlace lo llevaba. */
      referencia: string | null
      contacto: Contacto
      importe: number
      pagado: boolean
      fecha: string
    }
  | {
      tipo: 'factura_pagada'
      factura: string
      clienteStripe: string
      suscripcion: string | null
      importe: number
      fecha: string
      concepto: string
      lineas: LineaFactura[]
      /** Precio de la cuota (línea recurrente), si lo hay. */
      priceId: string | null
      /**
       * €/mes de las líneas recurrentes sin prorrateo, con descuentos. Null si
       * no las hay o si de alguna no se sabe el intervalo: entonces la cuota
       * del cliente no se toca.
       */
      cuota: number | null
      periodoFin: string | null
      contacto: Contacto
    }
  | {
      tipo: 'factura_fallida'
      factura: string
      clienteStripe: string
      suscripcion: string | null
      importe: number
      intento: number
      proximoReintento: string | null
      fecha: string
      concepto: string
      contacto: Contacto
    }
  | {
      tipo: 'suscripcion'
      suscripcion: string
      clienteStripe: string
      /** `status` de Stripe: active, trialing, past_due, unpaid, canceled… */
      estadoStripe: string
      cancelaAlFinal: boolean
      cancelaAt: string | null
      periodoFin: string | null
      priceId: string | null
      /** €/mes IVA incluido (anual → /12), a precio de lista. */
      cuota: number | null
      /**
       * La suscripción tiene descuentos: su precio de lista no es lo que se
       * cobra, así que no pisa la cuota que dejó la última factura.
       */
      conDescuento: boolean
      fecha: string
    }
  | { tipo: 'suscripcion_borrada'; suscripcion: string; clienteStripe: string; fecha: string }
  /** `checkout.session.async_payment_failed`: el pago asíncrono no se cobró. */
  | { tipo: 'checkout_fallido'; sesionId: string; clienteStripe: string | null; suscripcion: string | null }
  | { tipo: 'ignorar'; motivo: string }

export type EventoInterpretado = {
  id: string
  tipo: string
  livemode: boolean
  /** `created` del evento (ISO). */
  creado: string
  accion: Accion
}

/** El JSON no es un evento de Stripe (o le falta algo imprescindible). */
export class EventoInvalido extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'EventoInvalido'
  }
}

// ───────────────────────── Lectura defensiva ─────────────────────────

type Obj = Record<string, unknown>

const esObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const obj = (v: unknown): Obj => (esObj(v) ? v : {})
const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)
const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : esObj(v) && Array.isArray(v.data) ? v.data : [])

/** Campo expandible: `"cus_…"` o `{ id: "cus_…", … }`. */
function idDe(v: unknown): string | null {
  if (typeof v === 'string') return texto(v)
  if (esObj(v)) return texto(v.id)
  return null
}

/** Segundos Unix → ISO. */
function isoDe(v: unknown): string | null {
  const n = numero(v)
  return n == null || n <= 0 ? null : new Date(n * 1000).toISOString()
}

function exigir<T>(v: T | null, que: string): T {
  if (v == null) throw new EventoInvalido(`Falta ${que}.`)
  return v
}

function direccionDe(v: unknown): string | null {
  const d = obj(v)
  const partes = [d.line1, d.line2, [d.postal_code, d.city].map(texto).filter(Boolean).join(' '), d.state, d.country]
    .map(texto)
    .filter((x): x is string => Boolean(x))
  return partes.length ? partes.join(', ') : null
}

function nifDe(v: unknown): string | null {
  for (const t of lista(v)) {
    const valor = texto(obj(t).value)
    if (valor) return valor
  }
  return null
}

// ───────────────────────── Intérprete ─────────────────────────

/** `lead_key` posible (mismo formato que en el resto de la app). */
export const RE_LEAD_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/

function interpretarCheckout(s: Obj, fecha: string): Accion {
  const modo = texto(s.mode)
  if (modo !== 'subscription' && modo !== 'payment') {
    return { tipo: 'ignorar', motivo: `Sesión de Checkout en modo «${modo ?? '¿?'}».` }
  }
  const det = obj(s.customer_details)
  const ref = texto(s.client_reference_id)
  return {
    tipo: 'checkout',
    modo,
    sesionId: exigir(texto(s.id), 'el id de la sesión'),
    clienteStripe: idDe(s.customer),
    suscripcion: idDe(s.subscription),
    factura: idDe(s.invoice),
    enlacePago: idDe(s.payment_link),
    referencia: ref && RE_LEAD_KEY.test(ref) ? ref : null,
    contacto: {
      nombre: texto(det.business_name) ?? texto(det.name),
      email: texto(det.email) ?? texto(s.customer_email),
      telefono: texto(det.phone),
      nif: nifDe(det.tax_ids),
      direccion: direccionDe(det.address),
    },
    importe: centimosAEuros(numero(s.amount_total) ?? 0),
    pagado: s.payment_status === 'paid' || s.payment_status === 'no_payment_required',
    fecha: isoDe(s.created) ?? fecha,
  }
}

/**
 * Meses que cubre el periodo de una línea (forma 2025+, sin `recurring`):
 * 28–31 días = 1 mes; también 3, 6 y 12 meses. Otro largo (prorrateo,
 * periodo raro) → null y la cuota no se toca.
 */
function mesesDelPeriodo(periodo: Obj): number | null {
  const ini = numero(periodo.start)
  const fin = numero(periodo.end)
  if (ini == null || fin == null || fin <= ini) return null
  const dias = (fin - ini) / 86400
  for (const m of [1, 3, 6, 12]) {
    if (dias >= m * 28 && dias <= m * 31 + 1) return m
  }
  return null
}

/** Meses que cubre un intervalo de Stripe, o null si no se reconoce. */
function mesesDe(intervalo: string | null, cada: number | null): number | null {
  const n = cada != null && cada > 0 ? cada : 1
  switch (intervalo) {
    case 'year':
      return 12 * n
    case 'month':
      return n
    case 'week':
      return n / 4.345
    case 'day':
      return n / 30.4
    default:
      return null
  }
}

/**
 * Céntimos de descuento de una línea. Según la versión de la API vienen en
 * `discount_amounts` o en `pretax_credit_amounts` (tipo `discount`); si
 * vienen en las dos, es el mismo descuento: se toma la mayor, nunca la suma.
 */
function descuentoDe(l: Obj): number {
  const suma = (v: unknown, soloDescuentos: boolean) =>
    lista(v)
      .map(obj)
      .filter((x) => !soloDescuentos || x.type === 'discount')
      .reduce((s, x) => s + (numero(x.amount) ?? 0), 0)
  return Math.max(suma(l.discount_amounts, false), suma(l.pretax_credit_amounts, true))
}

function lineasDe(f: Obj): LineaFactura[] {
  return lista(f.lines).map((l0) => {
    const l = obj(l0)
    const precioViejo = obj(l.price)
    const padre = obj(l.parent)
    const detSub = obj(padre.subscription_item_details)
    const priceId =
      idDe(l.price) ?? idDe(obj(obj(l.pricing).price_details).price) ?? idDe(obj(l.plan))
    const recurrente =
      l.type === 'subscription' ||
      precioViejo.type === 'recurring' ||
      padre.type === 'subscription_item_details' ||
      (priceId != null && precioConocido(priceId)?.recurrente === true)
    // Cada cuánto se cobra: los precios de `planes.ts` son mensuales; si no,
    // `price.recurring` (forma antigua) o `plan.interval`. La forma 2025+ solo
    // trae el id del precio: sin él en `planes.ts`, se deduce del periodo.
    const recurrencia = obj(precioViejo.recurring)
    const planViejo = obj(l.plan)
    const meses = precioConocido(priceId)?.recurrente
      ? 1
      : (mesesDe(
          texto(recurrencia.interval) ?? texto(planViejo.interval),
          numero(recurrencia.interval_count) ?? numero(planViejo.interval_count),
        ) ?? mesesDelPeriodo(obj(l.period)))
    // `amount` es antes de descuentos: el MRR es lo que de verdad se cobra.
    const neto = Math.max(0, (numero(l.amount) ?? 0) - descuentoDe(l))
    return {
      priceId,
      importe: centimosAEuros(numero(l.amount) ?? 0),
      recurrente,
      prorrateo: l.proration === true || detSub.proration === true,
      descripcion: texto(l.description),
      periodoFin: isoDe(obj(l.period).end),
      mensual: recurrente && meses != null ? Math.round(neto / meses) / 100 : null,
    }
  })
}

function suscripcionDeFactura(f: Obj, lineas: unknown[]): string | null {
  const directa = idDe(f.subscription)
  if (directa) return directa
  const nueva = idDe(obj(obj(f.parent).subscription_details).subscription)
  if (nueva) return nueva
  for (const l of lineas) {
    const s = idDe(obj(obj(obj(l).parent).subscription_item_details).subscription) ?? idDe(obj(l).subscription)
    if (s) return s
  }
  return null
}

function contactoDeFactura(f: Obj): Contacto {
  return {
    nombre: texto(f.customer_name),
    email: texto(f.customer_email),
    telefono: texto(f.customer_phone),
    nif: nifDe(f.customer_tax_ids),
    direccion: direccionDe(f.customer_address),
  }
}

function conceptoDe(lineas: LineaFactura[], suscripcion: string | null): string {
  const conImporte = lineas.filter((l) => l.importe > 0)
  const nombres = [...new Set(conImporte.map((l) => nombrePlan(l.priceId, l.importe, l.recurrente)))]
  if (nombres.length) return nombres.join(' + ')
  return suscripcion ? 'Cuota mensual' : 'Pago'
}

function interpretarFactura(f: Obj, tipo: 'factura_pagada' | 'factura_fallida', fecha: string): Accion {
  const lineas = lineasDe(f)
  const suscripcion = suscripcionDeFactura(f, lista(f.lines))
  const factura = exigir(texto(f.id), 'el id de la factura')
  const clienteStripe = exigir(idDe(f.customer), 'el cliente de la factura')
  const concepto = conceptoDe(lineas, suscripcion)
  const contacto = contactoDeFactura(f)

  if (tipo === 'factura_fallida') {
    return {
      tipo,
      factura,
      clienteStripe,
      suscripcion,
      importe: centimosAEuros(numero(f.amount_due) ?? numero(f.total) ?? 0),
      intento: Math.max(1, numero(f.attempt_count) ?? 1),
      proximoReintento: isoDe(f.next_payment_attempt),
      fecha,
      concepto,
      contacto,
    }
  }

  const cuotas = lineas.filter((l) => l.recurrente && !l.prorrateo)
  return {
    tipo,
    factura,
    clienteStripe,
    suscripcion,
    importe: centimosAEuros(numero(f.amount_paid) ?? numero(f.total) ?? 0),
    fecha: isoDe(obj(f.status_transitions).paid_at) ?? fecha,
    concepto,
    lineas,
    priceId: cuotas[0]?.priceId ?? null,
    cuota:
      cuotas.length && cuotas.every((l) => l.mensual != null)
        ? Math.round(cuotas.reduce((s, l) => s + l.mensual!, 0) * 100) / 100
        : null,
    periodoFin: cuotas[0]?.periodoFin ?? lineas.find((l) => l.recurrente)?.periodoFin ?? null,
    contacto,
  }
}

function interpretarSuscripcion(s: Obj, fecha: string): Accion {
  const items = lista(s.items).map(obj)
  const primero = items[0] ?? {}
  let total = 0
  let hayPrecio = false
  for (const it of items) {
    const precio = obj(it.price ?? it.plan)
    const unidad = numero(precio.unit_amount) ?? numero(precio.amount)
    if (unidad == null) continue
    const rec = obj(precio.recurring)
    const intervalo = texto(rec.interval) ?? texto(precio.interval) ?? 'month'
    const meses = mesesDe(intervalo, numero(rec.interval_count) ?? numero(precio.interval_count)) ?? 1
    total += (unidad * (numero(it.quantity) ?? 1)) / meses
    hayPrecio = true
  }
  return {
    tipo: 'suscripcion',
    suscripcion: exigir(texto(s.id), 'el id de la suscripción'),
    clienteStripe: exigir(idDe(s.customer), 'el cliente de la suscripción'),
    estadoStripe: texto(s.status) ?? 'desconocido',
    cancelaAlFinal: s.cancel_at_period_end === true,
    cancelaAt: isoDe(s.cancel_at),
    periodoFin: isoDe(s.current_period_end) ?? isoDe(primero.current_period_end),
    priceId: idDe(primero.price) ?? idDe(primero.plan),
    cuota: hayPrecio ? Math.round(total) / 100 : null,
    conDescuento: esObj(s.discount) || lista(s.discounts).length > 0,
    fecha,
  }
}

/**
 * JSON de un evento de Stripe → acción. Lanza `EventoInvalido` si no tiene
 * forma de evento o si a un evento conocido le falta un id imprescindible.
 */
export function interpretar(evento: unknown): EventoInterpretado {
  if (!esObj(evento) || evento.object !== 'event') throw new EventoInvalido('No es un evento de Stripe.')
  const id = texto(evento.id)
  if (!id || !/^evt_[A-Za-z0-9_]{1,250}$/.test(id)) throw new EventoInvalido('Id de evento inválido.')
  const tipo = texto(evento.type)
  if (!tipo) throw new EventoInvalido('Falta el tipo del evento.')
  if (typeof evento.livemode !== 'boolean') throw new EventoInvalido('Falta livemode.')
  const creado = isoDe(evento.created) ?? new Date().toISOString()
  const o = obj(obj(evento.data).object)

  let accion: Accion
  switch (tipo) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      accion = interpretarCheckout(o, creado)
      break
    case 'checkout.session.async_payment_failed':
      accion = {
        tipo: 'checkout_fallido',
        sesionId: exigir(texto(o.id), 'el id de la sesión'),
        clienteStripe: idDe(o.customer),
        suscripcion: idDe(o.subscription),
      }
      break
    case 'invoice.paid':
      accion = interpretarFactura(o, 'factura_pagada', creado)
      break
    case 'invoice.payment_failed':
      accion = interpretarFactura(o, 'factura_fallida', creado)
      break
    case 'customer.subscription.updated':
      accion = interpretarSuscripcion(o, creado)
      // Una suscripción ya cancelada se trata como el borrado.
      if (accion.tipo === 'suscripcion' && accion.estadoStripe === 'canceled') {
        accion = {
          tipo: 'suscripcion_borrada',
          suscripcion: accion.suscripcion,
          clienteStripe: accion.clienteStripe,
          fecha: isoDe(o.ended_at) ?? isoDe(o.canceled_at) ?? creado,
        }
      }
      break
    case 'customer.subscription.deleted':
      accion = {
        tipo: 'suscripcion_borrada',
        suscripcion: exigir(texto(o.id), 'el id de la suscripción'),
        clienteStripe: exigir(idDe(o.customer), 'el cliente de la suscripción'),
        fecha: isoDe(o.ended_at) ?? isoDe(o.canceled_at) ?? creado,
      }
      break
    default:
      accion = { tipo: 'ignorar', motivo: `Evento «${tipo}» sin uso en la app.` }
  }
  return { id, tipo, livemode: evento.livemode, creado, accion }
}

// ───────────────────────── Teléfono ─────────────────────────

/**
 * Teléfono → la forma de `leads.phone_normalizado` (`34` + 9 dígitos; los
 * extranjeros, sus dígitos). Null si no parece un número completo. Copia
 * mínima de `telefono.ts` del CRM: esta zona no importa nada suyo.
 */
export function claveTelefono(tel: string | null | undefined): string | null {
  if (!tel) return null
  let d = tel.replace(/\D/g, '')
  if (d.startsWith('00')) d = d.slice(2)
  if (d.length === 9) return `34${d}`
  if (d.length >= 10 && d.length <= 15) return d
  return null
}

// ───────────────────────── Proceso (con base) ─────────────────────────

/** Lo mínimo de `pg` que se usa (un `PoolClient`). */
export type Conexion = { query: (sql: string, valores?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> }

export type ResultadoProceso = {
  resultado: 'ok' | 'ignorado' | 'repetido'
  clienteId: number | null
  nota: string | null
}

type FilaCliente = {
  id: number
  lead_key: string | null
  asignacion: string
  nombre: string
  estado: string
  cuota: string | null
  stripe_subscription_id: string | null
  cancela_at: Date | string | null
  impago_desde: Date | string | null
  web_estado: string
  plan_nombre: string | null
  sustituido_por: number | string | null
}

const NOMBRE_PROVISIONAL = 'Cliente de Stripe'

async function una<T>(c: Conexion, sql: string, valores: unknown[] = []): Promise<T | null> {
  const { rows } = await c.query(sql, valores)
  return (rows[0] as T | undefined) ?? null
}

async function anotar(
  c: Conexion,
  clienteId: number,
  tipo: string,
  textoEvento: string,
  eventoId: string | null,
  importe: number | null = null,
  origen: 'stripe' | 'ysst' | 'sistema' = 'stripe',
): Promise<void> {
  await c.query(
    `INSERT INTO public.cliente_eventos (cliente_id, tipo, texto, importe, origen, stripe_evento_id)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [clienteId, tipo, textoEvento, importe, origen, eventoId],
  )
}

const COLUMNAS_CLIENTE = `id, lead_key, asignacion, nombre, estado, cuota, stripe_subscription_id,
  cancela_at, impago_desde, web_estado, plan_nombre, sustituido_por`

/**
 * Cliente por id de cliente de Stripe, suscripción o sesión, bloqueado. Si el
 * que casa fue sustituido (`sustituido_por`), devuelve el que lo sustituye:
 * un sustituido es una baja que nunca se resucita (`clientes_sustituido_check`).
 */
async function buscarCliente(
  c: Conexion,
  claves: { clienteStripe?: string | null; suscripcion?: string | null; sesion?: string | null },
): Promise<FilaCliente | null> {
  const pruebas: [string, string | null | undefined][] = [
    ['stripe_customer_id', claves.clienteStripe],
    ['stripe_subscription_id', claves.suscripcion],
    ['stripe_checkout_session_id', claves.sesion],
  ]
  for (const [col, valor] of pruebas) {
    if (!valor) continue
    const f = await una<FilaCliente>(
      c,
      `SELECT ${COLUMNAS_CLIENTE} FROM public.clientes WHERE ${col} = $1 ORDER BY id LIMIT 1 FOR UPDATE`,
      [valor],
    )
    if (f) return vigente(c, f)
  }
  return null
}

/** Sigue la cadena de `sustituido_por` hasta el cliente vigente (bloqueado). */
async function vigente(c: Conexion, f: FilaCliente): Promise<FilaCliente> {
  let actual = f
  for (let i = 0; actual.sustituido_por != null && i < 10; i++) {
    const s = await una<FilaCliente>(c, `SELECT ${COLUMNAS_CLIENTE} FROM public.clientes WHERE id = $1 FOR UPDATE`, [
      actual.sustituido_por,
    ])
    if (!s) break
    actual = s
  }
  return actual
}

/**
 * ¿Este evento es más antiguo que el último de facturas o suscripción que
 * dejó rastro en el historial del cliente? Entonces no se toca el estado (sí
 * se guardan sus cobros). El checkout no cuenta: suele llevar una marca de
 * tiempo un segundo posterior a la primera factura.
 */
async function esAtrasado(c: Conexion, clienteId: number, creado: string): Promise<boolean> {
  const f = await una<{ atrasado: boolean }>(
    c,
    `SELECT EXISTS (
       SELECT 1 FROM public.cliente_eventos ce
         JOIN public.stripe_eventos se ON se.id = ce.stripe_evento_id
        WHERE ce.cliente_id = $1 AND se.creado_stripe > $2::timestamptz
          AND se.tipo IN ('invoice.paid', 'invoice.payment_failed',
                          'customer.subscription.updated', 'customer.subscription.deleted')
     ) AS atrasado`,
    [clienteId, creado],
  )
  return Boolean(f?.atrasado)
}

async function crearClienteStripe(
  c: Conexion,
  ev: EventoInterpretado,
  datos: {
    clienteStripe: string | null
    suscripcion: string | null
    sesion: string | null
    enlace: string | null
    contacto: Contacto
    estado: string
    plan: string | null
    priceId: string | null
    cuota: number | null
    proximoCobro: string | null
    alta: string
  },
): Promise<FilaCliente> {
  const k = datos.contacto
  const f = await una<FilaCliente>(
    c,
    `INSERT INTO public.clientes
       (asignacion, nombre, livemode, origen, stripe_customer_id, stripe_subscription_id,
        stripe_checkout_session_id, stripe_payment_link_id, stripe_price_id, plan_nombre, cuota, estado,
        alta_at, proximo_cobro, impago_desde, contacto_nombre, email, telefono, nif, direccion)
     VALUES ('pendiente', $1, $2, 'stripe', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
             CASE WHEN $10 = 'impago' THEN $11::timestamptz END, $13, $14, $15, $16, $17)
     RETURNING ${COLUMNAS_CLIENTE}`,
    [
      (k.nombre ?? k.email ?? NOMBRE_PROVISIONAL).slice(0, 200),
      ev.livemode,
      datos.clienteStripe,
      datos.suscripcion,
      datos.sesion,
      datos.enlace,
      datos.priceId,
      datos.plan,
      datos.cuota,
      datos.estado,
      datos.alta,
      datos.proximoCobro,
      k.nombre,
      k.email,
      k.telefono,
      k.nif,
      k.direccion,
    ],
  )
  return f!
}

/** Rellena los datos de contacto que falten (nunca pisa lo que ya hay). */
async function completarContacto(c: Conexion, id: number, k: Contacto): Promise<void> {
  await c.query(
    `UPDATE public.clientes
        SET nombre = CASE WHEN nombre = $7 AND coalesce($2, $3) IS NOT NULL THEN left(coalesce($2, $3), 200) ELSE nombre END,
            contacto_nombre = coalesce(contacto_nombre, $2),
            email = coalesce(email, $3),
            telefono = coalesce(telefono, $4),
            nif = coalesce(nif, $5),
            direccion = coalesce(direccion, $6),
            actualizado_at = now()
      WHERE id = $1`,
    [id, k.nombre, k.email, k.telefono, k.nif, k.direccion, NOMBRE_PROVISIONAL],
  )
}

type Coincidencia = { leadKey: string; motivo: string }

/**
 * Lead seguro para un pago: `client_reference_id` → teléfono exacto y único
 * (`leads.phone_normalizado`) → email exacto y único (`tickets.email_contacto`).
 */
export async function buscarLeadSeguro(
  c: Conexion,
  datos: { referencia: string | null; telefono: string | null; email: string | null },
): Promise<Coincidencia | null> {
  if (datos.referencia) {
    const f = await una<{ lead_key: string }>(c, 'SELECT lead_key FROM public.leads WHERE lead_key = $1', [
      datos.referencia,
    ])
    if (f) return { leadKey: f.lead_key, motivo: 'referencia del enlace de pago' }
  }
  const tel = claveTelefono(datos.telefono)
  if (tel) {
    const { rows } = await c.query('SELECT lead_key FROM public.leads WHERE phone_normalizado = $1 LIMIT 2', [tel])
    if (rows.length === 1) return { leadKey: String(rows[0].lead_key), motivo: 'mismo teléfono' }
  }
  const email = datos.email?.trim().toLowerCase()
  if (email) {
    const { rows } = await c.query(
      'SELECT DISTINCT lead_key FROM public.tickets WHERE lower(email_contacto) = $1 LIMIT 2',
      [email],
    )
    if (rows.length === 1) return { leadKey: String(rows[0].lead_key), motivo: 'mismo email' }
  }
  return null
}

/**
 * Pasa el ticket del lead a «Cliente» en un SAVEPOINT. Si falla (lead «no
 * llamar», ticket bloqueado…), lo deshace solo a él y lo anota.
 */
export async function ticketACliente(
  c: Conexion,
  clienteId: number,
  leadKey: string,
  nota: string,
  cuota: number | null,
  eventoId: string | null,
  origen: 'stripe' | 'ysst' | 'sistema',
): Promise<boolean> {
  await c.query('SAVEPOINT ticket_cliente')
  try {
    const f = await una<{ r: string }>(c, 'SELECT public.clientes_ticket_a_cliente($1, $2, $3) AS r', [
      leadKey,
      nota,
      cuota,
    ])
    await c.query('RELEASE SAVEPOINT ticket_cliente')
    await anotar(c, clienteId, 'ticket', f?.r ?? 'Ticket pasado a «Cliente».', eventoId, null, origen)
    return true
  } catch (e) {
    await c.query('ROLLBACK TO SAVEPOINT ticket_cliente')
    await c.query('RELEASE SAVEPOINT ticket_cliente')
    const msg = e instanceof Error ? e.message : String(e)
    await anotar(c, clienteId, 'ticket', `No se pudo pasar el ticket a «Cliente»: ${msg}`, eventoId, null, origen)
    return false
  }
}

/**
 * Cliente del mismo lead y del mismo modo que espera su pago de Stripe: uno
 * creado a mano («Sin Stripe», p. ej. al cerrar el ticket como «Cliente»; los
 * manuales son live, así que un pago de prueba nunca lo toca) o uno de pago
 * único que ahora se suscribe al plan mensual. Bloqueado.
 */
async function manualDelLead(c: Conexion, livemode: boolean, leadKey: string, salvo: number | null = null) {
  return una<FilaCliente>(
    c,
    `SELECT ${COLUMNAS_CLIENTE} FROM public.clientes
      WHERE lead_key = $1 AND livemode = $2 AND estado <> 'baja' AND id IS DISTINCT FROM $3
        AND (origen = 'manual' OR (estado = 'pago_unico' AND stripe_subscription_id IS NULL))
      ORDER BY id DESC LIMIT 1 FOR UPDATE`,
    [leadKey, livemode, salvo],
  )
}

/**
 * El checkout llega antes que nada de Stripe y su lead ya tiene un cliente
 * manual: ese cliente pasa a ser el de Stripe (no se crea otro).
 */
async function adoptarManual(
  c: Conexion,
  ev: EventoInterpretado,
  a: Extract<Accion, { tipo: 'checkout' }>,
): Promise<FilaCliente | null> {
  const m = await buscarLeadSeguro(c, { referencia: a.referencia, telefono: a.contacto.telefono, email: a.contacto.email })
  if (!m) return null
  const cl = await manualDelLead(c, ev.livemode, m.leadKey)
  if (!cl) return null
  await c.query(
    `UPDATE public.clientes
        SET origen = 'stripe', stripe_customer_id = $2, stripe_checkout_session_id = $3, actualizado_at = now()
      WHERE id = $1`,
    [cl.id, a.clienteStripe, a.sesionId],
  )
  await anotar(c, cl.id, 'vinculacion', `Pago de Stripe enlazado a este cliente, dado de alta sin Stripe (${m.motivo}).`, ev.id)
  return cl
}

/**
 * Un cliente de Stripe acaba de quedar vinculado a un lead (por el webhook o a
 * mano desde «Sin asignar») y el lead ya tenía un cliente manual (o de pago
 * único sin suscripción). El historial no se puede mover (es inmutable), así
 * que manda el de Stripe: hereda las notas, la web y el contacto que le
 * falten, y el otro se cierra como sustituido (baja con la fecha de su alta,
 * para que no cuente en el MRR de ningún mes). Devuelve el id sustituido.
 */
export async function sustituirManual(
  c: Conexion,
  cl: { id: number; livemode: boolean },
  leadKey: string,
  eventoId: string | null,
  origen: 'stripe' | 'ysst' = 'stripe',
): Promise<number | null> {
  const m = await manualDelLead(c, cl.livemode, leadKey, cl.id)
  if (!m) return null
  await c.query(
    `UPDATE public.clientes s
        SET notas = coalesce(s.notas, m.notas),
            contacto_nombre = coalesce(s.contacto_nombre, m.contacto_nombre), email = coalesce(s.email, m.email),
            telefono = coalesce(s.telefono, m.telefono), nif = coalesce(s.nif, m.nif), direccion = coalesce(s.direccion, m.direccion),
            web_dominio = coalesce(s.web_dominio, m.web_dominio), web_url = coalesce(s.web_url, m.web_url),
            web_repo = coalesce(s.web_repo, m.web_repo),
            alta_at = least(s.alta_at, m.alta_at), actualizado_at = now()
       FROM public.clientes m
      WHERE s.id = $1 AND m.id = $2`,
    [cl.id, m.id],
  )
  await c.query(
    `UPDATE public.clientes
        SET estado = 'baja', baja_at = alta_at, cancela_at = NULL, proximo_cobro = NULL,
            impago_desde = NULL, proximo_reintento = NULL, sustituido_por = $2,
            web_estado = 'sin_publicar', web_despublicar_desde = NULL, web_despublicada_at = NULL,
            actualizado_at = now()
      WHERE id = $1`,
    [m.id, cl.id],
  )
  await anotar(c, m.id, 'baja', `Sustituido por el cliente de Stripe #${cl.id}: el pago llegó por Stripe.`, eventoId, null, origen)
  await anotar(c, cl.id, 'vinculacion', `Sustituye al cliente #${m.id}, dado de alta sin Stripe.`, eventoId, null, origen)
  return m.id
}

async function vincularSiSeguro(
  c: Conexion,
  ev: EventoInterpretado,
  cl: FilaCliente,
  datos: { referencia: string | null; contacto: Contacto },
): Promise<void> {
  if (cl.asignacion !== 'pendiente') return
  const m = await buscarLeadSeguro(c, {
    referencia: datos.referencia,
    telefono: datos.contacto.telefono,
    email: datos.contacto.email,
  })
  if (!m) {
    await anotar(c, cl.id, 'vinculacion', 'Sin asignar: no hay un lead que coincida con seguridad.', ev.id)
    return
  }
  await c.query(
    `UPDATE public.clientes SET lead_key = $2, asignacion = 'auto', actualizado_at = now() WHERE id = $1`,
    [cl.id, m.leadKey],
  )
  const lead = await una<{ title: string | null }>(c, 'SELECT title FROM public.leads WHERE lead_key = $1', [m.leadKey])
  await anotar(c, cl.id, 'vinculacion', `Vinculado al lead «${lead?.title ?? m.leadKey}» (${m.motivo}).`, ev.id)
  const cuota = cl.cuota == null ? null : Number(cl.cuota)
  await sustituirManual(c, { id: cl.id, livemode: ev.livemode }, m.leadKey, ev.id)
  await ticketACliente(c, cl.id, m.leadKey, `Pago en Stripe · ${cl.plan_nombre ?? 'cliente'}`, cuota, ev.id, 'stripe')
}

/**
 * Vínculo a mano desde «Sin asignar» (`vincularLead` de `consultas.ts`, ya
 * con el cliente bloqueado y el lead comprobado): asigna el lead, sustituye su
 * cliente manual si este es de Stripe (como `vincularSiSeguro`) y pasa el
 * ticket a «Cliente». Devuelve si el ticket se movió.
 */
export async function vincularAMano(
  c: Conexion,
  cl: { id: number; origen: string; livemode: boolean; planNombre: string | null; cuota: number | null },
  leadKey: string,
  tituloLead: string | null,
): Promise<boolean> {
  await c.query(
    `UPDATE public.clientes SET lead_key = $2, asignacion = 'manual', actualizado_at = now() WHERE id = $1`,
    [cl.id, leadKey],
  )
  await anotar(c, cl.id, 'vinculacion', `Vinculado a mano al lead «${tituloLead ?? leadKey}».`, null, null, 'ysst')
  if (cl.origen === 'stripe') await sustituirManual(c, cl, leadKey, null, 'ysst')
  return ticketACliente(
    c,
    cl.id,
    leadKey,
    `Cliente · ${cl.planNombre ?? 'vinculado desde Clientes'}`,
    cl.cuota,
    null,
    'ysst',
  )
}

// ── Cada acción ──

async function aplicarCheckout(
  c: Conexion,
  ev: EventoInterpretado,
  a: Extract<Accion, { tipo: 'checkout' }>,
): Promise<{ id: number | null; ignorado: string | null }> {
  let cl = await buscarCliente(c, { clienteStripe: a.clienteStripe, suscripcion: a.suscripcion, sesion: a.sesionId })

  // Pago asíncrono (SEPA, transferencia…) aún sin cobrar: no es un pago ni un
  // alta. No se crea cliente ni se toca su estado; lo completa
  // `checkout.session.async_payment_succeeded` (misma sesión, ya `paid`).
  if (!a.pagado) {
    if (!cl) return { id: null, ignorado: 'Pago pendiente de confirmar por Stripe (método asíncrono): aún no hay cliente.' }
    await anotar(c, cl.id, 'datos', 'Pago de Checkout pendiente de confirmar por Stripe (método asíncrono).', ev.id)
    return { id: cl.id, ignorado: null }
  }

  // Su lead ya tenía un cliente «Sin Stripe»: ese pasa a ser el de Stripe.
  cl ??= await adoptarManual(c, ev, a)
  const plan = a.modo === 'payment' ? nombrePlan(null, a.importe, false) : null
  const enlace = nombreEnlace(a.enlacePago)

  if (!cl) {
    cl = await crearClienteStripe(c, ev, {
      clienteStripe: a.clienteStripe,
      suscripcion: a.suscripcion,
      sesion: a.sesionId,
      enlace: a.enlacePago,
      contacto: a.contacto,
      estado: a.modo === 'payment' ? 'pago_unico' : 'activo',
      plan,
      priceId: null,
      cuota: null,
      proximoCobro: null,
      alta: a.fecha,
    })
    await anotar(
      c,
      cl.id,
      'alta',
      `Alta desde Stripe${enlace ? ` · ${enlace}` : ''}${a.modo === 'payment' ? ' · pago único' : ''}.`,
      ev.id,
      a.importe || null,
    )
  } else {
    await c.query(
      `UPDATE public.clientes
          SET stripe_customer_id = coalesce(stripe_customer_id, $2),
              stripe_subscription_id = coalesce($3, stripe_subscription_id),
              stripe_checkout_session_id = coalesce(stripe_checkout_session_id, $4),
              stripe_payment_link_id = coalesce(stripe_payment_link_id, $5),
              plan_nombre = coalesce(plan_nombre, $6),
              estado = CASE WHEN $7 = 'subscription' AND estado IN ('baja', 'pago_unico') AND sustituido_por IS NULL
                            THEN 'activo' ELSE estado END,
              baja_at = CASE WHEN $7 = 'subscription' AND estado IN ('baja', 'pago_unico') AND sustituido_por IS NULL
                             THEN NULL ELSE baja_at END,
              alta_at = least(alta_at, $8::timestamptz),
              actualizado_at = now()
        WHERE id = $1`,
      [cl.id, a.clienteStripe, a.suscripcion, a.sesionId, a.enlacePago, plan, a.modo, a.fecha],
    )
    await anotar(c, cl.id, 'datos', `Pago de Checkout recibido${enlace ? ` (${enlace})` : ''}.`, ev.id)
  }
  await completarContacto(c, cl.id, a.contacto)

  // Pago único: el cobro sale de la sesión (no hay factura de suscripción).
  if (a.modo === 'payment') {
    if (a.importe > 0) {
      const ya = await una<{ id: number }>(
        c,
        `SELECT id FROM public.cobros
          WHERE stripe_checkout_session_id = $1 OR ($2::text IS NOT NULL AND stripe_invoice_id = $2 AND estado = 'pagado')
          LIMIT 1`,
        [a.sesionId, a.factura],
      )
      if (ya) {
        await c.query(
          `UPDATE public.cobros SET stripe_checkout_session_id = coalesce(stripe_checkout_session_id, $2) WHERE id = $1`,
          [ya.id, a.sesionId],
        )
      } else {
        await c.query(
          `INSERT INTO public.cobros (cliente_id, livemode, estado, stripe_invoice_id, stripe_checkout_session_id,
                                      concepto, importe, fecha)
           VALUES ($1, $2, 'pagado', $3, $4, $5, $6, $7)`,
          [cl.id, ev.livemode, a.factura, a.sesionId, plan ?? 'Pago único', a.importe, a.fecha],
        )
        await anotar(c, cl.id, 'cobro', `Cobro de ${euros(a.importe)} (${plan ?? 'pago único'}).`, ev.id, a.importe)
      }
    }
  }

  const fresco = (await una<FilaCliente>(c, `SELECT ${COLUMNAS_CLIENTE} FROM public.clientes WHERE id = $1`, [cl.id]))!
  await vincularSiSeguro(c, ev, fresco, { referencia: a.referencia, contacto: a.contacto })
  return { id: fresco.id, ignorado: null }
}

/** El pago asíncrono de una sesión falló: solo una nota, el estado no cambia. */
async function aplicarCheckoutFallido(
  c: Conexion,
  ev: EventoInterpretado,
  a: Extract<Accion, { tipo: 'checkout_fallido' }>,
): Promise<{ id: number | null; ignorado: string | null }> {
  const cl = await buscarCliente(c, { clienteStripe: a.clienteStripe, suscripcion: a.suscripcion, sesion: a.sesionId })
  if (!cl) return { id: null, ignorado: 'Pago asíncrono fallido de una sesión sin cliente en la app.' }
  await anotar(c, cl.id, 'datos', 'El pago de Checkout no se completó: Stripe no pudo cobrarlo (método asíncrono).', ev.id)
  return { id: cl.id, ignorado: null }
}

async function aplicarFacturaPagada(
  c: Conexion,
  ev: EventoInterpretado,
  a: Extract<Accion, { tipo: 'factura_pagada' }>,
) {
  // Cuota mensual (ya con descuentos) solo si se sabe el intervalo; si no,
  // null y la cuota del cliente no se toca.
  const cuota = a.cuota
  const plan = a.suscripcion ? nombrePlan(a.priceId, cuota, true) : null

  let cl = await buscarCliente(c, { clienteStripe: a.clienteStripe, suscripcion: a.suscripcion })
  if (!cl) {
    cl = await crearClienteStripe(c, ev, {
      clienteStripe: a.clienteStripe,
      suscripcion: a.suscripcion,
      sesion: null,
      enlace: null,
      contacto: a.contacto,
      estado: a.suscripcion ? 'activo' : 'pago_unico',
      plan: plan ?? a.concepto,
      priceId: a.priceId,
      cuota: a.suscripcion ? cuota : null,
      proximoCobro: a.periodoFin,
      alta: a.fecha,
    })
    await anotar(c, cl.id, 'alta', 'Alta desde Stripe (el cobro llegó antes que el pago de Checkout).', ev.id)
  } else {
    await completarContacto(c, cl.id, a.contacto)
  }

  if (a.importe > 0) {
    const { rows } = await c.query(
      `INSERT INTO public.cobros (cliente_id, livemode, estado, stripe_invoice_id, concepto, importe, fecha)
       VALUES ($1, $2, 'pagado', $3, $4, $5, $6)
       ON CONFLICT (stripe_invoice_id) WHERE estado = 'pagado' AND stripe_invoice_id IS NOT NULL DO NOTHING
       RETURNING id`,
      [cl.id, ev.livemode, a.factura, a.concepto, a.importe, a.fecha],
    )
    if (rows.length) await anotar(c, cl.id, 'cobro', `Cobro de ${euros(a.importe)} (${a.concepto}).`, ev.id, a.importe)
  }

  if (a.suscripcion) {
    // Plan, cuota y próximo cobro: siempre (el próximo cobro nunca retrocede).
    await c.query(
      `UPDATE public.clientes
          SET stripe_subscription_id = coalesce(stripe_subscription_id, $2),
              stripe_price_id = coalesce($3, stripe_price_id),
              plan_nombre = CASE WHEN $3::text IS NOT NULL OR plan_nombre IS NULL THEN coalesce($4, plan_nombre) ELSE plan_nombre END,
              cuota = CASE WHEN cuota IS NULL OR $3::text IS NOT NULL THEN coalesce($5, cuota) ELSE cuota END,
              proximo_cobro = CASE WHEN estado IN ('baja', 'cancela') THEN proximo_cobro
                                   ELSE greatest(proximo_cobro, $6::timestamptz) END,
              actualizado_at = now()
        WHERE id = $1`,
      [cl.id, a.suscripcion, a.priceId, plan, cuota, a.periodoFin],
    )
    // Estado: solo si el evento no es atrasado. Un impago que se paga
    // vuelve a «cancela» si tenía una baja programada aún por llegar.
    if (!(await esAtrasado(c, cl.id, ev.creado))) {
      const eraImpago = cl.estado === 'impago'
      await c.query(
        `UPDATE public.clientes
            SET estado = CASE WHEN estado = 'impago'
                              THEN (CASE WHEN cancela_at > $2::timestamptz THEN 'cancela' ELSE 'activo' END)
                              WHEN estado = 'pago_unico' THEN 'activo'
                              ELSE estado END,
                cancela_at = CASE WHEN estado = 'impago' AND cancela_at <= $2::timestamptz THEN NULL ELSE cancela_at END,
                proximo_cobro = CASE WHEN estado = 'impago' AND cancela_at > $2::timestamptz THEN NULL ELSE proximo_cobro END,
                impago_desde = NULL,
                proximo_reintento = NULL
          WHERE id = $1 AND estado <> 'baja'`,
        [cl.id, a.fecha],
      )
      if (eraImpago) await anotar(c, cl.id, 'reactivacion', 'Pago recuperado: ya no está en impago.', ev.id)
    }
  }
  return cl.id
}

async function aplicarFacturaFallida(
  c: Conexion,
  ev: EventoInterpretado,
  a: Extract<Accion, { tipo: 'factura_fallida' }>,
): Promise<{ id: number | null; ignorado: string | null }> {
  let cl = await buscarCliente(c, { clienteStripe: a.clienteStripe, suscripcion: a.suscripcion })
  // Factura suelta (sin suscripción) fallida y sin cliente: nadie ha pagado
  // nada; no se crea un cliente que nunca pagó.
  if (!cl && !a.suscripcion) return { id: null, ignorado: 'Cobro fallido de un pago suelto sin cliente en la app.' }
  if (!cl) {
    cl = await crearClienteStripe(c, ev, {
      clienteStripe: a.clienteStripe,
      suscripcion: a.suscripcion,
      sesion: null,
      enlace: null,
      contacto: a.contacto,
      estado: 'impago',
      plan: a.concepto,
      priceId: null,
      cuota: null,
      proximoCobro: null,
      alta: a.fecha,
    })
    await anotar(c, cl.id, 'alta', 'Alta desde Stripe (llegó un cobro fallido antes que el pago de Checkout).', ev.id)
  }

  if (a.importe > 0) {
    const { rows } = await c.query(
      `INSERT INTO public.cobros (cliente_id, livemode, estado, stripe_invoice_id, intento, concepto, importe, fecha)
       VALUES ($1, $2, 'fallido', $3, $4, $5, $6, $7)
       ON CONFLICT (stripe_invoice_id, intento) WHERE estado = 'fallido' AND stripe_invoice_id IS NOT NULL DO NOTHING
       RETURNING id`,
      [cl.id, ev.livemode, a.factura, a.intento, a.concepto, a.importe, a.fecha],
    )
    if (rows.length) {
      const reintento = a.proximoReintento ? ` Stripe lo reintentará el ${fechaCorta(a.proximoReintento)}.` : ''
      await anotar(c, cl.id, 'fallo', `Cobro fallido de ${euros(a.importe)} (intento ${a.intento}).${reintento}`, ev.id, a.importe)
    }
  }

  // Ya pagada después (llegó antes el `invoice.paid`) o evento atrasado: el estado no se toca.
  const pagada = await una<{ id: number }>(
    c,
    `SELECT id FROM public.cobros WHERE stripe_invoice_id = $1 AND estado = 'pagado'`,
    [a.factura],
  )
  // Solo una factura de la suscripción deja en impago: un pago suelto que
  // falla no cambia el estado de un cliente suscrito.
  if (a.suscripcion && !pagada && !(await esAtrasado(c, cl.id, ev.creado))) {
    await c.query(
      `UPDATE public.clientes
          SET estado = 'impago',
              impago_desde = coalesce(impago_desde, $2::timestamptz),
              proximo_reintento = $3,
              actualizado_at = now()
        WHERE id = $1 AND estado <> 'baja'`,
      [cl.id, a.fecha, a.proximoReintento],
    )
  }
  return { id: cl.id, ignorado: null }
}

async function aplicarSuscripcion(c: Conexion, ev: EventoInterpretado, a: Extract<Accion, { tipo: 'suscripcion' }>) {
  const conocido = precioConocido(a.priceId)
  const cuota = a.cuota ?? (conocido?.recurrente ? conocido.importe : null)
  const plan = nombrePlan(a.priceId, cuota, true)

  let cl = await buscarCliente(c, { clienteStripe: a.clienteStripe, suscripcion: a.suscripcion })
  // Suscripción aún sin primer pago (pago asíncrono pendiente o caducado): no
  // es un cliente todavía; lo crea el pago cuando llegue.
  if (!cl && (a.estadoStripe === 'incomplete' || a.estadoStripe === 'incomplete_expired')) {
    return { id: null, nota: null, ignorado: `Suscripción ${a.estadoStripe} sin cliente en la app: aún no hay pago.` }
  }
  if (!cl) {
    cl = await crearClienteStripe(c, ev, {
      clienteStripe: a.clienteStripe,
      suscripcion: a.suscripcion,
      sesion: null,
      enlace: null,
      contacto: { nombre: null, email: null, telefono: null, nif: null, direccion: null },
      estado: 'activo',
      plan,
      priceId: a.priceId,
      cuota,
      proximoCobro: a.periodoFin,
      alta: a.fecha,
    })
    await anotar(c, cl.id, 'alta', 'Alta desde Stripe (llegó la suscripción antes que el pago de Checkout).', ev.id)
  }
  // Una baja no se resucita con un evento de la MISMA suscripción.
  if (cl.estado === 'baja' && cl.stripe_subscription_id === a.suscripcion) {
    return { id: cl.id, nota: 'La suscripción ya estaba dada de baja.', ignorado: null }
  }
  if (await esAtrasado(c, cl.id, ev.creado)) {
    return { id: cl.id, nota: 'Evento atrasado: el estado no se toca.', ignorado: null }
  }

  let nuevo: string | null
  if (a.estadoStripe === 'past_due' || a.estadoStripe === 'unpaid') nuevo = 'impago'
  else if (a.estadoStripe === 'active' || a.estadoStripe === 'trialing')
    nuevo = a.cancelaAlFinal || a.cancelaAt ? 'cancela' : 'activo'
  else nuevo = null // incomplete, paused…: el estado no cambia
  // La baja programada se guarda sea cual sea el estado (un impago con la
  // cancelación ya pedida no la pierde: al pagar vuelve a «cancela»).
  const cancelaAt = a.cancelaAlFinal || a.cancelaAt ? (a.cancelaAt ?? a.periodoFin) : null

  await c.query(
    `UPDATE public.clientes
        SET stripe_subscription_id = $2,
            stripe_price_id = coalesce($3, stripe_price_id),
            plan_nombre = coalesce($4, plan_nombre),
            cuota = CASE WHEN $10 AND cuota IS NOT NULL THEN cuota ELSE coalesce($5, cuota) END,
            estado = coalesce($6, estado),
            baja_at = CASE WHEN $6 IS NOT NULL THEN NULL ELSE baja_at END,
            cancela_at = $7::timestamptz,
            proximo_cobro = CASE WHEN $6 = 'cancela' THEN NULL ELSE coalesce($8, proximo_cobro) END,
            impago_desde = CASE WHEN $6 = 'impago' THEN coalesce(impago_desde, $9::timestamptz)
                                WHEN $6 IS NOT NULL THEN NULL ELSE impago_desde END,
            proximo_reintento = CASE WHEN $6 IS NOT NULL AND $6 <> 'impago' THEN NULL ELSE proximo_reintento END,
            actualizado_at = now()
      WHERE id = $1`,
    [
      cl.id,
      a.suscripcion,
      a.priceId,
      a.priceId || cuota != null ? plan : null,
      cuota,
      nuevo,
      cancelaAt,
      a.periodoFin,
      a.fecha,
      a.conDescuento,
    ],
  )

  const antes = cl.estado
  if (nuevo === 'cancela' && antes === 'impago' && cl.cancela_at) {
    // La cancelación ya estaba anotada (la pidió estando en impago).
    await anotar(c, cl.id, 'reactivacion', 'La suscripción vuelve a estar al día (sigue cancelada).', ev.id)
  } else if (nuevo === 'cancela' && antes !== 'cancela') {
    await anotar(c, cl.id, 'cancelacion', `Ha cancelado: se da de baja el ${fechaCorta(cancelaAt ?? a.fecha)}.`, ev.id)
  } else if (nuevo === 'activo' && antes === 'cancela') {
    await anotar(c, cl.id, 'reactivacion', 'Ha retirado la cancelación.', ev.id)
  } else if (nuevo === 'activo' && antes === 'impago') {
    await anotar(c, cl.id, 'reactivacion', 'La suscripción vuelve a estar al día.', ev.id)
  } else if (nuevo === 'impago' && antes !== 'impago') {
    await anotar(c, cl.id, 'fallo', `Suscripción en impago en Stripe (${a.estadoStripe}).`, ev.id)
  } else if (nuevo === 'activo' && (antes === 'baja' || antes === 'pago_unico')) {
    await anotar(c, cl.id, 'alta', 'Suscripción activa.', ev.id)
  }
  if (cancelaAt && nuevo !== 'cancela' && !cl.cancela_at) {
    await anotar(c, cl.id, 'cancelacion', `Ha cancelado: se dará de baja el ${fechaCorta(cancelaAt)}.`, ev.id)
  }
  const cuotaAntes = cl.cuota == null ? null : Number(cl.cuota)
  if (cuota != null && cuotaAntes != null && cuota !== cuotaAntes && !a.conDescuento) {
    await anotar(c, cl.id, 'plan', `Cambio de cuota: ${euros(cuotaAntes)} → ${euros(cuota)}/mes.`, ev.id, cuota)
  }
  return { id: cl.id, nota: null, ignorado: null }
}

async function aplicarBaja(c: Conexion, ev: EventoInterpretado, a: Extract<Accion, { tipo: 'suscripcion_borrada' }>) {
  const cl = await buscarCliente(c, { suscripcion: a.suscripcion, clienteStripe: a.clienteStripe })
  if (!cl) return { id: null, ignorado: 'Baja de una suscripción sin cliente en la app.' }
  if (cl.stripe_subscription_id && cl.stripe_subscription_id !== a.suscripcion) {
    return { id: cl.id, ignorado: 'Baja de una suscripción antigua: el cliente tiene otra.' }
  }
  if (cl.estado !== 'baja') {
    await c.query(
      `UPDATE public.clientes
          SET estado = 'baja', baja_at = $2::timestamptz, cancela_at = NULL, proximo_cobro = NULL,
              proximo_reintento = NULL, stripe_subscription_id = coalesce(stripe_subscription_id, $3),
              actualizado_at = now()
        WHERE id = $1`,
      [cl.id, a.fecha, a.suscripcion],
    )
    await anotar(c, cl.id, 'baja', 'Baja: la suscripción ha terminado en Stripe.', ev.id)
  }
  if (cl.web_estado === 'publicada') {
    await c.query(
      `UPDATE public.clientes SET web_estado = 'despublicar', web_despublicar_desde = now(), actualizado_at = now()
        WHERE id = $1`,
      [cl.id],
    )
    await anotar(c, cl.id, 'web', 'Web pendiente de despublicar (baja).', ev.id)
  }
  return { id: cl.id, ignorado: null }
}

/**
 * Aplica un evento ya interpretado dentro de la transacción abierta en `c`.
 * Exportada para las pruebas de integración; la app usa `procesarEvento`.
 */
export async function aplicarEvento(c: Conexion, ev: EventoInterpretado, payload: unknown): Promise<ResultadoProceso> {
  const previo = await una<{ resultado: string | null }>(
    c,
    `INSERT INTO public.stripe_eventos (id, tipo, livemode, creado_stripe, payload)
     VALUES ($1, $2, $3, $4, $5::jsonb)
     ON CONFLICT (id) DO UPDATE SET repeticiones = public.stripe_eventos.repeticiones + 1
     RETURNING resultado`,
    [ev.id, ev.tipo, ev.livemode, ev.creado, JSON.stringify(payload)],
  )
  if (previo?.resultado === 'ok' || previo?.resultado === 'ignorado') {
    return { resultado: 'repetido', clienteId: null, nota: 'Evento ya procesado.' }
  }

  const a = ev.accion
  let clienteId: number | null = null
  let ignorado: string | null = null
  let nota: string | null = null
  switch (a.tipo) {
    case 'checkout':
    case 'checkout_fallido':
    case 'factura_fallida': {
      const r =
        a.tipo === 'checkout'
          ? await aplicarCheckout(c, ev, a)
          : a.tipo === 'checkout_fallido'
            ? await aplicarCheckoutFallido(c, ev, a)
            : await aplicarFacturaFallida(c, ev, a)
      clienteId = r.id
      ignorado = r.ignorado
      break
    }
    case 'factura_pagada':
      clienteId = await aplicarFacturaPagada(c, ev, a)
      break
    case 'suscripcion': {
      const r = await aplicarSuscripcion(c, ev, a)
      clienteId = r.id
      nota = r.nota
      ignorado = r.ignorado
      break
    }
    case 'suscripcion_borrada': {
      const r = await aplicarBaja(c, ev, a)
      clienteId = r.id
      ignorado = r.ignorado
      break
    }
    case 'ignorar':
      ignorado = a.motivo
      break
  }

  // En `error` se guarda también el motivo de un `ignorado` (o la nota de un `ok`).
  await c.query(
    `UPDATE public.stripe_eventos SET resultado = $2, procesado_at = now(), error = $3 WHERE id = $1`,
    [ev.id, ignorado ? 'ignorado' : 'ok', ignorado ?? nota],
  )
  return { resultado: ignorado ? 'ignorado' : 'ok', clienteId, nota: ignorado ?? nota }
}

/**
 * Procesa un evento de Stripe (ya con la firma comprobada) en una transacción.
 * Si falla, deja el evento en `error` y relanza: el webhook responde 500.
 */
export async function procesarEvento(payload: unknown): Promise<ResultadoProceso> {
  const ev = interpretar(payload)
  const { pool } = await import('@/lib/db')
  const c = await pool.connect()
  try {
    await c.query('BEGIN')
    const r = await aplicarEvento(c, ev, payload)
    await c.query('COMMIT')
    return r
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {})
    const msg = (e instanceof Error ? e.message : String(e)).slice(0, 2000)
    await c
      .query(
        `INSERT INTO public.stripe_eventos (id, tipo, livemode, creado_stripe, payload, resultado, error, procesado_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, 'error', $6, now())
         ON CONFLICT (id) DO UPDATE SET resultado = 'error', error = $6, procesado_at = now()`,
        [ev.id, ev.tipo, ev.livemode, ev.creado, JSON.stringify(payload), msg],
      )
      .catch((e2) => console.error('[stripe] no se pudo anotar el error del evento', ev.id, e2))
    throw e
  } finally {
    c.release()
  }
}
