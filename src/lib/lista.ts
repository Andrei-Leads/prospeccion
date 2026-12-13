/**
 * La pantalla de entrada: qué oficio se trabaja hoy y su lista de llamadas.
 *
 * 🔴 Solo SELECT. Igual que el resto de la app (ver la cabecera de `db.ts`).
 *
 * ⚠️ El orden es el MISMO que el de `cola.ts`, y tiene que seguir siéndolo. Si
 *    la lista ordenara distinto que las flechas ← → de la ficha, pinchar la
 *    fila 5 y pulsar «siguiente» te llevaría a un negocio que no es el 6 de la
 *    lista que acabas de mirar. Por eso el ORDER BY vive en una sola constante,
 *    `ORDEN_COLA`, importada por los dos.
 */

import { consulta } from './db'
import { ORDEN_COLA } from './cola'
import { estadoHorario, type EstadoHorario, type Horario } from './horario'
import { ordenar, type Orden } from './orden'
import type { ResumenInvestigacion } from './investigacion'
import { resumenesInvestigacion } from './investigacion-disco'
import { marcadosEntre } from './web-mejorable-disco'
import type { ResumenMetricas } from './metricas-web'
import { resumenesMetricas } from './metricas-web-disco'
import { fuenteCola, priorizarMejorables, type Seccion } from './seccion'

/**
 * Cómo se reparten los oficios en la barra lateral.
 *
 * ⚠️ Solo el corte de los residuales viene del diseño, que lo dice con todas
 *    las letras: «menos de 4 leads: no dan para una tanda». **El corte de
 *    arriba (50) es una calibración mía sobre las cuentas del 2026-08-30**, no
 *    una regla derivada de nada: con esos datos deja arriba los cinco oficios
 *    de 64 a 158 y abajo los de 5 a 38, que es como los agrupó el diseño.
 *    Las cuentas se mueven con cada oleada de scraping — si un día la lista de
 *    arriba se queda en uno o se llena de oficios flojos, este número es lo
 *    primero que hay que volver a mirar.
 */
export const MINIMO_TANDA = 50
export const MINIMO_OFICIO = 4

export type Oficio = { nicho: string; total: number }

export type Tramos = {
  /** Da para sentarse una mañana entera. */
  tanda: Oficio[]
  /** Llega para un rato, no para la jornada. */
  corta: Oficio[]
  /** Tan pocos que no son una tanda: se cuelan entre otras llamadas. */
  residuales: Oficio[]
  totalResiduales: number
  /** El oficio más grande, para escalar las barras. */
  mayor: number
  totalPendientes: number
}

export async function oficios(seccion: Seccion = 'sin_web'): Promise<Tramos> {
  const filas = await consulta<{ nicho: string; total: string }>(
    `SELECT nicho, count(*) AS total
       FROM ${fuenteCola(seccion)} c
      WHERE nicho IS NOT NULL
      GROUP BY nicho
      ORDER BY count(*) DESC, nicho`,
  )
  const todos: Oficio[] = filas.map((f) => ({ nicho: f.nicho, total: Number(f.total) }))
  const residuales = todos.filter((o) => o.total < MINIMO_OFICIO)

  return {
    tanda: todos.filter((o) => o.total >= MINIMO_TANDA),
    corta: todos.filter((o) => o.total < MINIMO_TANDA && o.total >= MINIMO_OFICIO),
    residuales,
    totalResiduales: residuales.reduce((n, o) => n + o.total, 0),
    mayor: todos[0]?.total ?? 0,
    totalPendientes: todos.reduce((n, o) => n + o.total, 0),
  }
}

/**
 * ¿Existe este oficio en la base, tenga o no leads pendientes?
 *
 * ⚠️ No vale comprobarlo contra `oficios()`: un oficio AGOTADO —todos tocados y
 *    con fecha futura— tiene cero filas en `cola_llamadas` y no aparece ahí. Si
 *    se validara así, la pantalla de «oficio agotado» sería inalcanzable, justo
 *    la que hace falta el día que terminas una tanda.
 */
export async function existeOficio(nicho: string): Promise<boolean> {
  const filas = await consulta<{ hay: number }>(
    `SELECT 1 AS hay FROM leads WHERE nicho = $1 LIMIT 1`,
    [nicho],
  )
  return filas.length > 0
}

