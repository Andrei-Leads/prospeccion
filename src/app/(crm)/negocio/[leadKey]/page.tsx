import { redirect, notFound } from 'next/navigation'
import { Ficha } from '@/components/ficha/ficha'
import { getHistorico, getNegocio } from '@/lib/negocio'
import { puestoEnCola } from '@/lib/cola'
import { leerOrden } from '@/lib/orden'
import { leerSeccion } from '@/lib/seccion'
import { ahoraEnMadrid, estadoHorario } from '@/lib/horario'
// La investigación previa se lee del disco (`data/fichas/`), no de la base.
import { getInvestigacion } from '@/lib/investigacion-disco'
// La marca «🌐 Web mejorable», también en disco (`data/webs-mejorables/`).
import { getWebMejorable } from '@/lib/web-mejorable-disco'
// Velocidad, PageSpeed, emails y captura de su web (`data/metricas-web/`).
import { getMetricas } from '@/lib/metricas-web-disco'
import { hayUsuario } from '@/lib/supabase/servidor'
// Su ticket del kanban (solo leads con web): para el botón «Nuevo ticket».
import { situacionTicketDeLead } from '@/lib/tickets-db'
// Ficha v2 (12/12/2026): ticket de cualquier embudo, brief y línea de tiempo.
import { briefDeLead, lineaDeTiempo, ticketDeLead } from '@/lib/ficha-v2'
// Su cliente en «Clientes» (fase 4): el chip junto al nombre. Nunca falla.
import { clienteDeLead } from '@/lib/clientes/crm'

export const dynamic = 'force-dynamic'

export default async function PaginaNegocio({
  params,
  searchParams,
}: {
  params: Promise<{ leadKey: string }>
  searchParams: Promise<{ nicho?: string; orden?: string; seccion?: string }>
}) {
  if (!(await hayUsuario())) redirect('/login')
  const [{ leadKey }, { nicho, orden, seccion }] = await Promise.all([params, searchParams])
  const clave = decodeURIComponent(leadKey)

  // La ficha y lo que no depende de ella salen a la vez (3/12/2026): antes la
  // ficha iba sola delante y se pagaba un viaje más a la base en cada apertura.
  const deLaCola = Promise.all([
    getHistorico(clave),
    // `?seccion=con-web`: las flechas recorren la lista de leads con web.
    puestoEnCola(clave, nicho ?? null, leerOrden(orden), leerSeccion(seccion)),
    getInvestigacion(clave),
    getWebMejorable(clave),
    getMetricas(clave),
    ticketDeLead(clave),
    briefDeLead(clave),
    lineaDeTiempo(clave),
    clienteDeLead(clave),
  ])
  // Si el lead no existe, el resto no se espera (y sus fallos no importan).
  deLaCola.catch(() => {})
  // El ticket también arranca ya; solo se usa si el lead tiene web (abajo).
  const ticketPedido = situacionTicketDeLead(clave).catch((e: unknown) => {
    console.error('[negocio] ticket del lead:', e)
    return null
  })
  const negocio = await getNegocio(clave)
  if (!negocio) notFound()

  // Kanban de tickets: solo para leads con web, y aislado. Si las tablas de
  // tickets no existen todavía (migración 0002 sin aplicar) o la consulta
  // falla, la ficha sale igual, sin el botón: la cola de llamadas no depende
  // del tablero.
  const sinTicket = { ticket: null, puedeCrear: false, noLlamar: negocio.noLlamar }
  const conWeb = negocio.tieneWeb && Boolean(negocio.web?.trim())
  const ticketDelLead = conWeb ? ticketPedido.then((t) => t ?? sinTicket) : Promise.resolve(sinTicket)

  // `?nicho=` acota la cola al oficio que se está trabajando hoy y `?orden=`
  // la reordena igual que la lista, para que «el siguiente» sea siempre la
  // fila de debajo de la que acabas de pinchar.
  const [[historico, puesto, investigacion, webMejorable, metricas, ticketLead, brief, tiempo, cliente], ticket] = await Promise.all([
    deLaCola,
    ticketDelLead,
  ])

  // El estado de apertura se calcula aquí para el primer pintado y se vuelve a
  // calcular en el cliente cada medio minuto. Pasarlo como valor inicial evita
  // que el HTML del servidor y el del cliente difieran en la hidratación.
  return (
    // `key`: una Ficha nueva por lead, para que la pestaña, el puesto en la cola
    // y los datos crudos no se arrastren de un negocio al siguiente.
    <Ficha
      key={negocio.leadKey}
      negocio={negocio}
      historico={historico}
      investigacion={investigacion}
      webMejorable={webMejorable}
      metricas={metricas}
      ticket={ticket}
      ticketLead={ticketLead}
      brief={brief}
      eventos={tiempo.eventos}
      quedaste={tiempo.quedaste}
      puesto={puesto}
      estadoInicial={estadoHorario(negocio.horario)}
      relojInicial={ahoraEnMadrid()}
      cliente={cliente}
    />
  )
}
