'use client'

/** «Marcar despublicada» (lienzo «Webs»): acción de servidor común con el Resumen. */

import { useTransition } from 'react'
import { toast } from 'sonner'
import { Ic } from '@/components/v2/ic'
import { accionMarcarDespublicada } from '@/app/(clientes)/clientes/acciones'
import { avisarCambio } from '../cobros/cliente'

export function MarcarDespublicada({ clienteId, nombre }: { clienteId: number; nombre: string }) {
  const [pendiente, empezar] = useTransition()
  return (
    <button
      type="button"
      className="btn p"
      disabled={pendiente}
      aria-busy={pendiente || undefined}
      onClick={() =>
        empezar(async () => {
          const r = await accionMarcarDespublicada(clienteId)
          if (r.ok) {
            toast.success(`Web de ${nombre} marcada como despublicada`)
            avisarCambio()
          } else toast.error(r.error)
        })
      }
    >
      <Ic n="globeoff" t="s" />
      Marcar despublicada
    </button>
  )
}
