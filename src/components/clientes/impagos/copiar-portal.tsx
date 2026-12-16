'use client'

/**
 * «Copiar enlace para cambiar tarjeta» (lienzo «Impagos»): copia el enlace del
 * portal de clientes de Stripe (`ENLACE_PORTAL`). Mientras no esté
 * configurado, avisa, igual que en el Resumen.
 */

import { toast } from 'sonner'
import { Ic } from '@/components/v2/ic'
import { ENLACE_PORTAL } from '@/lib/clientes/planes'
import { copiar } from '../cobros/cliente'

export function CopiarPortal({ className = 'btn p' }: { className?: string }) {
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        if (!ENLACE_PORTAL) toast.error('Falta configurar el portal de clientes de Stripe')
        else void copiar(ENLACE_PORTAL, 'Enlace copiado. Envíalo por WhatsApp.')
      }}
    >
      <Ic n="copy" t="s" />
      Copiar enlace para cambiar tarjeta
    </button>
  )
}
