/**
 * Barra de arriba de las pantallas de tickets. Pegada arriba al hacer scroll y
 * con el mismo tono que la barra de la lista (`bg-barra`). Sin estado: vale
 * en servidor y en cliente.
 */

import Link from 'next/link'
import { ChevronLeftIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export type Pestana = 'tablero' | 'cerrados'

export function CabeceraTickets({
  volver,
  activa,
  pestanas = true,
  children,
}: {
  /** El enlace de la izquierda: a la lista con web, o al tablero desde un detalle. */
  volver: { href: string; texto: string }
  /** Pestaña marcada; sin ella (detalle de un ticket) no se marca ninguna. */
  activa?: Pestana
  /** false en el detalle: ya lleva su «volver» y las pestañas lo repetirían. */
  pestanas?: boolean
  children?: React.ReactNode
}) {
  return (
    <header className="sticky top-0 z-20 border-b border-borde-suave bg-barra/95 pt-[env(safe-area-inset-top)] backdrop-blur-sm">
      <div className="mx-auto flex h-13 max-w-[1800px] items-center gap-2 px-3 sm:gap-3 sm:px-5">
        <Link
          href={volver.href}
          className="-ml-1 flex h-9 flex-none items-center gap-0.5 rounded-[6px] pr-2 pl-1 text-[13px] text-tenue-2 no-underline hover:bg-panel hover:text-tinta"
        >
          <ChevronLeftIcon aria-hidden className="size-4" />
          {volver.texto}
        </Link>
        {pestanas && (
          <>
            <span className="h-5 w-px flex-none bg-borde-suave" />
            <nav aria-label="Tickets" className="flex items-center gap-1">
          {(
            [
              { id: 'tablero', href: '/tickets', texto: 'Tablero' },
              { id: 'cerrados', href: '/tickets/cerrados', texto: 'Cerrados' },
            ] as const
          ).map((p) => (
            <Link
              key={p.id}
              href={p.href}
              aria-current={activa === p.id ? 'page' : undefined}
              className={cn(
                'flex h-8 items-center rounded-[6px] px-2.5 text-[13.5px] no-underline',
                activa === p.id ? 'bg-tinta font-semibold text-sobre-tinta' : 'text-tenue hover:bg-panel hover:text-tinta',
              )}
            >
              {p.texto}
            </Link>
          ))}
            </nav>
          </>
        )}
        <span className="flex-1" />
        {children}
      </div>
    </header>
  )
}
