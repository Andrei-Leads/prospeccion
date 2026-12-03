'use client'

/**
 * El ticket del lead en la ficha (y donde haga falta): si ya tiene uno, su
 * etapa con enlace; si se le puede abrir, el botón «Nuevo»; si no, nada.
 *
 * «Nuevo» (versión de pegar, 02/12/2026): crea el ticket con su tarea
 * `analizar` pendiente y copia `/analizar-web <lead_key>` para pegarlo en
 * Claude Code. El comando se copia ANTES de llamar a la API, dentro del clic:
 * tras un `await` el navegador del móvil ya no deja escribir en el
 * portapapeles. Si la creación falla, el aviso dice que no se pegue.
 */

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ArrowRightIcon, PlusIcon } from 'lucide-react'
import { comandoAnalizar, estaAbierta, INFO_ETAPA, type Ticket } from '@/lib/tickets'
import { avisarError, copiarTexto, postApi, TONO_ETAPA } from './comun'
import { cn } from '@/lib/utils'

export function BotonTicket({
  leadKey,
  ticket,
  puedeCrear,
  className,
}: {
  leadKey: string
  /** El ticket abierto del lead o, si no hay, el último cerrado. */
  ticket: Ticket | null
  puedeCrear: boolean
  className?: string
}) {
  const router = useRouter()
  const [creando, setCreando] = useState(false)

  if (ticket) {
    const abierto = estaAbierta(ticket.etapa)
    return (
      <Link
        href={`/tickets/${ticket.id}`}
        title={abierto ? 'Abrir el ticket' : 'Ticket cerrado: no se puede abrir otro'}
        className={cn(
          'inline-flex h-8 items-center gap-2 rounded-[7px] border px-2.5 text-[13px] font-medium no-underline transition-[filter] hover:brightness-125',
          TONO_ETAPA[ticket.etapa],
          className,
        )}
      >
        <span className="opacity-70">{abierto ? 'Ticket' : 'Cerrado'}</span>
        {INFO_ETAPA[ticket.etapa].etiqueta}
        <ArrowRightIcon aria-hidden className="size-3.5" />
      </Link>
    )
  }

  if (!puedeCrear) return null

  async function crear() {
    const comando = comandoAnalizar(leadKey)
    const copiado = await copiarTexto(comando)
    setCreando(true)
    const r = await postApi<{ ticket: Ticket; comando: string }>('/api/tickets', { leadKey })
    setCreando(false)
    if (!r.ok) {
      if (copiado) {
        toast.error(`No se creó el ticket: ${r.error}`, {
          description: 'El comando se copió igualmente: no lo pegues en Claude Code.',
        })
      } else avisarError(r, () => router.refresh())
      return
    }
    if (copiado) {
      toast.success(`Copiado: ${comando}`, {
        description: 'Pégalo en Claude Code. Al tomarlo, el ticket pasa a «Analizando».',
        action: { label: 'Ver ticket', onClick: () => router.push(`/tickets/${r.datos.ticket.id}`) },
      })
    } else {
      toast.success('Ticket creado', {
        description: `No se pudo copiar. Pega a mano en Claude Code: ${comando}`,
        duration: 15_000,
      })
    }
    router.refresh()
  }

  return (
    <button
      type="button"
      onClick={crear}
      disabled={creando}
      title="Crea el ticket y copia el comando para Claude Code"
      className={cn(
        'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[7px] border border-tinta bg-tinta px-3 text-[13px] font-semibold text-sobre-tinta transition-[transform,opacity] active:scale-[.97] disabled:cursor-wait disabled:opacity-60',
        className,
      )}
    >
      <PlusIcon aria-hidden className="size-3.5" />
      {creando ? 'Creando…' : 'Nuevo ticket'}
    </button>
  )
}
