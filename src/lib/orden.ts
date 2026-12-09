/**
 * Cómo se ordena la lista cuando pulsas una cabecera.
 *
 * 🔴 El orden viaja en la URL (`?orden=`) y lo aplican LAS DOS pantallas: la
 *    lista y la cola de la ficha. No es un adorno del cliente. Si la tabla se
 *    reordenara solo en el navegador, pinchar la fila 5 y pulsar «siguiente»
 *    te llevaría al 6 de la cola, no al 6 de lo que estás mirando — y sin dar
 *    ningún error.
 *
 * ⚠️ Por eso se ordena en TypeScript y no en SQL: «¿está abierto ahora?» no se
 *    puede calcular en la base. Sale de `open_hours` con el horario partido, la
 *    medianoche y la hora de Madrid (ver `horario.ts`). Ordenar las reseñas en
 *    SQL y la apertura aquí habría dejado dos caminos distintos para lo mismo.
 *
 * ⚠️ Consecuencia asumida: la apertura depende de la hora, así que una lista
 *    cargada a las 13:59 y una ficha abierta a las 14:01 pueden diferir en un
 *    negocio que acaba de cerrar. Se corrige solo al recargar y no merece
 *    congelar el reloj en la URL.
 */

// La extensión `.ts` es obligatoria aquí: este módulo lo carga `node --test`
// directamente, y sin ella no resuelve. Ver `allowImportingTsExtensions` en
// tsconfig.json.
import { estadoHorario, type EstadoHorario, type Horario } from './horario.ts'

export type Campo = 'resenas' | 'abierto'
export type Orden = { campo: Campo; desc: boolean } | null

/** Lo que necesita saber de una fila para ordenarla. */
export type Ordenable = {
  /** null = no tiene ninguna reseña. NO es un cero. */
  nota: number | null
  nResenas: number
  horario: EstadoHorario
}

const CAMPOS: Campo[] = ['resenas', 'abierto']

/** `?orden=resenas` (altas arriba) · `?orden=-resenas` (al revés). */
export function leerOrden(valor: string | undefined | null): Orden {
  if (!valor) return null
  const desc = !valor.startsWith('-')
  const campo = (desc ? valor : valor.slice(1)) as Campo
  return CAMPOS.includes(campo) ? { campo, desc } : null
}

export function escribirOrden(orden: Orden): string | null {
  if (!orden) return null
  return orden.desc ? orden.campo : `-${orden.campo}`
}

/**
 * Qué pasa al pulsar la cabecera: primero lo mejor arriba, luego al revés, y a
 * la tercera se apaga y vuelve el orden de la cola.
 *
 * ⚠️ El tercer estado no sobra. El orden de la cola es la recomendación del
 *    sistema —a quién conviene llamar antes—; sin forma de volver, un clic de
 *    curiosidad te la quitaría para el resto de la tanda.
 */
export function siguienteOrden(actual: Orden, campo: Campo): Orden {
  if (!actual || actual.campo !== campo) return { campo, desc: true }
  if (actual.desc) return { campo, desc: false }
  return null
}

/**
 * Prioridad del semáforo: cuanto más bajo, más arriba con «abiertos primero».
 *
 * `sin_horario` va aparte y no entra en la escala: no es «más cerrado» que
 * cerrado, es que no se sabe. Ver `SIN_DATO`.
 */
const RANGO_APERTURA: Record<EstadoHorario['estado'], number> = {
  abierto: 0,
  abierto_24h: 0,
  cierra_pronto: 1,
  cerrado_ahora: 2,
  cerrado_hoy: 3,
  sin_horario: 99,
}

/**
 * 🔴 La regla que comparten los dos criterios: **el dato que falta nunca gana
 *    una ordenación, ni por arriba ni por abajo.**
 *
 *    Un negocio sin reseñas tiene `review_rating = 0` en la base, y un cero ahí
 *    no es una nota mala: es que no hay dato. Si se ordenara como un cero, al
 *    pedir «peor valorados primero» saldrían 124 negocios que a lo mejor son de
 *    los mejores candidatos. Lo mismo con «sin horario»: no es lo más cerrado
 *    que hay, es que no lo sabemos. Los dos se van al final en las dos
 *    direcciones.
 */
const SIN_DATO = Number.POSITIVE_INFINITY

function clave(f: Ordenable, campo: Campo): number {
  if (campo === 'resenas') return f.nota === null ? SIN_DATO : -f.nota
  const r = RANGO_APERTURA[f.horario.estado]
  return r === 99 ? SIN_DATO : r
}

/**
 * Ordena sin tocar el original. `sort` es estable en JavaScript moderno, así
 * que los empates conservan el orden de la cola que traían de la base.
 */
export function ordenar<T extends Ordenable>(filas: T[], orden: Orden): T[] {
  if (!orden) return filas

  return [...filas].sort((a, b) => {
    const ka = clave(a, orden.campo)
    const kb = clave(b, orden.campo)

    // Los «sin dato» al final SIEMPRE, se pida la dirección que se pida.
    if (ka === SIN_DATO && kb === SIN_DATO) return 0
    if (ka === SIN_DATO) return 1
    if (kb === SIN_DATO) return -1

    const d = orden.desc ? ka - kb : kb - ka
    if (d !== 0) return d

    // A misma nota, primero quien la tiene sobre más reseñas: un 5,0 con tres
    // opiniones dice menos que un 4,8 con doscientas.
    if (orden.campo === 'resenas') return b.nResenas - a.nResenas
    return 0
  })
}

/** Atajo para quien tiene el horario todavía en crudo. */
export function ordenable(
  nota: number | null,
  nResenas: number,
  horas: Horario | null,
): Ordenable {
  return { nota, nResenas, horario: estadoHorario(horas) }
}

/**
 * «Abiertos primero» (`?orden=abierto`) es, para Ysst, «solo los abiertos»: se
 * trabaja un oficio llamando a quien coge el teléfono AHORA. Con ese orden, las
 * flechas y «guardar y siguiente» de la ficha saltan los que no están abiertos
 * (Ysst, 9/12/2026). La lista sigue enseñándolos todos, abajo.
 */
export const soloAbiertos = (orden: Orden): boolean => orden?.campo === 'abierto' && orden.desc

/** Abierto ahora mismo (también «cierra pronto» y 24 h). */
export const estaAbierto = (h: EstadoHorario): boolean =>
  h.estado === 'abierto' || h.estado === 'cierra_pronto' || h.estado === 'abierto_24h'

/** El primero, desde `i` hacia `paso`, que cumple `vale`; null si no queda ninguno. */
export function vecino<T>(filas: T[], i: number, paso: 1 | -1, vale: (f: T) => boolean): T | null {
  for (let j = i + paso; j >= 0 && j < filas.length; j += paso) if (vale(filas[j])) return filas[j]
  return null
}
