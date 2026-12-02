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

  const negocio = await getNegocio(clave)
  if (!negocio) notFound()

  // `?nicho=` acota la cola al oficio que se está trabajando hoy y `?orden=`
  // la reordena igual que la lista, para que «el siguiente» sea siempre la
  // fila de debajo de la que acabas de pinchar.
  const [historico, puesto, investigacion, webMejorable, metricas] = await Promise.all([
    getHistorico(clave),
    // `?seccion=con-web`: las flechas recorren la lista de leads con web.
    puestoEnCola(clave, nicho ?? null, leerOrden(orden), leerSeccion(seccion)),
    getInvestigacion(clave),
    getWebMejorable(clave),
    getMetricas(clave),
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
      puesto={puesto}
      estadoInicial={estadoHorario(negocio.horario)}
      relojInicial={ahoraEnMadrid()}
    />
  )
}
