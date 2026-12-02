'use client'

/**
 * El tablero: una columna por etapa abierta, en el orden de `COLUMNAS`. Las
 * tarjetas no se arrastran: cada movimiento tiene sus reglas (versión,
 * confirmación de los cierres) y se hace desde el detalle del ticket.
 *
 * Móvil primero: las columnas se deslizan en horizontal con imán (una por
 * pantalla) y la fila de etapas de arriba salta a cada una con su recuento.
 *
 * Aviso de «Llamar»: los tickets que el sistema pasó a «Llamar» y aún no se
 * han visto (`aviso_visto = false`) salen en un aviso arriba y cuentan en la
 * insignia de la columna. Se dan por vistos con «Entendido» o al abrir el
 * ticket.
 */

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { PhoneIcon } from 'lucide-react'
import {
  COLUMNAS,
  DIAS_LABORABLES_ESPERA,
  diaLlamar,
  diaMadrid,
  ETIQUETA_TAREA,
  etiquetaActor,
  INFO_ETAPA,
  type EtapaAbierta,
  type FilaTablero,
} from '@/lib/tickets'
import { CabeceraTickets } from './cabecera'
import { avisarError, diaConSemana, diasDesde, dominio, postApi } from './comun'
import { cn } from '@/lib/utils'

const MONO = 'font-mono'

