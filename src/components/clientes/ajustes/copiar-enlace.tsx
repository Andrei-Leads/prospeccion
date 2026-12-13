'use client'

/** «Copiar» de un enlace de pago (lienzo «Ajustes»). */

import { Ic } from '@/components/v2/ic'
import { copiar } from '../cobros/cliente'

export function CopiarEnlace({ url, nombre }: { url: string; nombre: string }) {
  return (
    <button type="button" className="btn sm" aria-label={`Copiar enlace «${nombre}»`} onClick={() => void copiar(url, `Enlace «${nombre}» copiado`)}>
      <Ic n="copy" t="s" />
      Copiar
    </button>
  )
}
