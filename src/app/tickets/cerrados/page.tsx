/**
 * Tickets cerrados: clientes, descartados y no interesados, el más reciente
 * primero. Nunca se borran ni se reabren; esta es su única pantalla.
 * `?tipo=cliente|descartado|no_interesado` filtra (enlaces, sin JS).
 */

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { CabeceraTickets } from '@/components/tickets/cabecera'
import { dominio, fechaCorta, TONO_ETAPA } from '@/components/tickets/comun'
import { ETAPAS_CERRADAS, INFO_ETAPA, type EtapaCerrada } from '@/lib/tickets'
import { listarCerrados } from '@/lib/tickets-db'
import { hayUsuario } from '@/lib/supabase/servidor'
import { cn } from '@/lib/utils'

export const dynamic = 'force-dynamic'

export const metadata = { title: 'Tickets cerrados · Prospección' }

const esCerrada = (v: unknown): v is EtapaCerrada => typeof v === 'string' && (ETAPAS_CERRADAS as readonly string[]).includes(v)

export default async function PaginaCerrados({ searchParams }: { searchParams: Promise<{ tipo?: string }> }) {
  if (!(await hayUsuario())) redirect('/login')
  const { tipo } = await searchParams
  const filtro = esCerrada(tipo) ? tipo : null
  const todos = await listarCerrados()
  const filas = filtro ? todos.filter((t) => t.etapa === filtro) : todos

  const opciones: { valor: EtapaCerrada | null; texto: string; n: number }[] = [
    { valor: null, texto: 'Todos', n: todos.length },
    ...ETAPAS_CERRADAS.map((e) => ({ valor: e, texto: INFO_ETAPA[e].etiqueta, n: todos.filter((t) => t.etapa === e).length })),
  ]

  return (
    <main className="min-h-dvh bg-lienzo pb-[calc(env(safe-area-inset-bottom)+2.5rem)] text-tinta">
      <CabeceraTickets volver={{ href: '/con-web', texto: 'Con web' }} activa="cerrados" />

      <div className="mx-auto flex max-w-[960px] flex-col gap-4 px-4 pt-5 sm:px-6">
        <div className="flex flex-col gap-1">
          <h1 className="m-0 text-[24px] font-bold tracking-[-.015em]">Tickets cerrados</h1>
          <p className="m-0 text-[13.5px] text-pretty text-tenue-2">
            Definitivos: no se reabren. Descartados y no interesados quedan en «no llamar».
          </p>
        </div>

        <nav aria-label="Filtrar por tipo" className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]">
          {opciones.map((o) => {
            const activa = o.valor === filtro
            return (
              <Link
                key={o.texto}
                href={o.valor ? `/tickets/cerrados?tipo=${o.valor}` : '/tickets/cerrados'}
                aria-current={activa ? 'page' : undefined}
                scroll={false}
                className={cn(
                  'flex h-8 flex-none items-center gap-1.5 rounded-full border px-3 text-[13px] whitespace-nowrap no-underline',
                  activa ? 'border-tinta bg-tinta font-semibold text-sobre-tinta' : 'border-borde-fuerte text-tenue hover:text-tinta',
                )}
              >
                {o.texto}
                <span className={`font-mono text-[11.5px] ${activa ? '' : 'text-apagado'}`}>{o.n}</span>
              </Link>
            )
          })}
        </nav>

        {filas.length === 0 ? (
          <p className="m-0 rounded-[8px] border border-borde-suave bg-card px-4 py-8 text-center text-[13.5px] text-tenue-2">
            {filtro ? `Ningún ticket cerrado como «${INFO_ETAPA[filtro].etiqueta}».` : 'Ningún ticket cerrado todavía.'}
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col divide-y divide-borde-fila overflow-hidden rounded-[8px] border border-borde-suave bg-card p-0">
            {filas.map((t) => {
              const motivo = t.motivoCierre && t.motivoCierre !== t.etapa ? t.motivoCierre : null
              return (
                <li key={t.id}>
                  <Link
                    href={`/tickets/${t.id}`}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 px-4 py-3 no-underline hover:bg-panel sm:grid-cols-[minmax(0,1fr)_120px_92px]"
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-[14.5px] font-semibold text-tinta">{t.lead.title ?? t.leadKey}</span>
                      <span className="truncate text-[12.5px] text-tenue-2">
                        {[t.lead.ciudad, t.lead.nicho, dominio(t.lead.website)].filter(Boolean).join(' · ')}
                      </span>
                      {motivo && <span className="mt-0.5 text-[13px] text-pretty text-tenue">{motivo}</span>}
                    </div>
                    <span
                      className={cn(
                        'justify-self-end rounded-[4px] border px-2 py-0.5 text-[12px] whitespace-nowrap sm:justify-self-start',
                        TONO_ETAPA[t.etapa],
                      )}
                    >
                      {INFO_ETAPA[t.etapa].etiqueta}
                    </span>
                    <span className="col-start-2 justify-self-end font-mono text-[12px] text-apagado sm:col-start-3 sm:row-start-1 sm:pt-0.5">
                      {t.cerradoAt ? fechaCorta(t.cerradoAt) : '—'}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </main>
  )
}