export function Tablero({ tickets, movidos, ahora }: { tickets: FilaTablero[]; movidos: number; ahora: string }) {
  const router = useRouter()
  const [cerrandoAviso, setCerrandoAviso] = useState(false)

  const porEtapa = new Map<EtapaAbierta, FilaTablero[]>(COLUMNAS.map((c) => [c.etapa, []]))
  for (const t of tickets) porEtapa.get(t.etapa as EtapaAbierta)?.push(t)
  const sinVer = tickets.filter((t) => t.etapa === 'llamar' && !t.avisoVisto)

  async function entendido() {
    setCerrandoAviso(true)
    const res = await Promise.all(sinVer.map((t) => postApi(`/api/tickets/${t.id}/aviso-visto`)))
    setCerrandoAviso(false)
    const fallo = res.find((r) => !r.ok)
    if (fallo && !fallo.ok) avisarError(fallo, () => router.refresh())
    router.refresh()
  }

  function irAColumna(etapa: EtapaAbierta) {
    const reducido = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document
      .getElementById(`col-${etapa}`)
      ?.scrollIntoView({ behavior: reducido ? 'auto' : 'smooth', inline: 'start', block: 'nearest' })
  }

  return (
    <main className="min-h-dvh bg-lienzo pb-[env(safe-area-inset-bottom)] text-tinta">
      <CabeceraTickets volver={{ href: '/con-web', texto: 'Con web' }} activa="tablero">
        <span className={`${MONO} hidden text-[12px] text-tenue-2 sm:inline`}>
          {tickets.length} {tickets.length === 1 ? 'abierto' : 'abiertos'}
        </span>
      </CabeceraTickets>

      <div className="mx-auto max-w-[1800px]">
        {sinVer.length > 0 && (
          <section
            role="status"
            aria-label="Tickets que pasaron a Llamar"
            className="mx-3 mt-3 rounded-[8px] border border-naranja-halo bg-naranja-fondo px-4 py-3 sm:mx-5"
          >
            <div className="flex flex-wrap items-start gap-x-4 gap-y-2.5">
              <PhoneIcon aria-hidden className="mt-0.5 size-4 flex-none text-naranja" />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="m-0 text-[14.5px] font-semibold text-naranja-tinta">
                  {sinVer.length === 1
                    ? '1 ticket pasó a «Llamar»'
                    : `${sinVer.length} tickets pasaron a «Llamar»`}
                  {movidos > 0 && <span className="font-normal text-naranja-sub"> · {movidos} ahora mismo</span>}
                </p>
                <p className="m-0 text-[13px] text-pretty text-naranja-sub">
                  El email lleva {DIAS_LABORABLES_ESPERA} días laborables sin respuesta. Toca llamar:{' '}
                  {sinVer.map((t, i) => (
                    <span key={t.id}>
                      {i > 0 && ', '}
                      <Link href={`/tickets/${t.id}`} className="font-medium text-naranja-tinta underline-offset-2 hover:underline">
                        {t.lead.title ?? t.leadKey}
                      </Link>
                    </span>
                  ))}
                  .
                </p>
              </div>
              <button
                type="button"
                onClick={entendido}
                disabled={cerrandoAviso}
                className="h-9 flex-none cursor-pointer rounded-[6px] border border-naranja-halo bg-black/25 px-3 text-[13px] font-medium text-naranja-tinta transition-[background-color,transform] hover:bg-black/40 active:scale-[.97] disabled:opacity-60"
              >
                {cerrandoAviso ? 'Guardando…' : 'Entendido'}
              </button>
            </div>
          </section>
        )}

        {/* Salto a cada columna, con su recuento. En escritorio también ayuda:
            las 8 columnas no caben a la vez. */}
        <nav
          aria-label="Etapas"
          className="flex gap-1.5 overflow-x-auto px-3 pt-3 pb-2 [scrollbar-width:none] sm:px-5 [&::-webkit-scrollbar]:hidden"
        >
          {COLUMNAS.map((c) => {
            const n = porEtapa.get(c.etapa)!.length
            const avisos = c.etapa === 'llamar' ? sinVer.length : 0
            return (
              <button
                key={c.etapa}
                type="button"
                onClick={() => irAColumna(c.etapa)}
                className={cn(
                  'flex h-8 flex-none cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[12.5px] whitespace-nowrap transition-colors',
                  n > 0 ? 'border-borde-fuerte text-tinta-2 hover:border-tenue-2' : 'border-borde-suave text-apagado hover:text-tenue',
                )}
              >
                {c.etiqueta}
                <span className={`${MONO} text-[11.5px] ${n > 0 ? 'text-tenue' : 'text-fantasma'}`}>{n}</span>
                {avisos > 0 && <Insignia n={avisos} />}
              </button>
            )
          })}
        </nav>

        <div className="flex snap-x snap-mandatory scroll-px-3 gap-3 overflow-x-auto px-3 pt-1 pb-8 sm:scroll-px-5 sm:px-5">
          {COLUMNAS.map((c) => (
            <Columna
              key={c.etapa}
              etapa={c.etapa}
              filas={porEtapa.get(c.etapa)!}
              avisos={c.etapa === 'llamar' ? sinVer.length : 0}
              ahora={ahora}
            />
          ))}
        </div>

        {tickets.length === 0 && (
          <p className="mx-auto -mt-4 max-w-md px-5 pb-10 text-center text-[13.5px] text-pretty text-tenue-2">
            Ningún ticket abierto. Se crean con «Nuevo ticket» en la ficha de un lead con web.{' '}
            <Link href="/con-web" className="text-enlace underline-offset-2 hover:underline">
              Ir a la lista con web
            </Link>
          </p>
        )}
      </div>
    </main>
  )
}

function Insignia({ n }: { n: number }) {
  return (
    <span
      aria-label={`${n} sin ver`}
      className={`${MONO} inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-naranja px-1 text-[11px] font-semibold text-[#131312]`}
    >
      {n}
    </span>
  )
}

function Columna({
  etapa,
  filas,
  avisos,
  ahora,
}: {
  etapa: EtapaAbierta
  filas: FilaTablero[]
  avisos: number
  ahora: string
}) {
  const info = INFO_ETAPA[etapa]
  return (
    <section
      id={`col-${etapa}`}
      aria-labelledby={`tit-${etapa}`}
      className="flex w-[calc(100vw-2.5rem)] max-w-[320px] flex-none snap-start flex-col rounded-[8px] border border-borde-suave bg-card sm:w-[264px]"
    >
      <header className="flex flex-col gap-1 border-b border-borde-suave px-3 pt-2.5 pb-2.5">
        <div className="flex items-center gap-2">
          <h2 id={`tit-${etapa}`} className="m-0 text-[14px] font-semibold tracking-[-.005em]">
            {info.etiqueta}
          </h2>
          <span className={`${MONO} text-[12px] text-tenue-2`}>{filas.length}</span>
          {avisos > 0 && <Insignia n={avisos} />}
        </div>
        <p className="m-0 text-[12px] leading-snug text-pretty text-apagado">{info.ayuda}</p>
      </header>

      <ol className="m-0 flex list-none flex-col gap-2 p-2">
        {filas.map((f) => (
          <li key={f.id}>
            <Tarjeta f={f} ahora={ahora} />
          </li>
        ))}
        {filas.length === 0 && <li className="px-1.5 py-3 text-[12.5px] text-fantasma">Vacía</li>}
      </ol>
    </section>
  )
}