export type FilaLista = {
  leadKey: string
  nombre: string
  ciudad: string | null
  telefono: string | null
  /** null cuando no tiene ninguna reseña: `review_rating` vale 0 y NO es un 0 real. */
  nota: number | null
  nResenas: number
  horario: EstadoHorario
  detalleHorario: string
  /** Fotos del negocio, sin las panorámicas de Street View. */
  nFotos: number
  respondeResenas: boolean
  etapa: string
  /** Último resultado (`lead_estado.ultimo_resultado`): el chip «Etapa» del rediseño v2. */
  ultimoResultado: string | null
  nIntentos: number
  /** Fecha comprometida ya formateada («4 sep»), o null. */
  compromiso: string | null
  /** true si la fecha comprometida es hoy o está vencida. */
  urge: boolean
  /** Resumen de `data/fichas/` (dueño, especialidad, ¿web?); null si no está investigado. */
  investigacion: ResumenInvestigacion | null
  /** Marcado «🌐 Web mejorable» (`data/webs-mejorables/`). */
  webMejorable: boolean
  /** Email y nota de su web (`data/metricas-web/`); null si no se ha medido. */
  metricas: ResumenMetricas | null
  /** Su web (solo en la sección «con web»; null en la de siempre). */
  web: string | null
  /** 1 = compromiso vencido. Solo para ordenar (`priorizarMejorables`); no se pinta. */
  prioridad: number | string | null
  /** Lo que se busca al teclear: nombre + dígitos del teléfono + posible dueño. */
  buscable: string
}

type FilaCruda = {
  lead_key: string
  title: string | null
  ciudad: string | null
  phone: string | null
  phone_normalizado: string | null
  review_count: number | string | null
  review_rating: number | null
  open_hours: Horario | null
  n_fotos: number | null
  responde: boolean | null
  etapa: string | null
  ultimo_resultado: string | null
  n_intentos: number | string | null
  proxima: string | null
  urge: boolean | null
  website: string | null
  prioridad: number | string | null
}

const diaMes = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Europe/Madrid',
})

/** «2026-09-04» → «4 sept». Se formatea en el servidor para que no baile con
 *  la zona horaria del navegador. */
function fecha(iso: string | null): string | null {
  if (!iso) return null
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number)
  return diaMes.format(new Date(Date.UTC(a, m - 1, d, 12))).replace('.', '')
}

