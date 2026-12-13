/**
 * Textos de la ficha de un cliente (lienzo «Cliente», todos los estados).
 * Lógica pura sobre `ClienteDetalle`.
 */

import { euros, fechaCorta, partesMadrid } from '@/lib/clientes/dinero'
import type { ClienteDetalle, Cobro, EventoCliente, WebEstado } from '@/lib/clientes/consultas'
import { diaHora } from '@/components/clientes/resumen/formato'
import type { NombreIcono } from '@/components/v2/ic'
import { fechaConAnio, type ClaseEstado } from '../lista/formato'

export type Dato = { k: string; v: string; color?: string }

/** Precio grande y las cifras de la tarjeta «Suscripción». */
export function suscripcion(c: ClienteDetalle): { precio: string; color: string; datos: Dato[] } {
  const total: Dato = { k: 'Total cobrado', v: euros(c.totalCobrado) }
  const meses: Dato = { k: 'Meses pagados', v: c.mesesPagados.toLocaleString('es-ES') }
  const alta: Dato = { k: 'Alta', v: fechaConAnio(c.altaAt) }
  const cuota = c.cuota != null ? `${euros(c.cuota)}/mes` : 'Sin cuota'
  switch (c.estado) {
    case 'impago':
      return {
        precio: cuota,
        color: 'var(--f-tinta)',
        datos: [alta, { k: 'Reintento', v: c.proximoReintento ? fechaCorta(c.proximoReintento) : 'Ninguno', color: 'var(--f-no)' }, total, meses],
      }
    case 'cancela':
      return {
        precio: cuota,
        color: 'var(--f-tinta)',
        datos: [alta, { k: 'Acaba', v: c.cancelaAt ? fechaCorta(c.cancelaAt) : '—', color: 'var(--f-ojo)' }, total, meses],
      }
    case 'baja':
      return {
        precio: `${euros(0)}/mes`,
        color: 'var(--f-tenue)',
        datos: [alta, { k: 'Baja', v: c.bajaAt ? fechaConAnio(c.bajaAt) : '—' }, total, meses],
      }
    case 'pago_unico': {
      const pago = c.cobros.find((b) => b.estado === 'pagado')
      return {
        precio: euros(pago?.importe ?? c.totalCobrado),
        color: 'var(--f-tinta)',
        datos: [
          { k: 'Pagado', v: pago ? fechaConAnio(pago.fecha) : 'Sin cobro', color: pago ? undefined : 'var(--f-ojo)' },
          { k: 'Próximo cobro', v: 'Ninguno', color: 'var(--f-tenue)' },
          total,
        ],
      }
    }
    default:
      return {
        precio: cuota,
        color: 'var(--f-tinta)',
        datos: [
          alta,
          c.proximoCobro
            ? { k: 'Próximo cobro', v: fechaCorta(c.proximoCobro) }
            : { k: 'Próximo cobro', v: c.origen === 'manual' ? 'A mano' : '—', color: 'var(--f-tenue)' },
          total,
          meses,
        ],
      }
  }
}

export type AccionBanner =
  | { tipo: 'portal' }
  | { tipo: 'whatsapp'; href: string }
  | { tipo: 'llamar'; href: string }
  | { tipo: 'despublicar' }
  | { tipo: 'plan-mensual' }

export type Banner = { clase: '' | 'no' | 'ojo' | 'si'; icono: NombreIcono; color: string; texto: string; acciones: AccionBanner[] }

/** El aviso de la tarjeta «Suscripción» según el estado (o null). */
export function banner(c: ClienteDetalle, wa: string | null, llamar: string | null): Banner | null {
  if (c.estado === 'impago') {
    const fallo = c.cobros.find((b) => b.estado === 'fallido')
    const cuando = fallo ? `El cobro del ${fechaCorta(fallo.fecha)} falló` : 'El último cobro falló'
    const motivo = fallo?.motivoFallo ? ` (${fallo.motivoFallo})` : ''
    const luego = c.proximoReintento
      ? `Stripe lo reintentará el ${fechaCorta(c.proximoReintento)}.`
      : c.origen === 'manual'
        ? 'Apunta el cobro cuando pague.'
        : 'Stripe no lo volverá a intentar.'
    return {
      clase: 'no',
      icono: 'alert',
      color: 'var(--f-no)',
      texto: `${cuando}${motivo}. ${luego}`,
      acciones: [...(c.origen === 'stripe' ? [{ tipo: 'portal' } as const] : []), ...(wa ? [{ tipo: 'whatsapp', href: wa } as const] : [])],
    }
  }
  if (c.estado === 'cancela') {
    const hasta = c.cancelaAt ? fechaCorta(c.cancelaAt) : 'el final del periodo'
    const web = c.webEstado === 'publicada' ? ' y hay que despublicar su web' : ''
    return {
      clase: 'ojo',
      icono: 'clock',
      color: 'var(--f-ojo)',
      texto: `Ha cancelado. Sigue activo hasta el ${hasta}; ese día se da de baja${web}.`,
      acciones: llamar ? [{ tipo: 'llamar', href: llamar }] : [],
    }
  }
  if (c.estado === 'baja') {
    const desde = c.bajaAt ? `De baja desde el ${fechaCorta(c.bajaAt)}.` : 'De baja.'
    if (c.webEstado === 'despublicar')
      return { clase: '', icono: 'archive', color: 'var(--f-neutro)', texto: `${desde} Su web sigue publicada: hay que despublicarla.`, acciones: [{ tipo: 'despublicar' }] }
    const web = c.webEstado === 'despublicada' ? ' Su web ya está despublicada.' : c.webEstado === 'publicada' ? ' Su web sigue publicada.' : ''
    return { clase: '', icono: 'archive', color: 'var(--f-neutro)', texto: `${desde}${web}`, acciones: [] }
  }
  if (c.estado === 'pago_unico') {
    const pago = c.cobros.find((b) => b.estado === 'pagado')
    const partes = [c.planNombre ?? 'Pago único', pago ? euros(pago.importe) : null, pago ? `pagado el ${fechaCorta(pago.fecha)}` : 'sin cobro apuntado']
    return {
      clase: '',
      icono: 'spark',
      color: 'var(--f-enlace)',
      texto: `${partes.filter(Boolean).join(' · ')}. Sin cuota mensual: útil para ofrecerle el plan mensual más adelante.`,
      acciones: [{ tipo: 'plan-mensual' }],
    }
  }
  return null
}

