/**
 * Comprobación de la firma de los webhooks de Stripe (13/12/2026). Pura.
 *
 * Sin SDK de Stripe (decisión de Ysst): se hace con `node:crypto` como dice la
 * documentación de Stripe («Verify signatures manually»):
 *
 *   Cabecera `Stripe-Signature: t=1700000000,v1=<hex>,v1=<hex>,v0=…`
 *   Firma esperada = HMAC-SHA256(secreto `whsec_…`, `${t}.${cuerpo}`) en hex.
 *
 *   · Vale si CUALQUIERA de los `v1` coincide (al rotar el secreto, Stripe
 *     firma con los dos durante un tiempo). `v0` y otros esquemas se ignoran.
 *   · Comparación en tiempo constante (`timingSafeEqual`).
 *   · Tolerancia de 300 s con el reloj (contra la repetición de una petición
 *     capturada), en los dos sentidos.
 *   · El cuerpo tiene que ser el texto CRUDO tal cual llegó: un JSON vuelto a
 *     serializar no coincide.
 */

import { createHmac, timingSafeEqual } from 'node:crypto'

export const TOLERANCIA_S = 300

export type MotivoFirma = 'sin_secreto' | 'sin_cabecera' | 'mal_formada' | 'caducada' | 'no_coincide'

export type ResultadoFirma = { ok: true; timestamp: number } | { ok: false; motivo: MotivoFirma }

const RE_HEX = /^[0-9a-f]{64}$/

function hmac(secreto: string, t: string, cuerpo: string): Buffer {
  return createHmac('sha256', secreto).update(`${t}.${cuerpo}`, 'utf8').digest()
}

/**
 * @param ahora segundos Unix (para las pruebas); por defecto, el reloj.
 */
export function verificarFirma(
  cuerpo: string,
  cabecera: string | null | undefined,
  secreto: string | null | undefined,
  opciones: { tolerancia?: number; ahora?: number } = {},
): ResultadoFirma {
  if (!secreto) return { ok: false, motivo: 'sin_secreto' }
  if (!cabecera) return { ok: false, motivo: 'sin_cabecera' }

  let t: string | null = null
  const firmas: string[] = []
  for (const trozo of cabecera.split(',')) {
    const i = trozo.indexOf('=')
    if (i < 0) continue
    const clave = trozo.slice(0, i).trim()
    const valor = trozo.slice(i + 1).trim()
    if (clave === 't') t = valor
    else if (clave === 'v1') firmas.push(valor.toLowerCase())
  }
  if (!t || !/^\d{1,12}$/.test(t) || firmas.length === 0) return { ok: false, motivo: 'mal_formada' }

  const timestamp = Number(t)
  const ahora = opciones.ahora ?? Math.floor(Date.now() / 1000)
  if (Math.abs(ahora - timestamp) > (opciones.tolerancia ?? TOLERANCIA_S)) return { ok: false, motivo: 'caducada' }

  const esperada = hmac(secreto, t, cuerpo)
  // Se comparan todas (sin salir en la primera) para no dar pistas por el tiempo.
  let coincide = false
  for (const f of firmas) {
    if (!RE_HEX.test(f)) continue
    if (timingSafeEqual(esperada, Buffer.from(f, 'hex'))) coincide = true
  }
  return coincide ? { ok: true, timestamp } : { ok: false, motivo: 'no_coincide' }
}

/** La cabecera que mandaría Stripe. Para las pruebas y para simular eventos. */
export function firmar(cuerpo: string, secreto: string, timestamp: number): string {
  return `t=${timestamp},v1=${hmac(secreto, String(timestamp), cuerpo).toString('hex')}`
}
