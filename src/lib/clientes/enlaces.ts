/**
 * Enlaces de pago de Stripe que Ysst copia y envía (13/12/2026): «Ajustes» y,
 * en el CRM, «Copiar enlace de pago». Cada uno lleva su código promocional ya
 * puesto (`prefilled_promo_code`).
 *
 * Cambia aquí el enlace si se crea uno nuevo en Stripe; el nombre debe ser el
 * mismo que el de `ENLACES_PAGO` de `planes.ts` (ids `plink_…`), que es el que
 * sale en la ficha del cliente cuando paga.
 */

export type EnlacePago = {
  id: 'estandar' | 'recomendacion'
  nombre: string
  url: string
  /** Lo que cobra, en una línea: «Hoy 19,00 €, luego 19,00 €/mes». */
  cobra: string
}

export const ENLACES_PAGO: readonly EnlacePago[] = [
  {
    id: 'estandar',
    nombre: 'Plan estándar',
    url: 'https://buy.stripe.com/eVq8wR7TddWg0l95NB8so03?prefilled_promo_code=WEBINCLUIDA',
    cobra: 'Hoy 19,00 €, luego 19,00 €/mes',
  },
  {
    id: 'recomendacion',
    nombre: 'Web por recomendación',
    url: 'https://buy.stripe.com/dRm7sNflF7xSaZN5NB8so04?prefilled_promo_code=WEBREFERIDO',
    cobra: '100,00 € una vez',
  },
]
