/**
 * Piezas comunes de las pantallas de la fase 3 de Clientes (13/12/2026).
 * Lógica pura; `copiar` solo en el navegador.
 */

import { fechaCorta, partesMadrid } from '@/lib/clientes/dinero'

const dos = (n: number) => String(n).padStart(2, '0')

/** «13 dic 18:02»; lo apuntado a mano (`soloDia`), «2 dic». */
export function fechaCobro(fecha: string, soloDia = false): string {
  if (soloDia) return fechaCorta(fecha)
  const p = partesMadrid(fecha)
  return `${fechaCorta(fecha)} ${dos(p.hora)}:${dos(p.minuto)}`
}

/** «13 dic 2026». */
export function fechaConAnio(fecha: string): string {
  return `${fechaCorta(fecha)} ${partesMadrid(fecha).anio}`
}

/**
 * Teléfono español legible: «+34 611 22 33 44» (`conPrefijo`) o «611 22 33 44».
 * Lo que no es un número español se deja como viene.
 */
export function telefonoVisible(tel: string | null | undefined, conPrefijo = true): string | null {
  if (!tel) return null
  let d = tel.replace(/\D/g, '')
  if (d.startsWith('00')) d = d.slice(2)
  if (d.length === 11 && d.startsWith('34')) d = d.slice(2)
  else if (d.length !== 9) return tel.trim()
  const n = `${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 7)} ${d.slice(7)}`
  return conPrefijo ? `+34 ${n}` : n
}

/** Enlace de WhatsApp (wa.me) de un teléfono; null si no se puede. */
export function enlaceWhatsApp(tel: string | null | undefined): string | null {
  if (!tel) return null
  let d = tel.replace(/\D/g, '')
  if (d.startsWith('00')) d = d.slice(2)
  if (d.length === 9) d = `34${d}`
  return d.length >= 10 && d.length <= 15 ? `https://wa.me/${d}` : null
}

/** «taller.sanchis@gmail.com» → «taller.sanchis@…». */
export function emailCorto(email: string): string {
  const i = email.indexOf('@')
  return i > 0 ? `${email.slice(0, i)}@…` : email
}

/** Plantilla de Google Docs de las facturas. */
export const PLANTILLA_FACTURA = 'https://docs.google.com/document/d/1XfZ1lKue2Wd2bd9Zqco1x94r8LNpBkYoF5XS6gQGqWo/edit'
