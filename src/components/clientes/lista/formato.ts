/**
 * Textos y enlaces comunes de la lista y la ficha de un cliente (fase 2,
 * lienzos «ClientesLista», «Cliente» y «Movil»). Lógica pura, sirve en
 * servidor y en cliente.
 */

import { euros, fechaCorta, partesMadrid } from '@/lib/clientes/dinero'
import type { ClienteFila, EstadoCliente } from '@/lib/clientes/consultas'

export type ClaseEstado = 'si' | 'ojo' | 'no' | 'ne' | 'un'

/** Chip de estado (`.est`): «Activo», «Cancela el 2 ene», «Impago», «Baja 11 dic», «Pago único». */
export function estadoChip(c: Pick<ClienteFila, 'estado' | 'cancelaAt' | 'bajaAt'>): { t: string; c: ClaseEstado } {
  switch (c.estado) {
    case 'activo':
      return { t: 'Activo', c: 'si' }
    case 'cancela':
      return { t: c.cancelaAt ? `Cancela el ${fechaCorta(c.cancelaAt)}` : 'Cancela', c: 'ojo' }
    case 'impago':
      return { t: 'Impago', c: 'no' }
    case 'baja':
      return { t: c.bajaAt ? `Baja ${fechaCorta(c.bajaAt)}` : 'Baja', c: 'ne' }
    case 'pago_unico':
      return { t: 'Pago único', c: 'un' }
  }
}

/** «13 dic 2026». */
export function fechaConAnio(fecha: string): string {
  return `${fechaCorta(fecha)} ${partesMadrid(fecha).anio}`
}

/** Solo las cifras del teléfono, con el 34 delante si es un número español de 9 cifras. */
export function digitosTelefono(tel: string | null | undefined): string | null {
  const d = (tel ?? '').replace(/\D/g, '')
  if (d.length < 6) return null
  return d.length === 9 ? `34${d}` : d
}

/** «+34612345678» → «612 34 56 78»; otros formatos, tal cual. */
export function telefonoVisible(tel: string | null | undefined): string | null {
  if (!tel) return null
  const d = tel.replace(/\D/g, '')
  const n = d.length === 11 && d.startsWith('34') ? d.slice(2) : d.length === 9 ? d : null
  return n ? `${n.slice(0, 3)} ${n.slice(3, 5)} ${n.slice(5, 7)} ${n.slice(7)}` : tel.trim()
}

/** Para copiar: el número en el formato de la pantalla. */
export const telefonoParaCopiar = (tel: string) => telefonoVisible(tel) ?? tel

export function enlaceWhatsApp(tel: string | null | undefined): string | null {
  const d = digitosTelefono(tel)
  return d ? `https://wa.me/${d}` : null
}

/** Cliente en el panel de Stripe (live o test según el modo de la fila). */
export function enlaceStripe(customerId: string | null | undefined, livemode: boolean): string | null {
  if (!customerId) return null
  return `https://dashboard.stripe.com/${livemode ? '' : 'test/'}customers/${encodeURIComponent(customerId)}`
}

export function enlaceCrm(leadKey: string | null | undefined): string | null {
  return leadKey ? `/negocio/${encodeURIComponent(leadKey)}` : null
}

/** Columna «Próximo cobro» de la lista, con su color. */
export function proximoTexto(c: ClienteFila): { t: string; color: string } {
  if (c.estado === 'impago')
    return { t: c.proximoReintento ? `Reintento ${fechaCorta(c.proximoReintento)}` : 'Sin reintento', color: 'var(--f-no)' }
  if (c.estado === 'cancela') return { t: c.cancelaAt ? `Cancela el ${fechaCorta(c.cancelaAt)}` : 'Cancela', color: 'var(--f-ojo)' }
  if (c.estado === 'activo' && c.proximoCobro) return { t: fechaCorta(c.proximoCobro), color: 'var(--f-tinta-2)' }
  return { t: '—', color: 'var(--f-tenue)' }
}

/** ¿Cuenta su cuota? (en la baja y el pago único, «—»). */
export const conCuota = (c: ClienteFila) => c.cuota != null && c.estado !== 'baja' && c.estado !== 'pago_unico'

/** Segunda línea de la tarjeta del móvil: «19,00 €/mes · desde 13 dic». */
export function lineaMovil(c: ClienteFila & { origen: 'stripe' | 'manual' }): string {
  let t: string
  if (c.estado === 'baja') t = `Fue cliente del ${fechaCorta(c.altaAt)}${c.bajaAt ? ` al ${fechaCorta(c.bajaAt)}` : ''}`
  else if (c.estado === 'pago_unico') t = `${euros(c.totalCobrado)} · ${fechaCorta(c.ultimoCobroAt ?? c.altaAt)}`
  else {
    const cuota = c.cuota != null ? `${euros(c.cuota)}/mes` : 'Sin cuota'
    t =
      c.estado === 'impago'
        ? `${cuota} · ${c.proximoReintento ? `reintento ${fechaCorta(c.proximoReintento)}` : 'impago'}`
        : `${cuota} · desde ${fechaCorta(c.altaAt)}`
  }
  return c.origen === 'manual' ? `${t} · Sin Stripe` : t
}

