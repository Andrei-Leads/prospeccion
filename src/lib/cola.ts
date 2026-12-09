/**
 * La cola de llamadas: qué lead toca, cuál va antes y cuál después.
 *
 * Se apoya en la vista `cola_llamadas` que ya existe (675 leads ahora mismo).
 *
 * ⚠️ Dos decisiones que evitan dos fallos concretos:
 *
 * 1. El orden vive en `ORDEN_COLA` y lo comparten esta cola y la lista de
 *    `lista.ts`. **Tienen que ser el mismo.** Si la lista ordenara distinto,
 *    pinchar la fila 5 y pulsar «siguiente» te llevaría a un negocio que no es
 *    el 6 de la lista que acabas de mirar.
 *
 *    Primero el compromiso (`prioridad`: vencidos, luego nuevos), después la
 *    nota — es el orden que ya pretendía `leads_cualificados` — y al final
 *    `lead_key`. **El desempate por `lead_key` no es decorativo:** el orden
 *    interno de una vista NO está garantizado por SQL y `prioridad` empata en
 *    cientos de filas; sin él, «el siguiente» podría cambiar entre dos cargas
 *    de la misma página.
 *
 * 2. El anterior y el siguiente se resuelven AQUÍ, al cargar la ficha, y viajan
 *    como enlaces ya hechos. Registrar un toque cambia la etapa y la próxima
 *    fecha del lead, así que puede recolocarlo en la cola o sacarlo de la vista
 *    entera; si la navegación se recalculara sobre la marcha, el orden daría un
 *    salto justo después de guardar.
 *
 * 3. Todo acepta un `nicho` opcional, y cuando viene, la cola es SOLO ese nicho.
 *    Es lo que hace útil elegir «hoy fontanería»: sin esto, el → después de
 *    guardar te llevaría a un carpintero y el filtro no serviría de nada.
 *
 *    ⚠️ La cola se recalcula en cada carga, no se congela. Al guardar, el lead
 *    sale de `cola_llamadas` y los índices se desplazan uno, así que el contador
 *    «43 / 118» salta números. Es cosmético y se acepta: el orden es
 *    determinista, así que el siguiente sigue siendo un lead del nicho sin
 *    tocar. Congelar la lista en la URL costaría más y no arregla nada real.
 */

import { consulta } from './db'
import { escribirOrden, estaAbierto, ordenable, ordenar, soloAbiertos, vecino, type Orden } from './orden'
import { estadoHorario, type Horario } from './horario'
import { fuenteCola, priorizarMejorables, seccionUrl, type Seccion } from './seccion'
import { marcadosEntre } from './web-mejorable-disco'

/**
 * El orden de la cola, en un solo sitio. Lo importa `lista.ts`: las flechas de
 * la ficha y las filas de la lista tienen que recorrer la misma secuencia.
 */
export const ORDEN_COLA =
  'ORDER BY prioridad, puntuacion DESC NULLS LAST, review_count DESC NULLS LAST, lead_key'

export type PuestoEnCola = {
  indice: number
  total: number
  anterior: string | null
  siguiente: string | null
  /** "Alcalá de Henares · fontanería", como en la cabecera del diseño. */
  contexto: string | null
  /** El nicho que se está trabajando, o null si es la cola entera. */
  nicho: string | null
  /** El orden pedido, en su forma de URL, para que los enlaces lo conserven. */
  orden: string | null
  /** `?seccion=` de la URL (null = sin web, la de siempre). */
  seccion: string | null
}

type FilaCola = {
  lead_key: string
  ciudad: string | null
  nicho: string | null
  // Solo para poder reordenar igual que la lista. No se pintan.
  review_rating: number | null
  review_count: number | string | null
  open_hours: Horario | null
  prioridad: number | string | null
}

async function leerCola(nicho?: string | null, orden: Orden = null, seccion: Seccion = 'sin_web'): Promise<FilaCola[]> {
  const filtrar = Boolean(nicho)
  const filas = await consulta<FilaCola>(
    `SELECT lead_key, COALESCE(ciudad_real, ciudad) AS ciudad, nicho,
            review_rating, review_count, open_hours, prioridad
       FROM ${fuenteCola(seccion)} c
      ${filtrar ? 'WHERE nicho = $1' : ''}
      ${ORDEN_COLA}`,
    filtrar ? [nicho] : [],
  )
  if (!orden) {
    if (seccion !== 'con_web') return filas
    // El mismo paso que `leadsDelOficio`: marcados «web mejorable» delante.
    const marcados = await marcadosEntre(filas.map((f) => f.lead_key))
    return priorizarMejorables(filas, (f) => marcados.has(f.lead_key))
  }

  // 🔴 La misma reordenación que hace la lista, con el mismo módulo. Si aquí se
  //    ordenara de otra forma, «el siguiente» dejaría de ser la fila de debajo.
  return ordenar(
    filas.map((f) => ({
      ...f,
      ...ordenable(
        Number(f.review_count ?? 0) > 0 && f.review_rating ? f.review_rating : null,
        Number(f.review_count ?? 0),
        f.open_hours,
      ),
    })),
    orden,
  )
}

export async function puestoEnCola(
  leadKey: string,
  nicho?: string | null,
  orden: Orden = null,
  seccion: Seccion = 'sin_web',
): Promise<PuestoEnCola> {
  const cola = await leerCola(nicho, orden, seccion)
  const i = cola.findIndex((f) => f.lead_key === leadKey)

  // Un lead puede verse fuera de la cola: descartado, ya cerrado, abierto por
  // enlace directo, o de otro nicho distinto al que se está trabajando. La
  // ficha tiene que seguir funcionando, solo sin navegación.
  if (i === -1) {
    return {
      indice: 0,
      total: cola.length,
      anterior: null,
      siguiente: null,
      contexto: null,
      nicho: nicho ?? null,
      orden: escribirOrden(orden),
      seccion: seccionUrl(seccion),
    }
  }

  const f = cola[i]
  // Con «abiertos primero», las flechas saltan a quien está abierto ahora mismo
  // (ver `soloAbiertos`). Sin ese orden, el vecino de siempre.
  const ahora = new Date()
  const vale = soloAbiertos(orden) ? (g: FilaCola) => estaAbierto(estadoHorario(g.open_hours, ahora)) : () => true
  return {
    indice: i + 1,
    total: cola.length,
    anterior: vecino(cola, i, -1, vale)?.lead_key ?? null,
    siguiente: vecino(cola, i, 1, vale)?.lead_key ?? null,
    contexto: [f.ciudad, f.nicho].filter(Boolean).join(' · ') || null,
    nicho: nicho ?? null,
    orden: escribirOrden(orden),
    seccion: seccionUrl(seccion),
  }
}

/** El primero de la cola, para la portada. */
export async function primeroDeLaCola(nicho?: string | null): Promise<string | null> {
  const filtrar = Boolean(nicho)
  const filas = await consulta<{ lead_key: string }>(
    `SELECT lead_key FROM ${fuenteCola('sin_web')} c
      ${filtrar ? 'WHERE nicho = $1' : ''}
      ${ORDEN_COLA} LIMIT 1`,
    filtrar ? [nicho] : [],
  )
  return filas[0]?.lead_key ?? null
}
