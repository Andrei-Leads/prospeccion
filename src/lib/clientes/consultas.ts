/**
 * Consultas y escrituras de la app «Clientes» (13/12/2026, `docs/clientes.md`).
 * SOLO SERVIDOR: usa el pool de `@/lib/db`.
 *
 *   · Todo se filtra por el modo de Stripe de este despliegue
 *     (`livemodeVisible()`): producción ve live (y los manuales), la vista
 *     previa ve test. Las escrituras por id comprueban también el modo: un id
 *     del otro modo es «no existe».
 *   · Devuelve objetos planos: importes como `number` (€ IVA incluido),
 *     fechas e instantes como texto ISO, días sueltos como «AAAA-MM-DD».
 *   · Nunca escribe en `leads`. Con el CRM habla solo por la función
 *     `clientes_ticket_a_cliente` (ticket a «Cliente»), en un SAVEPOINT.
 *   · Errores esperables: `ErrorClientes` (con su `status` HTTP). Las rutas
 *     traducen cualquier error con `traducirErrorClientes`.
 *
 * Cifras (especificación): MRR = cuotas de activo + cancela + impago; en
 * riesgo = cancela + impago; activos = activo + cancela + impago.
 */

import { consulta, pool } from '@/lib/db'
import { diaMadrid, esMes, mesMadrid } from './dinero.ts'
import { livemodeVisible } from './modo.ts'
import { nombreEnlace } from './planes.ts'
import { claveTelefono, RE_LEAD_KEY, ticketACliente, type Conexion } from './stripe-eventos.ts'

// ───────────────────────── Tipos ─────────────────────────

export type EstadoCliente = 'activo' | 'cancela' | 'impago' | 'baja' | 'pago_unico'
export type Asignacion = 'auto' | 'manual' | 'pendiente' | 'sin_lead'
export type WebEstado = 'sin_publicar' | 'publicada' | 'despublicar' | 'despublicada'
export type OrigenEvento = 'stripe' | 'ysst' | 'sistema'

export const ESTADOS_VIGENTES: readonly EstadoCliente[] = ['activo', 'cancela', 'impago']

export type ClienteFila = {
  id: number
  nombre: string
  estado: EstadoCliente
  asignacion: Asignacion
  origen: 'stripe' | 'manual'
  leadKey: string | null
  leadTitulo: string | null
  planNombre: string | null
  cuota: number | null
  altaAt: string
  cancelaAt: string | null
  bajaAt: string | null
  proximoCobro: string | null
  impagoDesde: string | null
  proximoReintento: string | null
  email: string | null
  telefono: string | null
  webDominio: string | null
  webEstado: WebEstado
  totalCobrado: number
  mesesPagados: number
  facturasPendientes: number
  ultimoCobroAt: string | null
}

export type Cobro = {
  id: number
  clienteId: number
  clienteNombre: string
  estado: 'pagado' | 'fallido'
  origen: 'stripe' | 'manual'
  concepto: string
  importe: number
  fecha: string
  intento: number | null
  motivoFallo: string | null
  stripeInvoiceId: string | null
  stripeCheckoutSessionId: string | null
  facturaId: number | null
  facturaCodigo: string | null
}

export type Factura = {
  id: number
  codigo: string
  anio: number
  numero: number
  /** «AAAA-MM-DD». */
  fecha: string
  cobroId: number
  clienteId: number
  clienteNombre: string
  total: number
  base: number
  iva: number
  creadoAt: string
}

export type EventoCliente = {
  id: number
  clienteId: number
  tipo: string
  texto: string
  importe: number | null
  origen: OrigenEvento
  fecha: string
}

/** `sinAsignar`: el pago es de un cliente aún sin lead («Sin asignar»). */
export type Movimiento = EventoCliente & { clienteNombre: string; sinAsignar: boolean }

export type LeadDeCliente = {
  leadKey: string
  titulo: string | null
  ciudad: string | null
  nicho: string | null
  telefono: string | null
  ticketId: number | null
  ticketEtapa: string | null
  ticketPipeline: 'con_web' | 'sin_web' | null
}

export type ClienteDetalle = ClienteFila & {
  livemode: boolean
  contactoNombre: string | null
  nif: string | null
  direccion: string | null
  metodoPago: string | null
  webUrl: string | null
  webRepo: string | null
  webDespublicarDesde: string | null
  webDespublicadaAt: string | null
  dominioDelCliente: boolean
  notas: string | null
  stripe: {
    customerId: string | null
    subscriptionId: string | null
    priceId: string | null
    paymentLinkId: string | null
    /** «Plan estándar», «Web por recomendación» o null. */
    paymentLinkNombre: string | null
    checkoutSessionId: string | null
  }
  creadoAt: string
  actualizadoAt: string
  lead: LeadDeCliente | null
  cobros: Cobro[]
  facturas: Factura[]
  eventos: EventoCliente[]
}

export type Resumen = {
  mrr: number
  enRiesgo: number
  activos: number
  altasMes: number
  bajasMes: number
  cobradoMes: number
  pagoUnico: number
  proximoCobro: { clienteId: number; nombre: string; fecha: string; importe: number | null } | null
  /** 12 meses, del más antiguo al actual: MRR a fin de cada mes. */
  mrrMensual: { mes: string; mrr: number }[]
  movimientos: Movimiento[]
  stripe: {
    ultimoEventoAt: string | null
    errores7d: number
    ultimoError: { id: string; tipo: string; recibidoAt: string; error: string | null } | null
  }
}

/** Una fila de «Para hacer». */
export type TareaHoy =
  | { tipo: 'impago'; clienteId: number; nombre: string; importe: number | null; desde: string | null; proximoReintento: string | null; telefono: string | null; email: string | null; intentos: number }
  | { tipo: 'despublicar'; clienteId: number; nombre: string; webDominio: string | null; webUrl: string | null; desde: string }
  | { tipo: 'sin_asignar'; clienteId: number; nombre: string; email: string | null; telefono: string | null; importe: number | null; desde: string }
  | { tipo: 'factura'; cobroId: number; clienteId: number; nombre: string; concepto: string; importe: number; fecha: string; siguienteNumero: string }
  | { tipo: 'cancela_pronto'; clienteId: number; nombre: string; cuota: number | null; cancelaAt: string; telefono: string | null; leadKey: string | null }
  | { tipo: 'bienvenida'; clienteId: number; nombre: string; planNombre: string | null; telefono: string | null; email: string | null; altaAt: string }

export type ContadoresMenu = {
  impagos: number
  sinAsignar: number
  /** Webs por despublicar. */
  webs: number
  facturas: number
  /** Punto rojo del selector: impagos + sin asignar + webs por despublicar. */
  alerta: number
  /** Clientes activos (activo + cancela + impago): contador de «Clientes». */
  activos: number
}

