/**
 * Las dos secciones de la app: leads SIN web (el gancho de web gratis, la de
 * siempre) y leads CON web (rediseño, pitch de «te he mejorado la web»).
 * Pedido por Ysst el 25/11/2026.
 *
 * 🔴 `sin_web` sigue saliendo de la vista `cola_llamadas` (sin tocar el
 *    esquema), menos los marcados «web mejorable» (`FUENTE_SIN_WEB`).
 *    `con_web` NO tiene vista propia porque el esquema no se toca: es la misma
 *    consulta que `leads_cualificados` + `cola_llamadas`, con `sin_web = false`,
 *    escrita aquí como subconsulta. Si un día cambian los filtros de esas
 *    vistas, hay que cambiar también `FUENTE_CON_WEB`.
 *
 * ⚠️ El orden de `con_web` lleva un paso más que el SQL no puede hacer: los
 *    marcados «🌐 Web mejorable» (que viven en disco) van delante, justo
 *    después de los compromisos vencidos. Lo aplican la lista Y la cola de la
 *    ficha con `priorizarMejorables`, para que «el siguiente» siga siendo la
 *    fila de debajo.
 *
 * Sin E/S: lo importan también los componentes de cliente.
 */

export type Seccion = 'sin_web' | 'con_web'

/** `?seccion=con-web` en la URL; cualquier otra cosa es la sección de siempre. */
export const leerSeccion = (v: string | null | undefined): Seccion => (v === 'con-web' ? 'con_web' : 'sin_web')

/** El valor de `?seccion=` (null para la de siempre, que no lo lleva). */
export const seccionUrl = (s: Seccion): string | null => (s === 'con_web' ? 'con-web' : null)

/** La pantalla de la lista de cada sección. */
export const baseLista = (s: Seccion): string => (s === 'con_web' ? '/con-web' : '/llamar')

/**
 * Lista Robinson (13/12/2026). Ysst, 14/12/2026: quien ha figurado ALGUNA vez
 * no vuelve a salir nunca, aunque una consulta posterior diga que ya no figura
 * o cambie de teléfono. Además, solo sale quien tiene una consulta de su
 * teléfono actual que dice que NO figura. Los que figuran y los que nunca se
 * consultaron (p. ej. recién scrapeados) no salen en ninguna lista, ni en
 * «siguiente», ni en los contadores del menú. Una consulta de más de 30 días
 * NO lo saca (decisión de Ysst): la ficha avisa. Se consultan con
 * `scripts/robinson.ts` (docs/robinson.md); tabla y vista en la migración
 * `20261213000000_robinson.sql` (misma regla que `robinson_permite_llamar`).
 */
const ROBINSON_OK = `EXISTS (SELECT 1 FROM robinson_estado r
                     WHERE r.lead_key = q.lead_key AND r.mismo_telefono AND NOT r.figura)
     AND NOT EXISTS (SELECT 1 FROM robinson_consultas c WHERE c.lead_key = q.lead_key AND c.figura)`

const FUENTE_CON_WEB = `(
  SELECT q.*, e.etapa, e.n_intentos, e.ultima, e.proxima, e.ultimo_resultado, e.proxima_accion,
         CASE WHEN e.proxima IS NOT NULL THEN 1 WHEN e.n_intentos = 0 THEN 2 ELSE 3 END AS prioridad
    FROM leads q
    JOIN lead_estado e ON e.lead_key = q.lead_key
   WHERE q.sin_web = false
     AND q.phone_normalizado IS NOT NULL AND q.phone_normalizado <> ''
     AND (q.status IS NULL OR (q.status NOT ILIKE '%closed%' AND q.status NOT ILIKE '%cerrado%'))
     AND q.nicho IS NOT NULL
     AND NOT COALESCE(q.no_llamar, false)
     AND e.etapa NOT IN ('descartado', 'no_llamar')
     AND (e.proxima IS NULL OR e.proxima <= CURRENT_DATE)
     AND (e.n_intentos < 6 OR e.etapa NOT IN ('nuevo', 'en_cadencia'))
     AND ${ROBINSON_OK}
)`

/**
 * `sin_web` sin los marcados «🌐 Web mejorable» (Ysst, 9/12/2026): si les has
 * encontrado web, el pitch de web gratis ya no vale y no deben volver a salir
 * en la lista ni al pulsar «siguiente». Siguen en `/webs-mejorables`, y la
 * ficha abierta por enlace funciona, solo que «fuera de la cola». Quitar la
 * marca los devuelve a la cola.
 */
const FUENTE_SIN_WEB = `(
  SELECT q.* FROM cola_llamadas q
   WHERE NOT EXISTS (SELECT 1 FROM webs_mejorables w WHERE w.lead_key = q.lead_key)
     AND NOT EXISTS (SELECT 1 FROM tickets t WHERE t.lead_key = q.lead_key AND t.abierto)
     AND ${ROBINSON_OK}
)`

/** Lo que va detrás de `FROM` (ponle siempre un alias). */
export const fuenteCola = (s: Seccion): string => (s === 'con_web' ? FUENTE_CON_WEB : FUENTE_SIN_WEB)

/**
 * Orden de `con_web` sin orden de cabecera: compromisos vencidos primero (como
 * en sin web), después los marcados «web mejorable» y luego el resto, cada
 * grupo en el orden del SQL (orden estable).
 */
export function priorizarMejorables<T extends { prioridad?: number | string | null }>(
  filas: T[],
  esMejorable: (f: T) => boolean,
): T[] {
  const grupo = (f: T) => (Number(f.prioridad) === 1 ? 0 : esMejorable(f) ? 1 : 2)
  return filas
    .map((f, i) => ({ f, i, g: grupo(f) }))
    .sort((a, b) => a.g - b.g || a.i - b.i)
    .map((x) => x.f)
}
