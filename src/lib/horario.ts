/**
 * ¿Está abierto AHORA?
 *
 * Es la pieza más delicada de la ficha: se mira justo antes de marcar un
 * teléfono, y un badge de abierto/cerrado ingenuo da la respuesta equivocada
 * durante varias horas de cada día laborable.
 *
 * El motivo es el horario partido. Medido sobre la base real: 4.171 de los
 * 15.516 días abiertos (27%) tienen DOS tramos, mañana y tarde, con el hueco
 * de la comida en medio. Un negocio "abierto de 10:30 a 20:00" está de hecho
 * cerrado a las 15:00, que es una hora perfectamente normal para llamar.
 *
 * Forma de los datos en `leads.open_hours` (JSONB), tal cual la escribe el
 * scraper — claves en español, en minúscula y con tilde:
 *
 *   { "lunes":   ["10:30–13:30", "17:00–20:00"],
 *     "viernes": ["10:30–13:30"],
 *     "sábado":  ["Cerrado"],
 *     "domingo": ["Cerrado"] }
 *
 * Solo existen tres formas de valor, comprobadas sobre los 20.391 días de la
 * base: un tramo `HH:MM–HH:MM`, la palabra `Cerrado` (4.875 veces) y
 * `Abierto 24 horas` (2.409). El separador del tramo es un guion medio
 * U+2013, NO un guion normal — aun así aquí se aceptan los dos, porque un
 * scrape futuro podría cambiarlo y no merece la pena romperse por eso.
 */

export const DIAS = [
  'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo',
] as const

export type Dia = (typeof DIAS)[number]
export type Horario = Partial<Record<Dia, string[]>>

/** Minutos que faltan para el cierre por debajo de los cuales avisamos. */
export const UMBRAL_CIERRE_PROXIMO = 30

const MIN_DIA = 60 * 24
const MIN_SEMANA = MIN_DIA * 7
const RE_TRAMO = /^\s*(\d{1,2}):(\d{2})\s*[–—-]\s*(\d{1,2}):(\d{2})\s*$/
const RE_24H = /abierto\s*24/i
const RE_CERRADO = /^\s*cerrado\s*$/i

export type EstadoHorario =
  | { estado: 'abierto'; cierraA: string; minutosParaCierre: number }
  | { estado: 'cierra_pronto'; cierraA: string; minutosParaCierre: number }
  | { estado: 'abierto_24h' }
  /** Cerrado ahora pero vuelve a abrir HOY — el hueco de la comida. */
  | { estado: 'cerrado_ahora'; abreA: string }
  /** Hoy ya no abre (o está cerrado todo el día). */
  | { estado: 'cerrado_hoy'; abreDia: Dia | null; abreA: string | null }
  /** No hay datos de horario: el 20% de la base. No es lo mismo que cerrado. */
  | { estado: 'sin_horario' }

type Tramo = { desde: number; hasta: number; esVeinticuatroHoras: boolean }

function aMinutos(h: string, m: string): number {
  return Number(h) * 60 + Number(m)
}

