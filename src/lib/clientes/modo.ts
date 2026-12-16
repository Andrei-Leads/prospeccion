/**
 * Modo de Stripe de este despliegue (13/12/2026, `docs/clientes.md`).
 *
 * Producción y vista previa comparten la misma base. Cada fila que llega de
 * Stripe guarda su `livemode`, y la app solo enseña las de su modo:
 *   · `STRIPE_MODO=live` (por defecto, Production) → filas con livemode true
 *     (y los clientes creados a mano, que cuentan como live).
 *   · `STRIPE_MODO=test` (Preview, sandbox de Stripe) → filas con livemode false.
 *
 * El webhook ignora (200 `ignorado`, sin guardar) un evento de otro modo.
 */

export type ModoStripe = 'live' | 'test'

export function modoStripe(): ModoStripe {
  return (process.env.STRIPE_MODO ?? '').trim().toLowerCase() === 'test' ? 'test' : 'live'
}

/** El `livemode` de las filas que se ven (y se aceptan) en este despliegue. */
export function livemodeVisible(): boolean {
  return modoStripe() === 'live'
}
