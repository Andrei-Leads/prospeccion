/**
 * Dinero y fechas de la app «Clientes» (13/12/2026). Lógica pura.
 *
 *   · Importes en € con IVA incluido (21 %). Base = round(total / 1,21, 2) e
 *     IVA = total − base, igual que la migración (`facturas_base_check`).
 *   · Fechas en hora de Madrid, en español corto: «13 dic», «dom 13 dic 2026».
 *
 * Entre la cifra y «€» va un espacio duro (U+00A0) para que no se separen al
 * partir la línea.
 */

export const ZONA = 'Europe/Madrid'
export const IVA = 0.21
const NBSP = ' '

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const MESES_LARGOS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']

/** Céntimos enteros de un importe en euros (sin errores de coma flotante). */
export function aCentimos(euros: number): number {
  return Math.round(euros * 100)
}

/** Céntimos de Stripe → euros. */
export function centimosAEuros(centimos: number): number {
  return Math.round(centimos) / 100
}

function agrupar(entero: string): string {
  return entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

/** «19,00 €», «1.234,50 €», «−19,00 €». */
export function euros(importe: number): string {
  const c = aCentimos(importe)
  const abs = Math.abs(c)
  const texto = `${agrupar(String(Math.floor(abs / 100)))},${String(abs % 100).padStart(2, '0')}${NBSP}€`
  return c < 0 ? `−${texto}` : texto
}

/** Sin decimales si es redondo: «19 €», «19,50 €». Para cifras grandes (MRR). */
export function eurosCortos(importe: number): string {
  const c = aCentimos(importe)
  if (c % 100 !== 0) return euros(importe)
  const abs = Math.abs(c) / 100
  return `${c < 0 ? '−' : ''}${agrupar(String(abs))}${NBSP}€`
}

export type Desglose = { total: number; base: number; iva: number }

/** Total con IVA → base e IVA, redondeados al céntimo. */
export function desglosarIva(total: number): Desglose {
  const t = aCentimos(total)
  // 121 es impar: t·100/121 nunca cae justo en ,5, así que no hay empates.
  const b = Math.round((t * 100) / 121)
  return { total: t / 100, base: b / 100, iva: (t - b) / 100 }
}

// ───────────────────────── Fechas ─────────────────────────

type Partes = { anio: number; mes: number; dia: number; diaSemana: number; hora: number; minuto: number }

const FORMATO = new Intl.DateTimeFormat('en-GB', {
  timeZone: ZONA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** Partes de una fecha en hora de Madrid. Acepta ISO, Date o «AAAA-MM-DD». */
export function partesMadrid(fecha: string | Date): Partes {
  // Una fecha sola («2026-12-13») es un día, no un instante: no se convierte.
  if (typeof fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    const [anio, mes, dia] = fecha.split('-').map(Number)
    return { anio, mes, dia, diaSemana: new Date(Date.UTC(anio, mes - 1, dia)).getUTCDay(), hora: 0, minuto: 0 }
  }
  const d = typeof fecha === 'string' ? new Date(fecha) : fecha
  if (Number.isNaN(d.getTime())) throw new RangeError(`Fecha inválida: ${String(fecha)}`)
  const p: Record<string, number> = {}
  for (const { type, value } of FORMATO.formatToParts(d)) {
    if (type !== 'literal') p[type] = Number(value)
  }
  return {
    anio: p.year,
    mes: p.month,
    dia: p.day,
    diaSemana: new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay(),
    hora: p.hour,
    minuto: p.minute,
  }
}

/** «13 dic». */
export function fechaCorta(fecha: string | Date): string {
  const p = partesMadrid(fecha)
  return `${p.dia} ${MESES[p.mes - 1]}`
}

/** «dom 13 dic 2026». */
export function fechaLarga(fecha: string | Date): string {
  const p = partesMadrid(fecha)
  return `${DIAS[p.diaSemana]} ${p.dia} ${MESES[p.mes - 1]} ${p.anio}`
}

/** «13 dic, 09:05». */
export function fechaHora(fecha: string | Date): string {
  const p = partesMadrid(fecha)
  return `${p.dia} ${MESES[p.mes - 1]}, ${String(p.hora).padStart(2, '0')}:${String(p.minuto).padStart(2, '0')}`
}

/** «2026-12-13» (hoy, o el día de esa fecha, en Madrid). */
export function diaMadrid(fecha: string | Date = new Date()): string {
  const p = partesMadrid(fecha)
  return `${p.anio}-${String(p.mes).padStart(2, '0')}-${String(p.dia).padStart(2, '0')}`
}

/** «2026-12» (este mes, o el de esa fecha, en Madrid). */
export function mesMadrid(fecha: string | Date = new Date()): string {
  return diaMadrid(fecha).slice(0, 7)
}

/** «2026-12» → «diciembre 2026». */
export function mesLargo(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  return `${MESES_LARGOS[m - 1]} ${a}`
}

/** «2026-12» → «dic». */
export function mesCorto(mes: string): string {
  return MESES[Number(mes.split('-')[1]) - 1]
}

/** ¿«AAAA-MM» válido? */
export function esMes(texto: unknown): texto is string {
  return typeof texto === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(texto)
}
