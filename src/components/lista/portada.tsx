/**
 * La portada de una sección (sin web en `/`, con web en `/con-web`): elegir el
 * oficio del día y ver su lista de llamadas. Componente de servidor compartido
 * por las dos páginas, para que no se separen con el tiempo.
 *
 * `?nicho=` es el estado de la pantalla y viaja también a la ficha, para que
 * las flechas ← → se muevan dentro del oficio elegido (y de la sección).
 */

import { ListaLlamadas } from './lista'
import { existeOficio, leadsDelOficio, oficios, toquesDeHoy, vuelvenALaCola } from '@/lib/lista'
import { escribirOrden, leerOrden } from '@/lib/orden'
import type { Seccion } from '@/lib/seccion'

const RELOJ = new Intl.DateTimeFormat('es-ES', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Madrid',
})

/** «lun, 31 ago, 10:20» → «lun 31 ago · 10:20», como lo pinta el diseño. */
function ahoraEnMadrid(): string {
  const p = RELOJ.formatToParts(new Date())
  const v = (t: Intl.DateTimeFormatPartTypes) => p.find((x) => x.type === t)?.value ?? ''
  return `${v('weekday').replace('.', '')} ${v('day')} ${v('month').replace('.', '')} · ${v('hour')}:${v('minute')}`
}

export async function Portada({
  seccion,
  nicho,
  orden: ordenCrudo,
}: {
  seccion: Seccion
  nicho?: string
  orden?: string
}) {
  const elegido = nicho?.trim() || null
  const orden = leerOrden(ordenCrudo)

  // Los totales de las DOS secciones: los enseñan los botones del sidebar.
  const otra: Seccion = seccion === 'con_web' ? 'sin_web' : 'con_web'
  const [tramos, tramosOtra, toquesHoy] = await Promise.all([oficios(seccion), oficios(otra), toquesDeHoy()])

  // Se valida contra `leads`, no contra la cola: un oficio agotado tiene cero
  // pendientes y no sale en `tramos`, pero su pantalla es precisamente la que
  // hace falta el día que terminas la tanda. Un nicho inventado en la URL sí
  // cae a «sin elegir», en vez de enseñar un vacío sin explicación.
  const existe = elegido !== null && (await existeOficio(elegido))

  const filas = existe ? await leadsDelOficio(elegido, orden, seccion) : []
  // La agenda solo se consulta cuando hace falta: es la única consulta de la
  // pantalla que no sale de la cola.
  const agenda = existe && filas.length === 0 ? await vuelvenALaCola(elegido, seccion) : []

  const totales = {
    sin_web: seccion === 'sin_web' ? tramos.totalPendientes : tramosOtra.totalPendientes,
    con_web: seccion === 'con_web' ? tramos.totalPendientes : tramosOtra.totalPendientes,
  }

  return (
    <ListaLlamadas
      seccion={seccion}
      totales={totales}
      tramos={tramos}
      nicho={existe ? elegido : null}
      filas={filas}
      agenda={agenda}
      orden={orden}
      ordenUrl={escribirOrden(orden)}
      toquesHoy={toquesHoy}
      ahora={ahoraEnMadrid()}
    />
  )
}