export type FiltroClientes = {
  /** `vigentes` = activo + cancela + impago (por defecto, `todos`). */
  estado?: EstadoCliente | 'vigentes' | 'todos'
  asignacion?: Asignacion
  /** Busca en nombre, email, teléfono, dominio y nombre del lead. */
  buscar?: string
  orden?: 'alta' | 'nombre' | 'cuota' | 'proximo_cobro'
}

export type CobrosMes = {
  mes: string
  totalPagado: number
  totalFallido: number
  pagados: number
  fallidos: number
  filas: Cobro[]
}

export type MotivoSugerencia = 'Mismo teléfono' | 'Email parecido' | 'Nombre parecido'

export type SugerenciaLead = {
  leadKey: string
  titulo: string | null
  ciudad: string | null
  nicho: string | null
  telefono: string | null
  motivo: MotivoSugerencia
}

export type ClienteSinAsignar = ClienteFila & {
  contactoNombre: string | null
  importe: number | null
  sugerencias: SugerenciaLead[]
}

export type Impago = ClienteFila & {
  intentos: number
  ultimoFalloAt: string | null
  importePendiente: number | null
}

export type FacturaPendiente = Cobro & { siguienteNumero: string }

export type WebCliente = {
  clienteId: number
  nombre: string
  estado: EstadoCliente
  webDominio: string | null
  webUrl: string | null
  webRepo: string | null
  webEstado: WebEstado
  webDespublicarDesde: string | null
  webDespublicadaAt: string | null
  dominioDelCliente: boolean
}

export type EventoStripe = {
  id: string
  tipo: string
  recibidoAt: string
  procesadoAt: string | null
  resultado: 'ok' | 'error' | 'ignorado' | null
  error: string | null
  repeticiones: number
}

export type NuevoClienteManual = {
  nombre: string
  leadKey?: string | null
  /** Sin cuota → pago único. */
  cuota?: number | null
  planNombre?: string | null
  /** «AAAA-MM-DD»; por defecto, hoy. */
  alta?: string | null
  contactoNombre?: string | null
  email?: string | null
  telefono?: string | null
  nif?: string | null
  direccion?: string | null
  webDominio?: string | null
  webUrl?: string | null
  notas?: string | null
}

export type DatosWeb = {
  webDominio?: string | null
  webUrl?: string | null
  webRepo?: string | null
  webEstado?: WebEstado
  dominioDelCliente?: boolean
}

// ───────────────────────── Errores ─────────────────────────

export class ErrorClientes extends Error {
  status: number
  constructor(mensaje: string, status = 422) {
    super(mensaje)
    this.name = 'ErrorClientes'
    this.status = status
  }
}

const noExiste = (que = 'El cliente') => new ErrorClientes(`${que} no existe.`, 404)

/** Cualquier error → { status, error } para la respuesta. Lo desconocido, null (500). */
export function traducirErrorClientes(e: unknown): { status: number; error: string } | null {
  if (e instanceof ErrorClientes) return { status: e.status, error: e.message }
  const err = e as { code?: string; message?: string } | null
  const msg = err?.message ?? 'Error.'
  switch (err?.code) {
    case 'CL001':
      return { status: 404, error: msg }
    case 'CL002':
      return { status: 409, error: msg }
    case 'CL003':
    case 'CL004':
    case '23514':
      return { status: 422, error: err.code === '23514' ? 'Hay un dato que no cumple las reglas.' : msg }
    case '23505':
      return { status: 409, error: 'Ya existe.' }
    default:
      return null
  }
}

// ───────────────────────── Conversión ─────────────────────────

type Fila = Record<string, unknown>

const iso = (v: unknown): string | null => (v == null ? null : new Date(v as string | Date).toISOString())
const num = (v: unknown): number | null => (v == null ? null : Number(v))
const txt = (v: unknown): string | null => (v == null ? null : String(v))

function aClienteFila(f: Fila): ClienteFila {
  return {
    id: Number(f.id),
    nombre: String(f.nombre),
    estado: f.estado as EstadoCliente,
    asignacion: f.asignacion as Asignacion,
    origen: f.origen as 'stripe' | 'manual',
    leadKey: txt(f.lead_key),
    leadTitulo: txt(f.lead_titulo),
    planNombre: txt(f.plan_nombre),
    cuota: num(f.cuota),
    altaAt: iso(f.alta_at)!,
    cancelaAt: iso(f.cancela_at),
    bajaAt: iso(f.baja_at),
    proximoCobro: iso(f.proximo_cobro),
    impagoDesde: iso(f.impago_desde),
    proximoReintento: iso(f.proximo_reintento),
    email: txt(f.email),
    telefono: txt(f.telefono),
    webDominio: txt(f.web_dominio),
    webEstado: f.web_estado as WebEstado,
    totalCobrado: Number(f.total_cobrado ?? 0),
    mesesPagados: Number(f.meses_pagados ?? 0),
    facturasPendientes: Number(f.facturas_pendientes ?? 0),
    ultimoCobroAt: iso(f.ultimo_cobro_at),
  }
}

function aCobro(f: Fila): Cobro {
  return {
    id: Number(f.id),
    clienteId: Number(f.cliente_id),
    clienteNombre: String(f.cliente_nombre ?? ''),
    estado: f.estado as 'pagado' | 'fallido',
    origen: f.origen as 'stripe' | 'manual',
    concepto: String(f.concepto),
    importe: Number(f.importe),
    fecha: iso(f.fecha)!,
    intento: num(f.intento),
    motivoFallo: txt(f.motivo_fallo),
    stripeInvoiceId: txt(f.stripe_invoice_id),
    stripeCheckoutSessionId: txt(f.stripe_checkout_session_id),
    facturaId: num(f.factura_id),
    facturaCodigo: txt(f.factura_codigo),
  }
}

function aFactura(f: Fila): Factura {
  return {
    id: Number(f.id),
    codigo: String(f.codigo),
    anio: Number(f.anio),
    numero: Number(f.numero),
    fecha: String(f.fecha_txt),
    cobroId: Number(f.cobro_id),
    clienteId: Number(f.cliente_id),
    clienteNombre: String(f.cliente_nombre ?? ''),
    total: Number(f.total),
    base: Number(f.base),
    iva: Number(f.iva),
    creadoAt: iso(f.creado_at)!,
  }
}

function aEventoCliente(f: Fila): EventoCliente {
  return {
    id: Number(f.id),
    clienteId: Number(f.cliente_id),
    tipo: String(f.tipo),
    texto: String(f.texto),
    importe: num(f.importe),
    origen: f.origen as OrigenEvento,
    fecha: iso(f.fecha)!,
  }
}

function aEvento(f: Fila): Movimiento {
  return {
    id: Number(f.id),
    clienteId: Number(f.cliente_id),
    clienteNombre: String(f.cliente_nombre ?? ''),
    tipo: String(f.tipo),
    texto: String(f.texto),
    importe: num(f.importe),
    origen: f.origen as OrigenEvento,
    fecha: iso(f.fecha)!,
    sinAsignar: f.sin_asignar === true,
  }
}

// ───────────────────────── SQL común ─────────────────────────