export async function leadsDelOficio(
  nicho: string,
  orden: Orden = null,
  seccion: Seccion = 'sin_web',
): Promise<FilaLista[]> {
  const filas = await consulta<FilaCruda>(
    `SELECT c.lead_key, c.title,
            COALESCE(c.ciudad_real, c.ciudad) AS ciudad,
            c.phone, c.phone_normalizado, c.review_count, c.review_rating,
            c.open_hours, c.n_fotos, c.etapa, c.ultimo_resultado, c.n_intentos,
            to_char(c.proxima, 'YYYY-MM-DD') AS proxima,
            (c.proxima IS NOT NULL AND c.proxima <= current_date) AS urge,
            (jsonb_typeof(c.user_reviews) = 'array' AND EXISTS (
               SELECT 1 FROM jsonb_array_elements(c.user_reviews) rev
                WHERE COALESCE(rev->>'reply_text_original', '') <> ''
             )) AS responde,
            c.website, c.prioridad
       FROM ${fuenteCola(seccion)} c
      WHERE c.nicho = $1
      ${ORDEN_COLA}`,
    [nicho],
  )

  const [investigados, mejorables, medidas] = await Promise.all([
    resumenesInvestigacion(filas.map((f) => f.lead_key)),
    marcadosEntre(filas.map((f) => f.lead_key)),
    resumenesMetricas(filas.map((f) => f.lead_key)),
  ])

  const lista = filas.map((f) => {
    const nResenas = Number(f.review_count ?? 0)
    const investigacion = investigados.get(f.lead_key) ?? null
    return {
      leadKey: f.lead_key,
      nombre: f.title ?? '(sin nombre)',
      ciudad: f.ciudad,
      telefono: f.phone,
      // 🔴 `review_rating` es 0 para quien no tiene ninguna reseña. Eso no es
      //    una nota de cero: es «no hay dato». Se separa aquí, una sola vez,
      //    para que ninguna pantalla pueda pintar «★ 0,0» por descuido.
      nota: nResenas > 0 && f.review_rating ? f.review_rating : null,
      nResenas,
      horario: estadoHorario(f.open_hours),
      detalleHorario: '',
      // El mismo clasificador que usa la ficha, a propósito: si aquí se
      // contara distinto, las dos pantallas dirían números diferentes del
      // mismo negocio y parecería un fallo fantasma.
      nFotos: f.n_fotos ?? 0,
      respondeResenas: Boolean(f.responde),
      etapa: f.etapa ?? 'nuevo',
      ultimoResultado: f.ultimo_resultado,
      nIntentos: Number(f.n_intentos ?? 0),
      compromiso: fecha(f.proxima),
      urge: Boolean(f.urge),
      investigacion,
      webMejorable: mejorables.has(f.lead_key),
      metricas: medidas.get(f.lead_key) ?? null,
      web: seccion === 'con_web' ? f.website : null,
      prioridad: f.prioridad,
      buscable: `${f.title ?? ''} ${(f.phone_normalizado ?? f.phone ?? '').replace(/\D/g, '')} ${investigacion?.dueno ?? ''} ${medidas.get(f.lead_key)?.email ?? ''}`.toLowerCase(),
    }
  })

  // El mismo `ordenar` que usa la cola de la ficha, para que pinchar la fila 5
  // y pulsar «siguiente» lleve al 6 de lo que estás mirando. En «con web», sin
  // orden de cabecera, los marcados «web mejorable» van delante (igual en `cola.ts`).
  const ordenada =
    !orden && seccion === 'con_web' ? priorizarMejorables(lista, (f) => f.webMejorable) : ordenar(lista, orden)
  return ordenada
}

export type CitaPendiente = { fecha: string; nombre: string; etapa: string; resultado: string | null; dia: string }

/**
 * Los leads del oficio que HOY no se pueden llamar porque tienen una fecha
 * comprometida en el futuro. Es lo que se enseña cuando la lista sale vacía:
 * «no es que no haya nadie, es que vuelven tal día».
 *
 * ⚠️ NO sale de `cola_llamadas`: esa vista los excluye por construcción
 *    (`proxima IS NULL OR proxima <= current_date`). Hay que ir a `leads` con
 *    `lead_estado`. Si alguien «simplifica» esto para que use `cola_llamadas`,
 *    la agenda se quedará vacía siempre y sin dar ningún error.
 */
export async function vuelvenALaCola(nicho: string, seccion: Seccion = 'sin_web'): Promise<CitaPendiente[]> {
  const filas = await consulta<{ proxima: string; title: string | null; etapa: string | null; ultimo_resultado: string | null }>(
    `SELECT to_char(e.proxima, 'YYYY-MM-DD') AS proxima, l.title, e.etapa, e.ultimo_resultado
       FROM leads l
       JOIN lead_estado e ON e.lead_key = l.lead_key
      WHERE l.nicho = $1
        AND ${seccion === 'con_web' ? 'l.sin_web = false' : 'l.sin_web'}
        AND e.proxima > current_date
        AND e.etapa NOT IN ('descartado', 'no_llamar')
      ORDER BY e.proxima, l.title
      LIMIT 8`,
    [nicho],
  )
  return filas.map((f) => ({
    fecha: fecha(f.proxima) ?? '—',
    nombre: f.title ?? '(sin nombre)',
    etapa: f.etapa ?? 'nuevo',
    resultado: f.ultimo_resultado,
    dia: f.proxima,
  }))
}

/** Toques registrados hoy, en hora de Madrid. El contador de la barra. */
export async function toquesDeHoy(): Promise<number> {
  const filas = await consulta<{ n: string }>(
    `SELECT count(*) AS n FROM interacciones
      WHERE (fecha AT TIME ZONE 'Europe/Madrid')::date
          = (now() AT TIME ZONE 'Europe/Madrid')::date`,
  )
  return Number(filas[0]?.n ?? 0)
}