/** Estado de la tarea de Claude, solo cuando dice algo que no dice la columna. */
function estadoTarea(f: FilaTablero): { texto: string; tono: 'error' | 'trabajo' | 'espera' } | null {
  const t = f.tarea
  if (!t) return null
  if (t.estado === 'error') return { texto: `Error: ${ETIQUETA_TAREA[t.tipo].toLowerCase()}`, tono: 'error' }
  if (t.estado === 'en_curso') return { texto: `Claude: ${ETIQUETA_TAREA[t.tipo].toLowerCase()}`, tono: 'trabajo' }
  if (t.estado === 'pendiente') return { texto: `Sin empezar: ${ETIQUETA_TAREA[t.tipo].toLowerCase()}`, tono: 'espera' }
  return null
}

const TONO_TAREA = {
  error: 'border-peligro-borde bg-rojo-fondo text-rojo-tinta',
  trabajo: 'border-azul-borde bg-azul-fondo text-enlace',
  espera: 'border-borde-suave text-tenue-2',
} as const

function Tarjeta({ f, ahora }: { f: FilaTablero; ahora: string }) {
  const nuevoAviso = f.etapa === 'llamar' && !f.avisoVisto
  const web = dominio(f.lead.website)
  const desde = f.ultimoEvento?.fecha ?? f.actualizadoAt
  const tarea = estadoTarea(f)
  const llamarEl =
    f.etapa === 'email_enviado' && f.emailEnviadoAt ? diaConSemana(diaLlamar(diaMadrid(f.emailEnviadoAt))) : null

  return (
    <Link
      href={`/tickets/${f.id}`}
      className={cn(
        'group flex flex-col gap-1.5 rounded-[6px] border bg-panel px-3 pt-2.5 pb-2.5 no-underline transition-[border-color,background-color,transform] duration-150 hover:bg-panel-2 active:scale-[.985]',
        nuevoAviso ? 'border-naranja-halo' : 'border-borde-fila hover:border-borde-fuerte',
      )}
    >
      <div className="flex items-start gap-2">
        <span className="line-clamp-2 min-w-0 flex-1 text-[14px] leading-snug font-semibold text-tinta">
          {f.lead.title ?? f.leadKey}
        </span>
        {nuevoAviso && (
          <span className="mt-px flex-none rounded-[3px] bg-naranja px-1.5 py-px text-[10.5px] font-semibold text-[#131312]">
            Nuevo
          </span>
        )}
      </div>

      <span className="truncate text-[12.5px] text-tenue-2">
        {[f.lead.ciudad, f.lead.nicho].filter(Boolean).join(' · ') || '—'}
      </span>
      {web && <span className={`${MONO} truncate text-[12px] text-enlace`}>{web}</span>}

      {tarea && (
        <span
          className={cn(
            'self-start truncate rounded-[3px] border px-1.5 py-px text-[11.5px]',
            TONO_TAREA[tarea.tono],
          )}
        >
          {tarea.texto}
        </span>
      )}
      {llamarEl && <span className="text-[12px] text-tenue-2">Si no contesta, a «Llamar» el {llamarEl}</span>}

      <span className={`${MONO} mt-0.5 flex items-center gap-1.5 text-[11.5px] text-apagado`}>
        <span title="Tiempo en esta columna" className="text-tenue-2">
          {diasDesde(desde, ahora)}
        </span>
        {f.ultimoEvento && (
          <>
            <span aria-hidden className="text-fantasma">·</span>
            <span className="truncate" title={f.ultimoEvento.actor}>
              {etiquetaActor(f.ultimoEvento.actor)}
            </span>
          </>
        )}
      </span>
    </Link>
  )
}