/** Fila de `clientes_resumen` + título del lead. Alias: `r` (resumen), `l` (lead). */
const SELECT_CLIENTE = `
  SELECT r.*, l.title AS lead_titulo
    FROM public.clientes_resumen r
    LEFT JOIN public.leads l ON l.lead_key = r.lead_key`

const SELECT_COBRO = `
  SELECT b.*, c.nombre AS cliente_nombre, f.codigo AS factura_codigo
    FROM public.cobros b
    JOIN public.clientes c ON c.id = b.cliente_id
    LEFT JOIN public.facturas f ON f.id = b.factura_id`

const SELECT_FACTURA = `
  SELECT f.*, f.fecha::text AS fecha_txt, c.nombre AS cliente_nombre
    FROM public.facturas f
    JOIN public.clientes c ON c.id = f.cliente_id`

/** Inicio del mes de Madrid de `$n` («AAAA-MM») como instante. */
const inicioMes = (n: number) => `(($${n} || '-01')::timestamp AT TIME ZONE 'Europe/Madrid')`
const finMes = (n: number) => `((($${n} || '-01')::timestamp + interval '1 month') AT TIME ZONE 'Europe/Madrid')`

async function enTransaccion<T>(fn: (c: Conexion) => Promise<T>): Promise<T> {
  const c = await pool.connect()
  try {
    await c.query('BEGIN')
    const r = await fn(c as unknown as Conexion)
    await c.query('COMMIT')
    return r
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    c.release()
  }
}

async function anotar(c: Conexion, clienteId: number, tipo: string, texto: string, importe: number | null = null) {
  await c.query(
    `INSERT INTO public.cliente_eventos (cliente_id, tipo, texto, importe, origen) VALUES ($1, $2, $3, $4, 'ysst')`,
    [clienteId, tipo, texto, importe],
  )
}

/** Cliente de este modo, bloqueado. Si no, 404. */
async function bloquear(c: Conexion, id: number): Promise<Fila> {
  const { rows } = await c.query('SELECT * FROM public.clientes WHERE id = $1 AND livemode = $2 FOR UPDATE', [
    id,
    livemodeVisible(),
  ])
  if (!rows[0]) throw noExiste()
  return rows[0]
}

function limpio(v: string | null | undefined, max = 500): string | null {
  const t = (v ?? '').trim()
  return t ? t.slice(0, max) : null
}

function exigirImporte(v: unknown, que = 'El importe'): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v > 99_999_999) {
    throw new ErrorClientes(`${que} tiene que ser un número mayor que 0.`)
  }
  return Math.round(v * 100) / 100
}

