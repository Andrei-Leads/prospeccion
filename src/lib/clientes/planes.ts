/**
 * Nombres de los planes y enlaces de pago de Stripe (13/12/2026).
 *
 * Sin SDK ni clave de API (decisión de Ysst): el webhook solo trae ids, así que
 * los nombres que se enseñan salen de aquí. Un precio que no esté en la lista
 * recibe un nombre a partir de su importe (`nombrePlan`).
 *
 * Los ids son del modo live; los del sandbox (vista previa) caen en el nombre
 * por importe, que basta para probar.
 */

import { euros } from './dinero.ts'

export type Precio = {
  nombre: string
  /** € IVA incluido. */
  importe: number
  /** true: cuota mensual; false: pago único. */
  recurrente: boolean
}

export const PRECIOS: Readonly<Record<string, Precio>> = {
  price_1UmDyMPWbSNeoAkn7sVUl3Et: { nombre: 'Web + mantenimiento', importe: 19, recurrente: true },
  price_1UmFMLPWbSNeoAknDQZWKNLA: { nombre: 'Diseño y puesta en marcha', importe: 200, recurrente: false },
  price_1UmFOoPWbSNeoAknFnn8PSD7: { nombre: 'Diseño y puesta en marcha', importe: 500, recurrente: false },
}

export const ENLACES_PAGO: Readonly<Record<string, string>> = {
  plink_1UmFVKPWbSNeoAkn3Tbwm6G7: 'Plan estándar',
  plink_1UmFXrPWbSNeoAknXroxLOrl: 'Web por recomendación',
}

export function precioConocido(priceId: string | null | undefined): Precio | null {
  return priceId && Object.hasOwn(PRECIOS, priceId) ? PRECIOS[priceId] : null
}

/** Nombre del enlace de pago, o null si no es uno conocido. */
export function nombreEnlace(enlaceId: string | null | undefined): string | null {
  return enlaceId && Object.hasOwn(ENLACES_PAGO, enlaceId) ? ENLACES_PAGO[enlaceId] : null
}

/**
 * Nombre del plan: el del precio si se conoce; si no, el de un precio conocido
 * del mismo tipo e importe; si no, uno a partir del importe
 * («Cuota de 29,00 €/mes», «Pago único de 100,00 €»).
 */
export function nombrePlan(priceId: string | null | undefined, importe: number | null, recurrente: boolean): string {
  const conocido = precioConocido(priceId)
  if (conocido) return conocido.nombre
  if (importe != null) {
    const mismo = Object.values(PRECIOS).find((p) => p.recurrente === recurrente && p.importe === importe)
    if (mismo) return mismo.nombre
    return recurrente ? `Cuota de ${euros(importe)}/mes` : `Pago único de ${euros(importe)}`
  }
  return recurrente ? 'Cuota mensual' : 'Pago único'
}

/**
 * Enlace de inicio de sesión del portal de clientes de Stripe (Stripe →
 * Configuración → Portal de clientes → «Enlace de inicio de sesión»,
 * `https://billing.stripe.com/p/login/…`). Con él, el cliente cambia la
 * tarjeta él solo. «Copiar enlace para cambiar tarjeta» (Resumen, Impagos)
 * copia este enlace; mientras sea null, avisa de que falta configurarlo.
 */
export const ENLACE_PORTAL: string | null = 'https://billing.stripe.com/p/login/bJeeVfa1l05qd7Vb7V8so00'

/**
 * Mensaje de bienvenida para WhatsApp («Copiar mensaje de bienvenida»).
 * Cámbialo aquí: `{negocio}` se sustituye por el nombre del cliente.
 */
export const MENSAJE_BIENVENIDA =
  '¡Hola! Ya está todo listo: {negocio} ya es cliente de Andrei Leads. Gracias por confiar en nosotros. ' +
  'En unos días te escribo para enseñarte la web y contarte los siguientes pasos. ' +
  'Cualquier cosa que necesites, escríbeme por aquí. ¡Un saludo!'

export function mensajeBienvenida(negocio: string): string {
  return MENSAJE_BIENVENIDA.replaceAll('{negocio}', negocio.trim())
}
