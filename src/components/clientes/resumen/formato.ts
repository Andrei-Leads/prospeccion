/**
 * Textos del «Resumen» de Clientes (13/12/2026, lienzo «Resumen»). Lógica pura
 * sobre lo que devuelven `resumen()` y `paraHacer()`.
 */

import { euros, eurosCortos, fechaCorta, mesCorto, mesLargo, partesMadrid } from '@/lib/clientes/dinero'
import type { Movimiento, Resumen, TareaHoy } from '@/lib/clientes/consultas'

const dos = (n: number) => String(n).padStart(2, '0')

/** «13 dic 18:02». */
export function diaHora(fecha: string): string {
  const p = partesMadrid(fecha)
  return `${fechaCorta(fecha)} ${dos(p.hora)}:${dos(p.minuto)}`
}

/** «hace un momento», «hace 5 min», «hace 2 h», «hace 3 días». */
export function haceCuanto(fecha: string, ahora: number): string {
  const min = Math.max(0, Math.floor((ahora - new Date(fecha).getTime()) / 60000))
  if (min < 1) return 'hace un momento'
  if (min < 60) return `hace ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `hace ${h} h`
  const d = Math.floor(h / 24)
  return `hace ${d} ${d === 1 ? 'día' : 'días'}`
}

// ───────── Cifras ─────────

export type Cifra = { l: string; v: string; s: string; color?: string }

/** Las 4 cifras; `corto` = rótulos del móvil («MRR», «Activos», «Cobrado dic»). */
export function cifras(r: Resumen, mesActual: string, corto: boolean): Cifra[] {
  const altas = r.altasMes
  const bajas = r.bajasMes
  const bajasTxt = bajas ? `−${bajas} ${bajas === 1 ? 'baja' : 'bajas'}` : ''
  const mov = corto
    ? altas || bajas ? [altas ? `+${altas}` : 'Sin altas', bajasTxt].filter(Boolean).join(' · ') : 'Sin altas'
    : [altas ? `+${altas} este mes` : 'Sin altas este mes', bajasTxt].filter(Boolean).join(' · ')
  const prox = r.proximoCobro
  const proxTxt = prox
    ? corto
      ? `próx. ${fechaCorta(prox.fecha)}`
      : `Próximo cobro: ${prox.importe != null ? `${euros(prox.importe)} ` : ''}el ${fechaCorta(prox.fecha)}`
    : 'Sin cobros previstos'
  return [
    {
      l: corto ? 'MRR' : 'Ingresos al mes (MRR)',
      v: euros(r.mrr),
      s: `${euros(r.enRiesgo)} en riesgo`,
      color: r.enRiesgo > 0 ? 'var(--f-ojo)' : undefined,
    },
    { l: corto ? 'Activos' : 'Clientes activos', v: r.activos.toLocaleString('es-ES'), s: mov },
    { l: corto ? `Cobrado ${mesCorto(mesActual)}` : 'Cobrado este mes', v: euros(r.cobradoMes), s: proxTxt },
    { l: 'Pago único', v: r.pagoUnico.toLocaleString('es-ES'), s: 'Para ofertas' },
  ]
}

// ───────── Para hacer ─────────

export type Accion =
  | { tipo: 'copiar-portal' }
  | { tipo: 'despublicar'; clienteId: number }
  | { tipo: 'enlace'; href: string }
  | { tipo: 'copiar-bienvenida'; nombre: string }

export type Fila = {
  clave: string
  dot: 'no' | 'ojo' | 'si'
  t: string
  n: string
  m: string
  boton: string
  icono: 'copy' | 'globeoff' | 'link' | 'receipt' | 'phone'
  primario: boolean
  accion: Accion
}

const ordinal = (n: number) => `${n}.º`

export function filaTarea(t: TareaHoy): Fila {
  switch (t.tipo) {
    case 'impago': {
      const partes = [t.importe != null ? euros(t.importe) : null, t.desde ? fechaCorta(t.desde) : null]
      if (t.proximoReintento) partes.push(`${ordinal(t.intentos + 1)} intento el ${fechaCorta(t.proximoReintento)}`)
      return {
        clave: `impago-${t.clienteId}`, dot: 'no', t: 'Cobro fallido', n: t.nombre, m: partes.filter(Boolean).join(' · '),
        boton: 'Copiar enlace para cambiar tarjeta', icono: 'copy', primario: true, accion: { tipo: 'copiar-portal' },
      }
    }
    case 'despublicar':
      return {
        clave: `web-${t.clienteId}`, dot: 'no', t: 'Despublicar web', n: t.nombre, m: `Baja desde el ${fechaCorta(t.desde)}`,
        boton: 'Marcar despublicada', icono: 'globeoff', primario: false, accion: { tipo: 'despublicar', clienteId: t.clienteId },
      }
    case 'sin_asignar':
      return {
        clave: `sin-${t.clienteId}`, dot: 'no', t: 'Pago sin asignar', n: t.nombre,
        m: [t.importe != null ? euros(t.importe) : null, fechaCorta(t.desde)].filter(Boolean).join(' · '),
        boton: 'Vincular', icono: 'link', primario: false, accion: { tipo: 'enlace', href: '/clientes/sin-asignar' },
      }
    case 'factura':
      return {
        clave: `fac-${t.cobroId}`, dot: 'ojo', t: 'Emitir factura', n: t.nombre, m: `${euros(t.importe)} · ${fechaCorta(t.fecha)}`,
        boton: 'Emitir', icono: 'receipt', primario: false, accion: { tipo: 'enlace', href: `/clientes/facturas?cobro=${t.cobroId}` },
      }
    case 'cancela_pronto': {
      const href = t.leadKey
        ? `/negocio/${encodeURIComponent(t.leadKey)}`
        : t.telefono
          ? `tel:${t.telefono.replace(/[^\d+]/g, '')}`
          : `/clientes/${t.clienteId}`
      return {
        clave: `cancela-${t.clienteId}`, dot: 'ojo', t: 'Cancela pronto', n: t.nombre, m: `Cancela el ${fechaCorta(t.cancelaAt)}`,
        boton: 'Llamar', icono: 'phone', primario: false, accion: { tipo: 'enlace', href },
      }
    }
    case 'bienvenida':
      return {
        clave: `hola-${t.clienteId}`, dot: 'si', t: 'Bienvenida', n: t.nombre, m: 'Alta hoy',
        boton: 'Copiar mensaje de bienvenida', icono: 'copy', primario: false, accion: { tipo: 'copiar-bienvenida', nombre: t.nombre },
      }
  }
}

// ───────── Gráfico ─────────

/** Tope «redondo» del eje: 114 → 120, 38 → 40, 0 → 20. */
export function topeEje(max: number): number {
  if (max <= 0) return 20
  const paso = (Math.pow(10, Math.floor(Math.log10(max))) / 5) * 2
  return Math.ceil(max / paso) * paso
}

const cifraEje = (v: number) => eurosCortos(v)

export function grafico(serie: Resumen['mrrMensual']) {
  const max = Math.max(0, ...serie.map((m) => m.mrr))
  const tope = topeEje(max)
  const ultimo = serie.length - 1
  const barras = serie.map((m, i) => ({
    mes: m.mes,
    corto: mesCorto(m.mes),
    alto: m.mrr > 0 ? `${Math.max(0, Math.min(100, (m.mrr / tope) * 100))}%` : '2px',
    actual: i === ultimo,
    // Espacio normal (no duro) para que la cifra pueda partir en dos líneas, como en el lienzo.
    cifra: euros(m.mrr).replace('\u00a0', ' '),
    tip: `${mesCorto(m.mes)} ${m.mes.slice(0, 4)} · ${euros(m.mrr)}`,
    valor: m.mrr,
  }))
  const primero = serie.findIndex((m) => m.mrr > 0)
  const nombre = (mes: string) => mesLargo(mes).split(' ')[0]
  let aria = 'Sin ingresos todavía'
  if (primero >= 0) {
    const conDatos = serie.filter((m) => m.mrr > 0).map((m) => `${nombre(m.mes)} ${eurosCortos(m.mrr)}`)
    const ceros = serie.filter((m) => m.mrr <= 0)
    let resto = ''
    if (ceros.length) {
      const idx = serie.map((m, i) => (m.mrr <= 0 ? i : -1)).filter((i) => i >= 0)
      const seguidos = idx.every((v, k) => k === 0 || v === idx[k - 1] + 1)
      resto = seguidos && ceros.length > 1
        ? `; de ${nombre(ceros[0].mes)} a ${nombre(ceros[ceros.length - 1].mes)}, 0 €`
        : `; ${ceros.map((m) => nombre(m.mes)).join(', ')}, 0 €`
    }
    aria = `MRR: ${conDatos.join(', ')}${resto}`
  }
  const nota =
    primero < 0
      ? 'Sin cobros todavía. La primera barra aparecerá con el primer cliente.'
      : primero > 0
        ? `Datos desde ${mesLargo(serie[primero].mes).replace(' ', ' de ')}. Pasa el ratón por una barra para ver su valor.`
        : 'Pasa el ratón por una barra para ver su valor.'
  return { barras, eje: [cifraEje(tope), cifraEje(tope / 2), '0 €'], aria, nota }
}

// ───────── Últimos movimientos ─────────

export function movimiento(m: Movimiento): { d: string; t: string; color: string; fuente: string } {
  const n = m.clienteNombre
  const imp = m.importe != null ? euros(m.importe) : ''
  let t = m.texto
  let color = 'var(--f-tinta)'
  switch (m.tipo) {
    case 'cobro':
      if (m.sinAsignar) {
        t = `Pago sin asignar: ${n} ${imp}`.trim()
        color = 'var(--f-no)'
      } else t = `${n} pagó ${imp}`.trim()
      break
    case 'alta':
      t = `Nuevo cliente: ${n}`
      break
    case 'fallo':
      t = `${n}: cobro fallido`
      color = 'var(--f-no)'
      break
    case 'baja':
      t = `${n}: baja`
      color = 'var(--f-tinta-2)'
      break
    case 'cancelacion': {
      const fin = /el (\d{1,2} \p{L}{3})/u.exec(m.texto)?.[1]
      t = fin ? `${n} canceló (acaba el ${fin})` : `${n} canceló`
      color = 'var(--f-ojo)'
      break
    }
    case 'reactivacion':
      t = `${n} vuelve a estar al día`
      break
    case 'plan':
      t = imp ? `${n}: cuota nueva de ${imp}/mes` : `${n}: cambio de cuota`
      break
  }
  const manual = m.origen !== 'stripe'
  const p = partesMadrid(m.fecha)
  // Lo apuntado a mano suele ser solo un día: sin hora si es medianoche.
  const d = manual && p.hora === 0 && p.minuto === 0 ? fechaCorta(m.fecha) : diaHora(m.fecha)
  return { d, t, color, fuente: m.origen === 'stripe' ? 'Stripe' : m.origen === 'ysst' ? 'Manual' : 'Sistema' }
}

// ───────── Salud de Stripe ─────────

export type Salud = { dot: 'si' | 'ojo' | 'no'; color: string; texto: string; porque?: string; detalles?: boolean }

const DIA = 86_400_000

export function saludStripe(s: Resumen['stripe'], ahora: number): Salud {
  if (!s.ultimoEventoAt) return { dot: 'ojo', color: 'var(--f-tinta-2)', texto: 'Stripe conectado · aún no ha llegado ningún aviso' }
  const ultimo = new Date(s.ultimoEventoAt).getTime()
  const error = s.ultimoError ? new Date(s.ultimoError.recibidoAt).getTime() : 0
  // Rojo: el último aviso falló, o hubo fallos en las últimas 24 h.
  if (s.errores7d > 0 && s.ultimoError && (error >= ultimo || ahora - error < DIA)) {
    const n = s.errores7d
    return { dot: 'no', color: 'var(--f-no)', texto: `Stripe no puede avisar a la app (${n} ${n === 1 ? 'error' : 'errores'} en 7 días)`, detalles: true }
  }
  if (ahora - ultimo > 7 * DIA) {
    return {
      dot: 'ojo',
      color: 'var(--f-ojo)',
      texto: 'Sin avisos de Stripe en 7 días',
      porque: 'Es normal si nadie ha pagado, cancelado ni fallado esta semana. Si esperabas un pago, mira Ajustes.',
    }
  }
  return { dot: 'si', color: 'var(--f-tinta-2)', texto: `Stripe conectado · último aviso ${haceCuanto(s.ultimoEventoAt, ahora)}` }
}