function exigirDia(v: string | null | undefined, porDefecto = diaMadrid()): string {
  if (v == null || v === '') return porDefecto
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T12:00:00Z`))) {
    throw new ErrorClientes('Fecha inválida (AAAA-MM-DD).')
  }
  return v
}

// ───────────────────────── Lecturas ─────────────────────────

export async function resumen(): Promise<Resumen> {
  const lm = livemodeVisible()
  const mes = mesMadrid()
  const [cifras, proximo, serie, movs, salud, ultimoError] = await Promise.all([
    consulta<Fila>(
      `SELECT
         coalesce(sum(cuota) FILTER (WHERE estado IN ('activo', 'cancela', 'impago')), 0) AS mrr,
         coalesce(sum(cuota) FILTER (WHERE estado IN ('cancela', 'impago')), 0) AS en_riesgo,
         count(*) FILTER (WHERE estado IN ('activo', 'cancela', 'impago')) AS activos,
         count(*) FILTER (WHERE estado = 'pago_unico') AS pago_unico,
         count(*) FILTER (WHERE alta_at >= ${inicioMes(2)} AND alta_at < ${finMes(2)}) AS altas_mes,
         count(*) FILTER (WHERE baja_at >= ${inicioMes(2)} AND baja_at < ${finMes(2)}) AS bajas_mes,
         (SELECT coalesce(sum(b.importe), 0) FROM public.cobros b
           WHERE b.livemode = $1 AND b.estado = 'pagado'
             AND b.fecha >= ${inicioMes(2)} AND b.fecha < ${finMes(2)}) AS cobrado_mes
         FROM public.clientes WHERE livemode = $1 AND asignacion <> 'pendiente' AND sustituido_por IS NULL`,
      [lm, mes],
    ),
    consulta<Fila>(
      `SELECT id, nombre, proximo_cobro, cuota FROM public.clientes
        WHERE livemode = $1 AND estado IN ('activo', 'impago') AND proximo_cobro >= now()
        ORDER BY proximo_cobro, id LIMIT 1`,
      [lm],
    ),
    consulta<Fila>(
      `WITH meses AS (
         SELECT generate_series(
                  date_trunc('month', now() AT TIME ZONE 'Europe/Madrid') - interval '11 months',
                  date_trunc('month', now() AT TIME ZONE 'Europe/Madrid'),
                  interval '1 month') AS m)
       SELECT to_char(m, 'YYYY-MM') AS mes,
              coalesce((SELECT sum(c.cuota) FROM public.clientes c
                         WHERE c.livemode = $1 AND c.cuota IS NOT NULL AND c.estado <> 'pago_unico'
                           AND c.alta_at < ((m + interval '1 month') AT TIME ZONE 'Europe/Madrid')
                           AND (c.baja_at IS NULL OR c.baja_at >= ((m + interval '1 month') AT TIME ZONE 'Europe/Madrid'))),
                       0) AS mrr
         FROM meses ORDER BY m`,
      [lm],
    ),
    consulta<Fila>(
      `SELECT e.*, c.nombre AS cliente_nombre, c.asignacion = 'pendiente' AS sin_asignar
         FROM public.cliente_eventos e JOIN public.clientes c ON c.id = e.cliente_id
        WHERE c.livemode = $1 AND e.tipo IN ('alta', 'baja', 'cancelacion', 'reactivacion', 'cobro', 'fallo', 'plan')
        ORDER BY e.fecha DESC, e.id DESC LIMIT 8`,
      [lm],
    ),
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
  const k = cifras[0]
  const p = proximo[0]
  const s = salud[0]
  const ue = ultimoError[0]
  return {
    mrr: Number(k.mrr),
    enRiesgo: Number(k.en_riesgo),
    activos: Number(k.activos),
    altasMes: Number(k.altas_mes),
    bajasMes: Number(k.bajas_mes),
    cobradoMes: Number(k.cobrado_mes),
    pagoUnico: Number(k.pago_unico),
    proximoCobro: p
      ? { clienteId: Number(p.id), nombre: String(p.nombre), fecha: iso(p.proximo_cobro)!, importe: num(p.cuota) }
      : null,
    mrrMensual: serie.map((f) => ({ mes: String(f.mes), mrr: Number(f.mrr) })),
    movimientos: movs.map(aEvento),
    stripe: {
      ultimoEventoAt: iso(s?.ultimo),
      errores7d: Number(s?.errores ?? 0),
      ultimoError: ue
        ? { id: String(ue.id), tipo: String(ue.tipo), recibidoAt: iso(ue.recibido_at)!, error: txt(ue.error) }
        : null,
    },
  }
}

/** Días antes de la baja en los que «Cancela pronto» sale en «Para hacer». */
export const DIAS_CANCELA_PRONTO = 31

export async function paraHacer(): Promise<TareaHoy[]> {
  const lm = livemodeVisible()
  const [impagos, webs, sinAsig, facturas, cancelan, altas] = await Promise.all([
    consulta<Fila>(
      `SELECT c.id, c.nombre, c.cuota, c.impago_desde, c.proximo_reintento, c.telefono, c.email,
              (SELECT count(*) FROM public.cobros b WHERE b.cliente_id = c.id AND b.estado = 'fallido'
                AND b.fecha >= coalesce(c.impago_desde, '-infinity')) AS intentos
         FROM public.clientes c
        WHERE c.livemode = $1 AND c.estado = 'impago' ORDER BY c.impago_desde NULLS LAST, c.id`,
      [lm],
    ),
    consulta<Fila>(
      `SELECT id, nombre, web_dominio, web_url, web_despublicar_desde FROM public.clientes
        WHERE livemode = $1 AND web_estado = 'despublicar' ORDER BY web_despublicar_desde, id`,
      [lm],
    ),
    consulta<Fila>(
      `SELECT c.id, c.nombre, c.email, c.telefono, c.alta_at,
              (SELECT b.importe FROM public.cobros b WHERE b.cliente_id = c.id AND b.estado = 'pagado'
                ORDER BY b.fecha DESC LIMIT 1) AS importe
         FROM public.clientes c
        WHERE c.livemode = $1 AND c.asignacion = 'pendiente' ORDER BY c.alta_at, c.id`,
      [lm],
    ),
    facturasPendientes(),
    consulta<Fila>(
      `SELECT id, nombre, cuota, cancela_at, telefono, lead_key FROM public.clientes
        WHERE livemode = $1 AND estado = 'cancela' AND cancela_at < now() + make_interval(days => $2)
        ORDER BY cancela_at, id`,
      [lm, DIAS_CANCELA_PRONTO],
    ),
    consulta<Fila>(
      `SELECT id, nombre, plan_nombre, telefono, email, alta_at FROM public.clientes
        WHERE livemode = $1 AND estado <> 'baja' AND asignacion <> 'pendiente'
          AND (alta_at AT TIME ZONE 'Europe/Madrid')::date = (now() AT TIME ZONE 'Europe/Madrid')::date
        ORDER BY alta_at, id`,
      [lm],
    ),
  ])
  return [
    ...impagos.map((f): TareaHoy => ({
      tipo: 'impago',
      clienteId: Number(f.id),
      nombre: String(f.nombre),
      importe: num(f.cuota),
      desde: iso(f.impago_desde),
      proximoReintento: iso(f.proximo_reintento),
      telefono: txt(f.telefono),
      email: txt(f.email),
      intentos: Number(f.intentos),
    })),
    ...webs.map((f): TareaHoy => ({
      tipo: 'despublicar',
      clienteId: Number(f.id),
      nombre: String(f.nombre),
      webDominio: txt(f.web_dominio),
      webUrl: txt(f.web_url),
      desde: iso(f.web_despublicar_desde)!,
    })),
    ...sinAsig.map((f): TareaHoy => ({
      tipo: 'sin_asignar',
      clienteId: Number(f.id),
      nombre: String(f.nombre),
      email: txt(f.email),
      telefono: txt(f.telefono),
      importe: num(f.importe),
      desde: iso(f.alta_at)!,
    })),
    ...facturas.map((f): TareaHoy => ({
      tipo: 'factura',
      cobroId: f.id,
      clienteId: f.clienteId,
      nombre: f.clienteNombre,
      concepto: f.concepto,
      importe: f.importe,
      fecha: f.fecha,
      siguienteNumero: f.siguienteNumero,
    })),
    ...cancelan.map((f): TareaHoy => ({
      tipo: 'cancela_pronto',
      clienteId: Number(f.id),
      nombre: String(f.nombre),
      cuota: num(f.cuota),
      cancelaAt: iso(f.cancela_at)!,
      telefono: txt(f.telefono),
      leadKey: txt(f.lead_key),
    })),
    ...altas.map((f): TareaHoy => ({
      tipo: 'bienvenida',
      clienteId: Number(f.id),
      nombre: String(f.nombre),
      planNombre: txt(f.plan_nombre),
      telefono: txt(f.telefono),
      email: txt(f.email),
      altaAt: iso(f.alta_at)!,
    })),
  ]
}

export async function contadoresMenu(): Promise<ContadoresMenu> {
  const [f] = await consulta<Fila>(
    `SELECT count(*) FILTER (WHERE estado = 'impago') AS impagos,
            count(*) FILTER (WHERE asignacion = 'pendiente') AS sin_asignar,
            count(*) FILTER (WHERE web_estado = 'despublicar') AS webs,
            count(*) FILTER (WHERE estado IN ('activo', 'cancela', 'impago') AND asignacion <> 'pendiente') AS activos,
            (SELECT count(*) FROM public.cobros b JOIN public.clientes cb ON cb.id = b.cliente_id
              WHERE b.livemode = $1 AND b.estado = 'pagado' AND b.factura_id IS NULL
                AND cb.asignacion <> 'pendiente') AS facturas
       FROM public.clientes WHERE livemode = $1`,
    [livemodeVisible()],
  )
  const impagos = Number(f.impagos)
  const sinAsignar = Number(f.sin_asignar)
  const webs = Number(f.webs)
  return { impagos, sinAsignar, webs, facturas: Number(f.facturas), alerta: impagos + sinAsignar + webs, activos: Number(f.activos) }
}

export async function listaClientes(filtro: FiltroClientes = {}): Promise<ClienteFila[]> {
  const valores: unknown[] = [livemodeVisible()]
  const donde = ['r.livemode = $1', 'r.sustituido_por IS NULL']
  const estado = filtro.estado ?? 'todos'
  if (estado === 'vigentes') donde.push(`r.estado IN ('activo', 'cancela', 'impago')`)
  else if (estado !== 'todos') {
    valores.push(estado)
    donde.push(`r.estado = $${valores.length}`)
  }
  if (filtro.asignacion) {
    valores.push(filtro.asignacion)
    donde.push(`r.asignacion = $${valores.length}`)
  }
  const buscar = filtro.buscar?.trim().toLowerCase()
  if (buscar) {
    valores.push(`%${buscar.replace(/[\\%_]/g, (m) => `\\${m}`)}%`)
    const n = valores.length
    const digitos = buscar.replace(/\D/g, '')
    let tel = ''
    if (digitos.length >= 4) {
      valores.push(`%${digitos}%`)
      tel = ` OR regexp_replace(coalesce(r.telefono, ''), '\\D', '', 'g') LIKE $${valores.length}`
    }
    donde.push(
      `(lower(r.nombre) LIKE $${n} OR lower(coalesce(r.email, '')) LIKE $${n}
        OR lower(coalesce(r.web_dominio, '')) LIKE $${n} OR lower(coalesce(l.title, '')) LIKE $${n}${tel})`,
    )
  }
  const orden = {
    alta: 'r.alta_at DESC, r.id DESC',
    nombre: 'lower(r.nombre), r.id',
    cuota: 'r.cuota DESC NULLS LAST, r.id',
    proximo_cobro: 'r.proximo_cobro NULLS LAST, r.id',
  }[filtro.orden ?? 'alta']
  const filas = await consulta<Fila>(`${SELECT_CLIENTE} WHERE ${donde.join(' AND ')} ORDER BY ${orden}`, valores)
  return filas.map(aClienteFila)
}

export async function cliente(id: number): Promise<ClienteDetalle | null> {
  const lm = livemodeVisible()
  const [filas, cobrosF, facturasF, eventosF] = await Promise.all([
    consulta<Fila>(
      `SELECT r.*, l.title AS lead_titulo, coalesce(l.ciudad_real, l.ciudad) AS lead_ciudad, l.nicho AS lead_nicho,
              l.phone AS lead_telefono, t.id AS ticket_id, t.etapa AS ticket_etapa, t.pipeline AS ticket_pipeline
         FROM public.clientes_resumen r
         LEFT JOIN public.leads l ON l.lead_key = r.lead_key
         LEFT JOIN LATERAL (
              SELECT k.id, k.etapa, k.pipeline FROM public.tickets k
               WHERE k.lead_key = r.lead_key
               ORDER BY k.abierto DESC, (k.etapa = 'cliente') DESC, k.creado_at DESC LIMIT 1) t ON true
        WHERE r.id = $1 AND r.livemode = $2`,
      [id, lm],
    ),
    consulta<Fila>(`${SELECT_COBRO} WHERE b.cliente_id = $1 ORDER BY b.fecha DESC, b.id DESC`, [id]),
    consulta<Fila>(`${SELECT_FACTURA} WHERE f.cliente_id = $1 ORDER BY f.anio DESC, f.numero DESC`, [id]),
    consulta<Fila>(
      `SELECT e.* FROM public.cliente_eventos e WHERE e.cliente_id = $1 ORDER BY e.fecha DESC, e.id DESC`,
      [id],
    ),
  ])
  const f = filas[0]
  if (!f) return null
  return {
    ...aClienteFila(f),
    livemode: Boolean(f.livemode),
    contactoNombre: txt(f.contacto_nombre),
    nif: txt(f.nif),
    direccion: txt(f.direccion),
    metodoPago: txt(f.metodo_pago),
    webUrl: txt(f.web_url),
    webRepo: txt(f.web_repo),
    webDespublicarDesde: iso(f.web_despublicar_desde),
    webDespublicadaAt: iso(f.web_despublicada_at),
    dominioDelCliente: Boolean(f.dominio_del_cliente),
    notas: txt(f.notas),
    stripe: {
      customerId: txt(f.stripe_customer_id),
      subscriptionId: txt(f.stripe_subscription_id),
      priceId: txt(f.stripe_price_id),
      paymentLinkId: txt(f.stripe_payment_link_id),
      paymentLinkNombre: nombreEnlace(txt(f.stripe_payment_link_id)),
      checkoutSessionId: txt(f.stripe_checkout_session_id),
    },
    creadoAt: iso(f.creado_at)!,
    actualizadoAt: iso(f.actualizado_at)!,
    lead: f.lead_key
      ? {
          leadKey: String(f.lead_key),
          titulo: txt(f.lead_titulo),
          ciudad: txt(f.lead_ciudad),
          nicho: txt(f.lead_nicho),
          telefono: txt(f.lead_telefono),
          ticketId: num(f.ticket_id),
          ticketEtapa: txt(f.ticket_etapa),
          ticketPipeline: (txt(f.ticket_pipeline) as LeadDeCliente['ticketPipeline']) ?? null,
        }
      : null,
    cobros: cobrosF.map(aCobro),
    facturas: facturasF.map(aFactura),
    eventos: eventosF.map(aEventoCliente),
  }
}

/** Cobros de un mes («AAAA-MM», hora de Madrid; por defecto, el actual). */
export async function cobros(mes: string = mesMadrid()): Promise<CobrosMes> {
  if (!esMes(mes)) throw new ErrorClientes('Mes inválido (AAAA-MM).', 400)
  const filas = (
    await consulta<Fila>(
      `${SELECT_COBRO} WHERE b.livemode = $1 AND b.fecha >= ${inicioMes(2)} AND b.fecha < ${finMes(2)}
        ORDER BY b.fecha DESC, b.id DESC`,
      [livemodeVisible(), mes],
    )
  ).map(aCobro)
  const pag = filas.filter((f) => f.estado === 'pagado')
  const fal = filas.filter((f) => f.estado === 'fallido')
  const suma = (l: Cobro[]) => Math.round(l.reduce((s, f) => s + f.importe * 100, 0)) / 100
  return { mes, totalPagado: suma(pag), totalFallido: suma(fal), pagados: pag.length, fallidos: fal.length, filas }
}

const DOMINIOS_GENERICOS = new Set([
  'gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.es', 'outlook.com', 'outlook.es', 'live.com', 'live.es',
  'msn.com', 'yahoo.com', 'yahoo.es', 'icloud.com', 'me.com', 'protonmail.com', 'proton.me', 'telefonica.net',
  'movistar.es', 'orange.es', 'vodafone.es', 'ono.com', 'terra.es', 'gmx.es', 'gmx.com',
])

const PALABRAS_VACIAS = new Set([
  'para', 'como', 'with', 'the', 'and', 'servicios', 'servicio', 'empresa', 'grupo', 'hermanos', 'hijos',
  'valencia', 'sociedad', 'limitada', 'cliente', 'stripe',
])

/** Palabras del nombre útiles para buscar (sin tildes, ≥ 4 letras, sin «SL», «para»…). */
export function palabrasNombre(nombre: string): string[] {
  const limpio = nombre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9ñ ]/g, ' ')
  return [...new Set(limpio.split(/\s+/).filter((p) => p.length >= 4 && !PALABRAS_VACIAS.has(p)))].slice(0, 6)
}

/** `translate` de SQL para comparar sin tildes (sin la extensión unaccent). */
const SIN_TILDES = `translate(lower(coalesce(l.title, '')), 'áéíóúàèìòùäëïöüâêîôûç', 'aeiouaeiouaeiouaeiouc')`

async function sugerenciasPara(f: Fila): Promise<SugerenciaLead[]> {
  const fuera = new Set<string>()
  const salida: SugerenciaLead[] = []
  const meter = (filas: Fila[], motivo: MotivoSugerencia) => {
    for (const r of filas) {
      const k = String(r.lead_key)
      if (fuera.has(k) || salida.length >= 3) continue
      fuera.add(k)
      salida.push({
        leadKey: k,
        titulo: txt(r.title),
        ciudad: txt(r.ciudad),
        nicho: txt(r.nicho),
        telefono: txt(r.phone),
        motivo,
      })
    }
  }
  const COLS = 'l.lead_key, l.title, coalesce(l.ciudad_real, l.ciudad) AS ciudad, l.nicho, l.phone'

  const tel = claveTelefono(txt(f.telefono))
  if (tel) {
    meter(await consulta<Fila>(`SELECT ${COLS} FROM public.leads l WHERE l.phone_normalizado = $1 ORDER BY l.lead_key LIMIT 3`, [tel]), 'Mismo teléfono')
  }
  const email = txt(f.email)?.trim().toLowerCase()
  if (email && email.includes('@') && salida.length < 3) {
    const [local, dominio] = email.split('@')
    if (dominio && !DOMINIOS_GENERICOS.has(dominio)) {
      meter(
        await consulta<Fila>(
          `SELECT ${COLS} FROM public.leads l
            WHERE lower(coalesce(l.website, '')) LIKE '%' || $1 || '%'
               OR EXISTS (SELECT 1 FROM public.tickets k WHERE k.lead_key = l.lead_key
                           AND lower(k.email_contacto) LIKE '%@' || $1)
            ORDER BY l.lead_key LIMIT 3`,
          [dominio],
        ),
        'Email parecido',
      )
    } else if (local && local.length >= 4) {
      meter(
        await consulta<Fila>(
          `SELECT ${COLS} FROM public.leads l
            WHERE lower(coalesce(l.emails, '')) LIKE '%' || $1 || '%'
               OR EXISTS (SELECT 1 FROM public.tickets k WHERE k.lead_key = l.lead_key
                           AND lower(k.email_contacto) LIKE $1 || '@%')
            ORDER BY l.lead_key LIMIT 3`,
          [local],
        ),
        'Email parecido',
      )
    }
  }
  const palabras = palabrasNombre(`${txt(f.nombre) ?? ''} ${txt(f.contacto_nombre) ?? ''}`)
  if (palabras.length && salida.length < 3) {
    meter(
      await consulta<Fila>(
        `SELECT ${COLS}, (SELECT count(*) FROM unnest($1::text[]) p WHERE ${SIN_TILDES} LIKE '%' || p || '%') AS n
           FROM public.leads l
          WHERE EXISTS (SELECT 1 FROM unnest($1::text[]) p WHERE ${SIN_TILDES} LIKE '%' || p || '%')
          ORDER BY n DESC, l.review_count DESC NULLS LAST, l.lead_key LIMIT 3`,
        [palabras],
      ),
      'Nombre parecido',
    )
  }
  return salida
}

export async function sinAsignar(): Promise<ClienteSinAsignar[]> {
  const filas = await consulta<Fila>(
    `${SELECT_CLIENTE.replace('SELECT r.*,', `SELECT r.*, (SELECT b.importe FROM public.cobros b WHERE b.cliente_id = r.id
       AND b.estado = 'pagado' ORDER BY b.fecha DESC LIMIT 1) AS importe,`)}
      WHERE r.livemode = $1 AND r.asignacion = 'pendiente' ORDER BY r.alta_at, r.id`,
    [livemodeVisible()],
  )
  return Promise.all(
    filas.map(async (f) => ({
      ...aClienteFila(f),
      contactoNombre: txt(f.contacto_nombre),
      importe: num(f.importe),
      sugerencias: await sugerenciasPara(f),
    })),
  )
}

export async function impagos(): Promise<Impago[]> {
  const filas = await consulta<Fila>(
    `SELECT r.*, l.title AS lead_titulo,
            (SELECT count(*) FROM public.cobros b WHERE b.cliente_id = r.id AND b.estado = 'fallido'
              AND b.fecha >= coalesce(r.impago_desde, '-infinity')) AS intentos,
            (SELECT max(b.fecha) FROM public.cobros b WHERE b.cliente_id = r.id AND b.estado = 'fallido') AS ultimo_fallo,
            (SELECT b.importe FROM public.cobros b WHERE b.cliente_id = r.id AND b.estado = 'fallido'
              ORDER BY b.fecha DESC LIMIT 1) AS importe_fallido
       FROM public.clientes_resumen r
       LEFT JOIN public.leads l ON l.lead_key = r.lead_key
      WHERE r.livemode = $1 AND r.estado = 'impago'
      ORDER BY r.impago_desde NULLS LAST, r.id`,
    [livemodeVisible()],
  )
  return filas.map((f) => ({
    ...aClienteFila(f),
    intentos: Number(f.intentos),
    ultimoFalloAt: iso(f.ultimo_fallo),
    importePendiente: num(f.importe_fallido) ?? num(f.cuota),
  }))
}

/**
 * Cobros pagados sin factura, del más antiguo al más nuevo. Los de clientes
 * «Sin asignar» no salen hasta vincularlos (como en «Cobros», que les pone «Vincular»). `siguienteNumero`
 * es el siguiente de la serie del año del cobro: hay que emitirlas en orden.
 */
export async function facturasPendientes(): Promise<FacturaPendiente[]> {
  const lm = livemodeVisible()
  const filas = await consulta<Fila>(
    `${SELECT_COBRO.replace('SELECT b.*,', `SELECT b.*, extract(year from b.fecha AT TIME ZONE 'Europe/Madrid')::int AS anio,`)}
      WHERE b.livemode = $1 AND b.estado = 'pagado' AND b.factura_id IS NULL AND c.asignacion <> 'pendiente'
      ORDER BY b.fecha, b.id`,
    [lm],
  )
  const anios = [...new Set(filas.map((f) => Number(f.anio)))]
  const siguiente = new Map<number, number>()
  for (const a of anios) siguiente.set(a, await siguienteNumeroFactura(a))
  return filas.map((f) => ({ ...aCobro(f), siguienteNumero: `${f.anio}-${siguiente.get(Number(f.anio))}` }))
}

/** Siguiente número libre (solo el correlativo) de la serie de ese año en este modo. */
export async function siguienteNumeroFactura(anio: number = Number(diaMadrid().slice(0, 4))): Promise<number> {
  const [f] = await consulta<Fila>('SELECT public.siguiente_numero_factura($1, $2) AS n', [anio, livemodeVisible()])
  return Number(f.n)
}

export async function facturasEmitidas(anio?: number): Promise<Factura[]> {
  const valores: unknown[] = [livemodeVisible()]
  let donde = 'f.livemode = $1'
  if (anio != null) {
    valores.push(anio)
    donde += ' AND f.anio = $2'
  }
  const filas = await consulta<Fila>(`${SELECT_FACTURA} WHERE ${donde} ORDER BY f.anio DESC, f.numero DESC`, valores)
  return filas.map(aFactura)
}

/** Webs de los clientes: primero las que hay que despublicar. */
export async function webs(): Promise<WebCliente[]> {
  const filas = await consulta<Fila>(
    `SELECT * FROM public.clientes
      WHERE livemode = $1 AND (web_estado <> 'sin_publicar' OR web_dominio IS NOT NULL OR estado <> 'baja')
      ORDER BY CASE web_estado WHEN 'despublicar' THEN 0 WHEN 'publicada' THEN 1 WHEN 'sin_publicar' THEN 2 ELSE 3 END,
               lower(nombre), id`,
    [livemodeVisible()],
  )
  return filas.map((f) => ({
    clienteId: Number(f.id),
    nombre: String(f.nombre),
    estado: f.estado as EstadoCliente,
    webDominio: txt(f.web_dominio),
    webUrl: txt(f.web_url),
    webRepo: txt(f.web_repo),
    webEstado: f.web_estado as WebEstado,
    webDespublicarDesde: iso(f.web_despublicar_desde),
    webDespublicadaAt: iso(f.web_despublicada_at),
    dominioDelCliente: Boolean(f.dominio_del_cliente),
  }))
}

export async function ultimosEventosStripe(n = 10): Promise<EventoStripe[]> {
  const filas = await consulta<Fila>(
    `SELECT id, tipo, recibido_at, procesado_at, resultado, error, repeticiones FROM public.stripe_eventos
      WHERE livemode = $1 ORDER BY recibido_at DESC LIMIT $2`,
    [livemodeVisible(), Math.max(1, Math.min(100, Math.floor(n)))],
  )
  return filas.map((f) => ({
    id: String(f.id),
    tipo: String(f.tipo),
    recibidoAt: iso(f.recibido_at)!,
    procesadoAt: iso(f.procesado_at),
    resultado: (txt(f.resultado) as EventoStripe['resultado']) ?? null,
    error: txt(f.error),
    repeticiones: Number(f.repeticiones),
  }))
}

// ───────────────────────── Escrituras ─────────────────────────

/**
 * «Sin asignar» → vincular a un lead (o cambiar el lead). Pasa su ticket a
 * «Cliente» (en un SAVEPOINT: si falla, queda anotado y el vínculo se guarda).
 * Devuelve si el ticket se movió.
 */
export async function vincularLead(clienteId: number, leadKey: string): Promise<{ ticket: boolean }> {
  if (!RE_LEAD_KEY.test(leadKey)) throw new ErrorClientes('lead_key inválido.', 400)
  return enTransaccion(async (c) => {
    const cl = await bloquear(c, clienteId)
    const { rows } = await c.query('SELECT title FROM public.leads WHERE lead_key = $1', [leadKey])
    if (!rows[0]) throw noExiste('El lead')
    if (cl.lead_key === leadKey) return { ticket: false }
    await c.query(
      `UPDATE public.clientes SET lead_key = $2, asignacion = 'manual', actualizado_at = now() WHERE id = $1`,
      [clienteId, leadKey],
    )
    await anotar(c, clienteId, 'vinculacion', `Vinculado a mano al lead «${txt(rows[0].title) ?? leadKey}».`)
    const ticket = await ticketACliente(
      c,
      clienteId,
      leadKey,
      `Cliente · ${txt(cl.plan_nombre) ?? 'vinculado desde Clientes'}`,
      num(cl.cuota),
      null,
      'ysst',
    )
    return { ticket }
  })
}

/** «No viene de ningún lead»: sale de «Sin asignar». */
export async function crearSinLead(clienteId: number): Promise<void> {
  await enTransaccion(async (c) => {
    const cl = await bloquear(c, clienteId)
    if (cl.asignacion === 'sin_lead') return
    await c.query(
      `UPDATE public.clientes SET lead_key = NULL, asignacion = 'sin_lead', actualizado_at = now() WHERE id = $1`,
      [clienteId],
    )
    await anotar(c, clienteId, 'vinculacion', 'Marcado como cliente sin lead.')
  })
}

/**
 * Quita el vínculo con el lead y lo devuelve a «Sin asignar». El ticket NO se
 * reabre (un ticket cerrado nunca se reabre): queda anotado.
 */
export async function deshacerVinculo(clienteId: number): Promise<void> {
  await enTransaccion(async (c) => {
    const cl = await bloquear(c, clienteId)
    if (cl.asignacion === 'pendiente') return
    await c.query(
      `UPDATE public.clientes SET lead_key = NULL, asignacion = 'pendiente', actualizado_at = now() WHERE id = $1`,
      [clienteId],
    )
    await anotar(
      c,
      clienteId,
      'desvinculacion',
      cl.lead_key
        ? `Desvinculado del lead ${String(cl.lead_key)}. Su ticket sigue en «Cliente» (no se reabre).`
        : 'Vuelve a «Sin asignar».',
    )
  })
}

/** «Ya está despublicada». */
export async function marcarDespublicada(clienteId: number): Promise<void> {
  await enTransaccion(async (c) => {
    const cl = await bloquear(c, clienteId)
    if (cl.web_estado === 'despublicada') return
    await c.query(
      `UPDATE public.clientes SET web_estado = 'despublicada', web_despublicada_at = now(), actualizado_at = now()
        WHERE id = $1`,
      [clienteId],
    )
    await anotar(c, clienteId, 'web', `Web despublicada${cl.web_dominio ? ` (${String(cl.web_dominio)})` : ''}.`)
  })
}

/**
 * Datos de la web del cliente («Webs», ficha). Marcarla `publicada` es lo que
 * hace que una baja la pase a «despublicar».
 */
export async function guardarWeb(clienteId: number, datos: DatosWeb): Promise<void> {
  const estados: WebEstado[] = ['sin_publicar', 'publicada', 'despublicar', 'despublicada']
  if (datos.webEstado && !estados.includes(datos.webEstado)) throw new ErrorClientes('Estado de web inválido.', 400)
  await enTransaccion(async (c) => {
    const cl = await bloquear(c, clienteId)
    const estado = datos.webEstado ?? (cl.web_estado as WebEstado)
    await c.query(
      `UPDATE public.clientes
          SET web_dominio = $2, web_url = $3, web_repo = $4, web_estado = $5, dominio_del_cliente = $6,
              web_despublicar_desde = CASE WHEN $5 = 'despublicar' THEN coalesce(web_despublicar_desde, now()) ELSE web_despublicar_desde END,
              web_despublicada_at = CASE WHEN $5 = 'despublicada' THEN coalesce(web_despublicada_at, now()) ELSE web_despublicada_at END,
              actualizado_at = now()
        WHERE id = $1`,
      [
        clienteId,
        datos.webDominio === undefined ? cl.web_dominio : limpio(datos.webDominio, 253),
        datos.webUrl === undefined ? cl.web_url : limpio(datos.webUrl, 2000),
        datos.webRepo === undefined ? cl.web_repo : limpio(datos.webRepo, 500),
        estado,
        datos.dominioDelCliente ?? Boolean(cl.dominio_del_cliente),
      ],
    )
    if (estado !== cl.web_estado) {
      const textos: Record<WebEstado, string> = {
        sin_publicar: 'Web sin publicar.',
        publicada: 'Web publicada.',
        despublicar: 'Web pendiente de despublicar.',
        despublicada: 'Web despublicada.',
      }
      await anotar(c, clienteId, 'web', textos[estado])
    }
  })
}

/** Emite la factura de un cobro con el número escrito («2026-62») y su fecha («AAAA-MM-DD»). */
export async function emitirFactura(cobroId: number, numero: string, fecha: string): Promise<Factura> {
  const dia = exigirDia(fecha)
  return enTransaccion(async (c) => {
    const { rows } = await c.query('SELECT id FROM public.cobros WHERE id = $1 AND livemode = $2', [
      cobroId,
      livemodeVisible(),
    ])
    if (!rows[0]) throw noExiste('El cobro')
    const r = await c.query('SELECT id FROM public.emitir_factura($1, $2, $3::date)', [cobroId, numero, dia])
    const f = await c.query(`${SELECT_FACTURA} WHERE f.id = $1`, [r.rows[0].id])
    return aFactura(f.rows[0])
  })
}

export async function guardarNotas(clienteId: number, notas: string): Promise<void> {
  if (typeof notas !== 'string' || notas.length > 10_000) throw new ErrorClientes('Las notas son demasiado largas.', 400)
  await enTransaccion(async (c) => {
    const cl = await bloquear(c, clienteId)
    const nuevas = notas.trim() || null
    if ((txt(cl.notas) ?? null) === nuevas) return
    await c.query('UPDATE public.clientes SET notas = $2, actualizado_at = now() WHERE id = $1', [clienteId, nuevas])
    await anotar(c, clienteId, 'notas', nuevas ? 'Notas actualizadas.' : 'Notas borradas.')
  })
}

/**
 * «Añadir cliente» a mano (pagos fuera de Stripe). Cuenta como live. Con
 * `leadKey`, queda vinculado (`manual`) y su ticket pasa a «Cliente»; sin él,
 * `sin_lead`. Devuelve el id.
 */
export async function crearClienteManual(datos: NuevoClienteManual): Promise<number> {
  const nombre = limpio(datos.nombre, 200)
  if (!nombre) throw new ErrorClientes('Falta el nombre.', 400)
  const cuota = datos.cuota == null ? null : exigirImporte(datos.cuota, 'La cuota')
  const alta = exigirDia(datos.alta)
  const leadKey = limpio(datos.leadKey, 200)
  if (leadKey && !RE_LEAD_KEY.test(leadKey)) throw new ErrorClientes('lead_key inválido.', 400)
  if (!livemodeVisible()) {
    throw new ErrorClientes('En la vista previa (modo test) no se crean clientes a mano: contarían como reales.', 422)
  }
  return enTransaccion(async (c) => {
    if (leadKey) {
      const { rows } = await c.query('SELECT 1 FROM public.leads WHERE lead_key = $1', [leadKey])
      if (!rows[0]) throw noExiste('El lead')
    }
    const { rows } = await c.query(
      `INSERT INTO public.clientes
         (lead_key, asignacion, nombre, livemode, origen, plan_nombre, cuota, estado, alta_at, proximo_cobro,
          contacto_nombre, email, telefono, nif, direccion, web_dominio, web_url, notas)
       VALUES ($1, $2, $3, true, 'manual', $4, $5, $6, ($7::date + time '12:00') AT TIME ZONE 'Europe/Madrid', NULL,
               $8, $9, $10, $11, $12, $13, $14, $15)
       RETURNING id`,
      [
        leadKey,
        leadKey ? 'manual' : 'sin_lead',
        nombre,
        limpio(datos.planNombre, 200) ?? (cuota != null ? 'Cuota mensual' : 'Pago único'),
        cuota,
        cuota != null ? 'activo' : 'pago_unico',
        alta,
        limpio(datos.contactoNombre, 200),
        limpio(datos.email, 254),
        limpio(datos.telefono, 40),
        limpio(datos.nif, 20),
        limpio(datos.direccion, 500),
        limpio(datos.webDominio, 253),
        limpio(datos.webUrl, 2000),
        limpio(datos.notas, 10_000),
      ],
    )
    const id = Number(rows[0].id)
    await anotar(c, id, 'alta', 'Alta a mano.', cuota)
    if (leadKey) {
      await anotar(c, id, 'vinculacion', `Vinculado a mano al lead ${leadKey}.`)
      await ticketACliente(c, id, leadKey, 'Cliente dado de alta a mano en Clientes.', cuota, null, 'ysst')
    }
    return id
  })
}

/** Cobro fuera de Stripe (transferencia, efectivo…). Queda pendiente de factura. Devuelve el id. */
export async function registrarCobroManual(
  clienteId: number,
  datos: { importe: number; fecha?: string | null; concepto?: string | null },
): Promise<number> {
  const importe = exigirImporte(datos.importe)
  const dia = exigirDia(datos.fecha)
  return enTransaccion(async (c) => {
    const cl = await bloquear(c, clienteId)
    const concepto = limpio(datos.concepto, 200) ?? txt(cl.plan_nombre) ?? 'Cobro'
    const { rows } = await c.query(
      `INSERT INTO public.cobros (cliente_id, livemode, origen, estado, concepto, importe, fecha)
       VALUES ($1, $2, 'manual', 'pagado', $3, $4, ($5::date + time '12:00') AT TIME ZONE 'Europe/Madrid')
       RETURNING id`,
      [clienteId, Boolean(cl.livemode), concepto, importe, dia],
    )
    await anotar(c, clienteId, 'cobro', `Cobro a mano: ${concepto}.`, importe)
    return Number(rows[0].id)
  })
}

/**
 * Baja de un cliente creado a mano. Los de Stripe se dan de baja en Stripe
 * (el webhook lo trae). Si la web está publicada, pasa a «despublicar».
 */
export async function darDeBajaManual(clienteId: number, fecha?: string | null): Promise<void> {
  const dia = exigirDia(fecha)
  await enTransaccion(async (c) => {
    const cl = await bloquear(c, clienteId)
    if (cl.origen !== 'manual') {
      throw new ErrorClientes('Este cliente paga por Stripe: cancela allí la suscripción y la baja llegará sola.', 422)
    }
    if (cl.estado === 'baja') return
    await c.query(
      `UPDATE public.clientes
          SET estado = 'baja', baja_at = ($2::date + time '12:00') AT TIME ZONE 'Europe/Madrid',
              cancela_at = NULL, proximo_cobro = NULL, impago_desde = NULL, proximo_reintento = NULL,
              web_estado = CASE WHEN web_estado = 'publicada' THEN 'despublicar' ELSE web_estado END,
              web_despublicar_desde = CASE WHEN web_estado = 'publicada' THEN now() ELSE web_despublicar_desde END,
              actualizado_at = now()
        WHERE id = $1`,
      [clienteId, dia],
    )
    await anotar(c, clienteId, 'baja', 'Baja a mano.')
    if (cl.web_estado === 'publicada') await anotar(c, clienteId, 'web', 'Web pendiente de despublicar (baja).')
  })
}
