/**
 * Enlaces de pago de Stripe identificados con un lead (fase 4, 13/12/2026).
 *
 * «Copiar enlace de pago» en la ficha del CRM: el enlace lleva
 * `client_reference_id=<lead_key>`, y el webhook (`checkout.session.completed`)
 * lo usa para vincular el pago al lead y pasar su ticket a «Cliente» sin que
 * Ysst tenga que hacer nada. Los `lead_key` (place id de Google) son letras,
 * dígitos, `-` y `_`, que Stripe acepta; se codifican igual por si acaso.
 *
 * Sin dependencias: lo usa un componente de cliente.
 */

export type IdEnlace = 'estandar' | 'recomendacion'

export type EnlaceDePago = {
  id: IdEnlace
  nombre: string
  /** Lo que se paga, tal cual se enseña en el menú. */
  precio: string
  base: string
}

export const ENLACES_DE_PAGO: readonly EnlaceDePago[] = [
  {
    id: 'estandar',
    nombre: 'Plan estándar',
    precio: '19 €/mes',
    base: 'https://buy.stripe.com/eVq8wR7TddWg0l95NB8so03?prefilled_promo_code=WEBINCLUIDA',
  },
  {
    id: 'recomendacion',
    nombre: 'Web por recomendación',
    precio: '100 €',
    base: 'https://buy.stripe.com/dRm7sNflF7xSaZN5NB8so04?prefilled_promo_code=WEBREFERIDO',
  },
]

/** El enlace de pago `id` identificado con el lead. */
export function enlaceDePago(id: IdEnlace, leadKey: string): string {
  const e = ENLACES_DE_PAGO.find((x) => x.id === id) ?? ENLACES_DE_PAGO[0]
  return `${e.base}&client_reference_id=${encodeURIComponent(leadKey)}`
}
