'use client'

/**
 * Error del tablero, de un ticket o de los cerrados (02/12/2026). Envuelve
 * /tickets, /tickets/[id] y /tickets/cerrados: si la base falla al listar (o
 * al aplicar el paso automático a «Llamar») o al leer un ticket, sale esto en
 * vez de la pantalla genérica de Next, con un «Reintentar» que vuelve a pedir
 * los datos al servidor (`retry`, estable desde Next 16.3).
 *
 * En producción el mensaje del servidor no llega (Next lo oculta); solo el
 * `digest`, que sirve para buscarlo en los logs.
 */

import { useEffect } from 'react'
import { RotateCwIcon, TriangleAlertIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CabeceraTickets } from '@/components/tickets/cabecera'

export default function ErrorTickets({
  error,
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  useEffect(() => {
    console.error('[tickets]', error)
  }, [error])

  return (
    <main className="min-h-dvh bg-lienzo text-tinta">
      <CabeceraTickets volver={{ href: '/con-web', texto: 'Con web' }} pestanas={false} />
      <div className="mx-auto flex max-w-[560px] flex-col items-start gap-3 px-4 pt-10 sm:px-6">
        <p className="m-0 flex items-center gap-2 text-[13px] font-semibold text-tenue-2">
          <TriangleAlertIcon aria-hidden className="size-4" />
          No se han podido cargar los tickets
        </p>
        <h1 className="m-0 text-[22px] leading-tight font-bold tracking-[-.01em] text-balance">
          La base de datos no ha respondido bien.
        </h1>
        <p className="m-0 text-[14px] text-tenue">
          Suele ser algo pasajero: vuelve a intentarlo. Si se repite, puede que la migración de tickets
          (<span className="font-mono text-[13px]">20261202000000_tickets.sql</span>) aún no esté aplicada.
        </p>
        {error.digest ? (
          <p className="m-0 font-mono text-[12px] text-apagado">Referencia: {error.digest}</p>
        ) : null}
        <Button onClick={() => retry()} className="mt-2">
          <RotateCwIcon aria-hidden />
          Reintentar
        </Button>
      </div>
    </main>
  )
}