function comoHora(minutos: number): string {
  const m = ((minutos % MIN_DIA) + MIN_DIA) % MIN_DIA
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/**
 * Convierte el JSON de Google en tramos absolutos dentro de la semana, en
 * minutos desde el lunes a las 00:00.
 *
 * Un tramo cuyo fin es menor o igual que su inicio cruza la medianoche
 * ("22:00–06:00"), así que se prolonga al día siguiente en vez de descartarse.
 * Puede terminar más allá del final de la semana; de eso se encarga
 * `estadoHorario` comprobando también `ahora + una semana`.
 */
export function tramosDeLaSemana(horario: Horario | null | undefined): Tramo[] {
  if (!horario) return []
  const tramos: Tramo[] = []

  DIAS.forEach((dia, indice) => {
    const base = indice * MIN_DIA
    for (const valor of horario[dia] ?? []) {
      if (typeof valor !== 'string' || RE_CERRADO.test(valor)) continue

      if (RE_24H.test(valor)) {
        tramos.push({ desde: base, hasta: base + MIN_DIA, esVeinticuatroHoras: true })
        continue
      }

      const trozos = RE_TRAMO.exec(valor)
      if (!trozos) continue

      const desde = aMinutos(trozos[1], trozos[2])
      const hasta = aMinutos(trozos[3], trozos[4])
      if (desde >= MIN_DIA || hasta > MIN_DIA) continue

      tramos.push({
        desde: base + desde,
        hasta: base + (hasta > desde ? hasta : hasta + MIN_DIA),
        esVeinticuatroHoras: false,
      })
    }
  })

  return tramos.sort((a, b) => a.desde - b.desde)
}

/**
 * Momento actual en Europe/Madrid, en minutos desde el lunes 00:00.
 *
 * Va por `Intl` a propósito: el servidor puede estar en UTC (lo está, dentro
 * de Docker) y `Date#getDay` daría el día equivocado entre la medianoche y
 * las 02:00 de verano, que es justo cuando el estado cambia.
 */
export function minutosDeLaSemana(ahora: Date, zona = 'Europe/Madrid'): number {
  const partes = new Intl.DateTimeFormat('en-GB', {
    timeZone: zona,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(ahora)

  const buscar = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? '0'
  const orden: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }
  const dia = orden[buscar('weekday')] ?? 0
  // A las 24:00 'en-GB' devuelve "24" para la medianoche; hay que doblarlo a 0
  // o el resultado se saldría del día.
  const hora = Number(buscar('hour')) % 24

  return dia * MIN_DIA + hora * 60 + Number(buscar('minute'))
}

export function estadoHorario(
  horario: Horario | null | undefined,
  ahora: Date = new Date(),
  zona = 'Europe/Madrid',
): EstadoHorario {
  if (!horario || Object.keys(horario).length === 0) return { estado: 'sin_horario' }

  const tramos = tramosDeLaSemana(horario)
  if (tramos.length === 0) {
    // Hay datos pero no abre ningún día. No es "sin horario": es cerrado.
    return { estado: 'cerrado_hoy', abreDia: null, abreA: null }
  }

  const momento = minutosDeLaSemana(ahora, zona)

  // Se comprueba el momento y el momento + una semana porque un tramo que
  // empieza el domingo por la noche termina pasado el final de la semana.
  const abierto = tramos.find(
    (t) =>
      (momento >= t.desde && momento < t.hasta) ||
      (momento + MIN_SEMANA >= t.desde && momento + MIN_SEMANA < t.hasta),
  )

  if (abierto) {
    if (abierto.esVeinticuatroHoras) return { estado: 'abierto_24h' }
    const fin = momento < abierto.desde ? abierto.hasta - MIN_SEMANA : abierto.hasta
    const restan = fin - momento
    return {
      estado: restan < UMBRAL_CIERRE_PROXIMO ? 'cierra_pronto' : 'abierto',
      cierraA: comoHora(abierto.hasta),
      minutosParaCierre: restan,
    }
  }

  // Siguiente apertura: el primer tramo que empieza después de ahora, dando la
  // vuelta a la semana si hace falta.
  const siguiente =
    tramos.find((t) => t.desde > momento) ??
    (tramos[0] ? { ...tramos[0], desde: tramos[0].desde + MIN_SEMANA } : null)

  if (!siguiente) return { estado: 'cerrado_hoy', abreDia: null, abreA: null }

  const diaDeHoy = Math.floor(momento / MIN_DIA)
  const diaQueAbre = Math.floor(siguiente.desde / MIN_DIA) % 7
  const abreA = comoHora(siguiente.desde)

  // Si reabre el mismo día natural es el hueco de la comida, y merece un
  // estado propio: no es lo mismo "vuelve a las cinco" que "hasta el lunes".
  if (diaQueAbre === diaDeHoy && siguiente.desde - momento < MIN_DIA) {
    return { estado: 'cerrado_ahora', abreA }
  }

  return { estado: 'cerrado_hoy', abreDia: DIAS[diaQueAbre], abreA }
}

/** Texto ya montado para el badge, tal como se especificó en el diseño. */
export function textoHorario(e: EstadoHorario): string {
  switch (e.estado) {
    case 'abierto':       return `Abierto · cierra a las ${e.cierraA}`
    case 'cierra_pronto': return `Cierra en ${e.minutosParaCierre} min`
    case 'abierto_24h':   return 'Abierto 24 h'
    case 'cerrado_ahora': return `Cerrado ahora · abre a las ${e.abreA}`
    case 'cerrado_hoy':
      return e.abreDia ? `Cerrado hoy · abre el ${e.abreDia} a las ${e.abreA}` : 'Cerrado'
    case 'sin_horario':   return 'Sin horario'
  }
}

/** Día y hora de Madrid, para marcar la fila de hoy en la tabla semanal. */
export function ahoraEnMadrid(ahora: Date = new Date(), zona = 'Europe/Madrid') {
  const minutos = minutosDeLaSemana(ahora, zona)
  return {
    dia: DIAS[Math.floor(minutos / MIN_DIA)],
    hora: comoHora(minutos % MIN_DIA),
  }
}

/** Etiqueta y detalle del semáforo, separados como los pinta el diseño. */
export function etiquetaHorario(e: EstadoHorario): { etiqueta: string; detalle: string } {
  switch (e.estado) {
    case 'abierto':       return { etiqueta: 'Abierto', detalle: `cierra a las ${e.cierraA}` }
    case 'cierra_pronto': return { etiqueta: `Cierra en ${e.minutosParaCierre} min`, detalle: `cierra a las ${e.cierraA}` }
    case 'abierto_24h':   return { etiqueta: 'Abierto 24 h', detalle: 'no cierra hoy' }
    case 'cerrado_ahora': return { etiqueta: 'Cerrado ahora', detalle: `abre a las ${e.abreA}` }
    case 'cerrado_hoy':
      return e.abreDia
        ? { etiqueta: 'Cerrado hoy', detalle: `abre el ${e.abreDia} a las ${e.abreA}` }
        : { etiqueta: 'Cerrado', detalle: 'sin próxima apertura' }
    case 'sin_horario':   return { etiqueta: 'Sin horario', detalle: 'No se puede saber si está abierto' }
  }
}

/**
 * El mismo detalle, en corto, para la columna «Ahora mismo» de la lista.
 *
 * La ficha se lee con el teléfono en la mano y se permite frases enteras; la
 * lista tiene 186 px por fila y el texto largo se corta a media palabra. Son
 * los textos que pedía el diseño de la lista, no una traducción libre.
 */
export function detalleCorto(e: EstadoHorario): string {
  switch (e.estado) {
    case 'abierto':       return `cierra ${e.cierraA}`
    case 'cierra_pronto': return `cierra ${e.cierraA} · ${e.minutosParaCierre} min`
    case 'abierto_24h':   return 'no cierra hoy'
    case 'cerrado_ahora': return `abre ${e.abreA}`
    case 'cerrado_hoy':
      return e.abreDia ? `abre ${e.abreDia.slice(0, 3)} ${e.abreA}` : 'sin próxima apertura'
    case 'sin_horario':   return 'no hay datos en Google'
  }
}

/**
 * «🕐 No llames de 14 a 16 ni el viernes por la tarde.» La frase que Ysst
 * quiere tener delante antes de marcar, sacada del horario de lunes a viernes:
 *
 *   - el hueco de la comida más repetido entre semana;
 *   - los laborables cerrados todo el día;
 *   - los laborables que solo abren por la mañana, cuando la mayoría abre por
 *     la tarde («el viernes por la tarde»).
 *
 * El fin de semana no se menciona: no se llama en fin de semana. Sin horario,
 * o sin nada que evitar, devuelve null y la ficha no pinta la línea.
 */
export function cuandoNoLlamar(horario: Horario | null | undefined): string | null {
  if (!horario) return null
  const laborables = DIAS.slice(0, 5)

  type Dia5 = { dia: Dia; tramos: [number, number][]; todoElDia: boolean }
  const dias: Dia5[] = laborables.map((dia) => {
    const tramos: [number, number][] = []
    let todoElDia = false
    for (const v of horario[dia] ?? []) {
      if (typeof v !== 'string') continue
      if (RE_24H.test(v)) todoElDia = true
      const t = RE_TRAMO.exec(v)
      if (t) tramos.push([aMinutos(t[1], t[2]), aMinutos(t[3], t[4])])
    }
    return { dia, tramos: tramos.sort((x, y) => x[0] - y[0]), todoElDia }
  })

  // Sin ningún dato entre semana no se sabe nada: mejor callar que inventar.
  if (dias.every((d) => d.tramos.length === 0 && !d.todoElDia)) return null

  const hora = (m: number) => {
    const h = Math.floor(m / 60)
    const min = m % 60
    return min ? `${h}:${String(min).padStart(2, '0')}` : String(h)
  }

  // El hueco de la comida que más se repite.
  const huecos = new Map<string, number>()
  for (const d of dias) {
    if (d.todoElDia || d.tramos.length < 2) continue
    const clave = `${d.tramos[0][1]}-${d.tramos[1][0]}`
    huecos.set(clave, (huecos.get(clave) ?? 0) + 1)
  }
  const partes: string[] = []
  const hueco = [...huecos.entries()].sort((a, b) => b[1] - a[1])[0]
  if (hueco) {
    const [desde, hasta] = hueco[0].split('-').map(Number)
    partes.push(`de ${hora(desde)} a ${hora(hasta)}`)
  }

  const conTarde = (d: Dia5) => d.todoElDia || d.tramos.some(([, fin]) => fin > 16 * 60)
  const mayoriaConTarde = dias.filter(conTarde).length >= 3

  for (const d of dias) {
    if (!d.todoElDia && d.tramos.length === 0) partes.push(`el ${d.dia}`)
    else if (mayoriaConTarde && !conTarde(d)) partes.push(`el ${d.dia} por la tarde`)
  }

  if (partes.length === 0) return null
  const ultima = partes.pop()!
  return `No llames ${partes.length ? `${partes.join(', ')} ni ${ultima}` : ultima}.`
}

/** Color del estado. Los nombres son los tokens de `globals.css`. */
export function colorHorario(e: EstadoHorario): 'verde' | 'ambar' | 'naranja' | 'rojo' | 'gris' {
  switch (e.estado) {
    case 'abierto':
    case 'abierto_24h':   return 'verde'
    case 'cierra_pronto': return 'ambar'
    case 'cerrado_ahora': return 'naranja'
    case 'cerrado_hoy':   return 'rojo'
    case 'sin_horario':   return 'gris'
  }
}