// ───────── Orden ─────────

export type Orden = 'atencion' | 'nombre' | 'cuota' | 'alta' | 'proximo' | 'total'
export type Sentido = 'asc' | 'desc'

const PESO: Record<EstadoCliente, number> = { impago: 0, cancela: 1, activo: 2, pago_unico: 2, baja: 3 }
const t = (f: string | null) => (f ? new Date(f).getTime() : null)

/** Fecha que se ve en «Próximo cobro» (reintento, cancelación o cobro). */
function fechaProxima(c: ClienteFila): number | null {
  if (c.estado === 'impago') return t(c.proximoReintento)
  if (c.estado === 'cancela') return t(c.cancelaAt)
  if (c.estado === 'activo') return t(c.proximoCobro)
  return null
}

function comparaNulos(a: number | null, b: number | null, s: Sentido): number {
  if (a == null && b == null) return 0
  if (a == null) return 1
  if (b == null) return -1
  return s === 'asc' ? a - b : b - a
}

const nombreCmp = new Intl.Collator('es', { sensitivity: 'base', numeric: true })

/**
 * Por defecto («atencion»): impago, luego cancelan (antes la más cercana),
 * luego los vigentes y pagos únicos por alta (más reciente primero), y las
 * bajas al final (la más reciente primero).
 */
export function ordenar<T extends ClienteFila>(filas: T[], orden: Orden, sentido: Sentido): T[] {
  const copia = [...filas]
  const desempate = (a: T, b: T) => (t(b.altaAt) ?? 0) - (t(a.altaAt) ?? 0) || b.id - a.id
  copia.sort((a, b) => {
    let r = 0
    switch (orden) {
      case 'atencion':
        r = PESO[a.estado] - PESO[b.estado]
        if (!r && a.estado === 'cancela') r = comparaNulos(t(a.cancelaAt), t(b.cancelaAt), 'asc')
        if (!r && a.estado === 'impago') r = comparaNulos(t(a.impagoDesde), t(b.impagoDesde), 'asc')
        if (!r && a.estado === 'baja') r = comparaNulos(t(a.bajaAt), t(b.bajaAt), 'desc')
        break
      case 'nombre':
        r = nombreCmp.compare(a.nombre, b.nombre) * (sentido === 'asc' ? 1 : -1)
        break
      case 'cuota':
        r = comparaNulos(conCuota(a) ? a.cuota : null, conCuota(b) ? b.cuota : null, sentido)
        break
      case 'alta':
        r = comparaNulos(t(a.altaAt), t(b.altaAt), sentido)
        break
      case 'proximo':
        r = comparaNulos(fechaProxima(a), fechaProxima(b), sentido)
        break
      case 'total':
        r = sentido === 'asc' ? a.totalCobrado - b.totalCobrado : b.totalCobrado - a.totalCobrado
        break
    }
    return r || desempate(a, b)
  })
  return copia
}

// ───────── Filtros ─────────

export type Filtro = 'todos' | 'activos' | 'cancelan' | 'impago' | 'unico' | 'bajas'

export const FILTROS: { k: Filtro; t: string; estado: EstadoCliente | null }[] = [
  { k: 'todos', t: 'Todos', estado: null },
  { k: 'activos', t: 'Activos', estado: 'activo' },
  { k: 'cancelan', t: 'Cancelan', estado: 'cancela' },
  { k: 'impago', t: 'Impago', estado: 'impago' },
  { k: 'unico', t: 'Pago único', estado: 'pago_unico' },
  { k: 'bajas', t: 'Bajas', estado: 'baja' },
]

export function esFiltro(v: unknown): v is Filtro {
  return FILTROS.some((f) => f.k === v)
}

const sinTildes = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** Busca en nombre, nombre del lead, email, dominio y teléfono (por cifras, desde 3). */
export function coincide(c: ClienteFila & { leadCiudad?: string | null }, q: string): boolean {
  const s = sinTildes(q.trim())
  if (!s) return true
  const d = s.replace(/\D/g, '')
  if (d.length >= 3 && d.length === s.replace(/[\s+().-]/g, '').length) {
    const tel = (c.telefono ?? '').replace(/\D/g, '')
    if (tel.includes(d)) return true
  }
  return [c.nombre, c.leadTitulo, c.email, c.webDominio, c.leadCiudad].some((v) => v && sinTildes(v).includes(s))
}
