/**
 * «🌐 Webs a mejorar»: todos los negocios marcados en la ficha como web
 * mejorable, para el pitch de «te he mejorado la web». La marca sale del disco
 * (`data/webs-mejorables/`); de la base solo se leen nombre, teléfono, oficio y
 * etapa (SELECT).
 *
 * No sale de `cola_llamadas` a propósito: un lead con fecha futura o
 * descartado desaparece de la cola, pero la marca sigue valiendo.
 */

import Link from 'next/link'
import { consulta } from '@/lib/db'
import { MOTIVOS } from '@/lib/web-mejorable'
import { listarWebsMejorables } from '@/lib/web-mejorable-disco'
import { baseLista, leerSeccion } from '@/lib/seccion'
import { hayUsuario } from '@/lib/supabase/servidor'
import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

const MONO = 'font-mono'

export default async function WebsMejorables({
  searchParams,
}: {
  /** `?desde=con-web`: «← Lista» vuelve a la sección de la que vienes. */
  searchParams: Promise<{ desde?: string }>
}) {
  if (!(await hayUsuario())) redirect('/login')
  const { desde } = await searchParams
  const marcas = await listarWebsMejorables()
  const datos = marcas.length
    ? await consulta<{
        lead_key: string
        title: string | null
        phone: string | null
        nicho: string | null
        etapa: string | null
        sin_web: boolean | null
      }>(
        `SELECT l.lead_key, l.title, l.phone, l.nicho, e.etapa, l.sin_web
           FROM leads l
           LEFT JOIN lead_estado e ON e.lead_key = l.lead_key
          WHERE l.lead_key = ANY($1)`,
        [marcas.map((m) => m.leadKey)],
      )
    : []
  const porClave = new Map(datos.map((d) => [d.lead_key, d]))

  return (
    <main className="flex min-h-screen flex-col items-center bg-lienzo px-[22px] pt-[22px] pb-10">
      <div className="flex w-[1200px] flex-col overflow-hidden border border-border bg-card">
        <header className="flex h-14 flex-none items-center gap-4 border-b border-borde-suave bg-barra px-5">
          <Link href={baseLista(leerSeccion(desde))} className="text-[13px] text-tenue-2 no-underline hover:text-tinta">
            ← Lista
          </Link>
          <h1 className="m-0 text-[20px] font-bold tracking-[-.01em]">🌐 Webs a mejorar</h1>
          <span className={`${MONO} text-sm text-tenue`}>{marcas.length}</span>
        </header>

        {marcas.length === 0 ? (
          <div className="px-5 py-12 text-center text-[14px] text-tenue">
            Aún no hay ninguna. Márcalas desde la ficha con «🌐 Marcar web mejorable».
          </div>
        ) : (
          marcas.map(({ leadKey, marca }) => {
            const d = porClave.get(leadKey)
            return (
              <Link
                key={leadKey}
                // Un lead con web abre su ficha dentro de la sección «con web»,
                // para que las flechas y «← Lista» no te saquen a la otra.
                href={`/negocio/${encodeURIComponent(leadKey)}${
                  d?.sin_web === false && d.nicho
                    ? `?nicho=${encodeURIComponent(d.nicho)}&seccion=con-web`
                    : d?.nicho
                      ? `?nicho=${encodeURIComponent(d.nicho)}`
                      : ''
                }`}
                className="flex items-center gap-4 border-b border-borde-fila px-5 py-3 no-underline hover:bg-[#201f1c]"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
                  <span className="truncate text-[15px] font-semibold text-tinta">{d?.title ?? leadKey}</span>
                  <span className="truncate text-[13px] text-tinta-2">
                    <span className="text-[#8fb6e0]">{MOTIVOS[marca.motivo]}</span>
                    {marca.nota && <span className="text-tenue"> · {marca.nota}</span>}
                  </span>
                </div>
                <span className={`${MONO} w-[220px] flex-none truncate text-[12.5px] text-tenue-2`}>
                  {marca.url?.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') ?? '—'}
                </span>
                <span className={`${MONO} w-[120px] flex-none text-sm text-tinta-2`}>{d?.phone ?? '—'}</span>
                <span className={`${MONO} w-[150px] flex-none truncate text-[12px] text-tenue-2`}>{d?.nicho ?? '—'}</span>
                <span className={`${MONO} w-[110px] flex-none text-[11.5px] text-tenue`}>
                  {(d?.etapa ?? 'nuevo').replace(/_/g, ' ')}
                </span>
                <span className={`${MONO} w-[84px] flex-none text-right text-[12px] text-apagado`}>{marca.fecha}</span>
              </Link>
            )
          })
        )}
      </div>
    </main>
  )
}
