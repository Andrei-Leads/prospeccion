/** Utilidades de navegador (solo desde componentes cliente) de las pantallas de la fase 3 de Clientes. */

import { toast } from 'sonner'

/** Copia al portapapeles y avisa. */
export async function copiar(texto: string, aviso: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto)
    toast.success(aviso)
    return true
  } catch {
    toast.error('No se ha podido copiar. Prueba otra vez.')
    return false
  }
}

/** Avisa a la barra lateral de que cambien sus contadores. */
export function avisarCambio() {
  window.dispatchEvent(new Event('clientes-cambio'))
}