export type FilaCobro = {
  clave: string
  fecha: string
  concepto: string
  importe: string
  estado: { t: string; c: ClaseEstado }
  /** `codigo` emitida; `pendiente` (con el id del cobro); `nada`. */
  factura: { tipo: 'codigo'; t: string } | { tipo: 'pendiente'; cobroId: number } | { tipo: 'nada' }
}

const ordinal = (n: number) => `${n}.º intento`

/** Filas de «Cobros»; en el impago, arriba, el reintento que viene. */
export function filasCobros(c: ClienteDetalle): FilaCobro[] {
  const filas: FilaCobro[] = c.cobros.map((b: Cobro) => ({
    clave: String(b.id),
    fecha: fechaCorta(b.fecha),
    concepto: b.intento && b.intento > 1 ? `${b.concepto} · ${ordinal(b.intento)}` : b.concepto,
    importe: euros(b.importe),
    estado: b.estado === 'pagado' ? { t: 'Pagado', c: 'si' } : { t: 'Fallido', c: 'no' },
    factura: b.facturaCodigo
      ? { tipo: 'codigo', t: b.facturaCodigo }
      : b.estado === 'pagado'
        ? { tipo: 'pendiente', cobroId: b.id }
        : { tipo: 'nada' },
  }))
  if (c.estado === 'impago' && c.proximoReintento) {
    const fallo = c.cobros.find((b) => b.estado === 'fallido')
    if (fallo) {
      const intentos = c.cobros.filter((b) => b.estado === 'fallido' && b.concepto === fallo.concepto).length
      filas.unshift({
        clave: 'reintento',
        fecha: fechaCorta(c.proximoReintento),
        concepto: `${fallo.concepto} · ${ordinal(Math.max(intentos, fallo.intento ?? 1) + 1)}`,
        importe: euros(fallo.importe),
        estado: { t: 'Reintento', c: 'ojo' },
        factura: { tipo: 'nada' },
      })
    }
  }
  return filas
}

export type FilaHistorial = { id: number; texto: string; cuando: string; fuente: string; dot: '' | 'si' | 'no' | 'ojo' }

const DOT: Record<string, FilaHistorial['dot']> = { alta: 'si', cobro: 'si', reactivacion: 'si', fallo: 'no', cancelacion: 'ojo' }
const FUENTE = { stripe: 'Stripe', ysst: 'Manual', sistema: 'Sistema' } as const

export function filaHistorial(e: EventoCliente): FilaHistorial {
  let texto = e.texto.trim().replace(/\.$/, '')
  if (e.importe != null && !texto.includes(euros(e.importe))) texto = `${texto} · ${euros(e.importe)}`
  return { id: e.id, texto, cuando: diaHora(e.fecha), fuente: FUENTE[e.origen] ?? 'Manual', dot: DOT[e.tipo] ?? '' }
}

export function webChip(estado: WebEstado, desde: string | null): { t: string; c: ClaseEstado } {
  switch (estado) {
    case 'publicada':
      return { t: 'Publicada', c: 'si' }
    case 'despublicar':
      return { t: desde ? `Despublicar · desde ${fechaCorta(desde)}` : 'Despublicar', c: 'no' }
    case 'despublicada':
      return { t: 'Despublicada', c: 'ne' }
    default:
      return { t: 'Sin publicar', c: 'ne' }
  }
}

/** «Sedaví · carpintería de madera · cliente desde el 13 dic 2026». */
export function subtitulo(c: ClienteDetalle): string {
  const lugar = [c.lead?.ciudad, c.lead?.nicho].filter(Boolean) as string[]
  const desde =
    c.estado === 'baja' && c.bajaAt
      ? partesMadrid(c.altaAt).anio === partesMadrid(c.bajaAt).anio
        ? `fue cliente del ${fechaCorta(c.altaAt)} al ${fechaConAnio(c.bajaAt)}`
        : `fue cliente del ${fechaConAnio(c.altaAt)} al ${fechaConAnio(c.bajaAt)}`
      : `cliente desde el ${fechaConAnio(c.altaAt)}`
  return [...lugar, desde].join(' · ')
}
