/**
 * Las dos apps de la ventana (13/12/2026, `docs/clientes.md`): CRM (mismas URL
 * de siempre) y Clientes (`/clientes/…`). Solo navegador.
 *
 *   · Cada app recuerda su última página en este navegador (localStorage) y el
 *     selector enlaza ahí: «Cada app vuelve a la última página que dejaste.»
 *   · Atajos Alt+1 / Alt+2 (⌥1 / ⌥2 en Mac): Chrome se reserva Ctrl/⌘+1…9
 *     para las pestañas. Se mira `event.code`, que no cambia con la distribución
 *     del teclado ni con lo que escribe Option en el Mac.
 */

import type { NombreIcono } from '@/components/v2/ic'

export type App = 'crm' | 'clientes'

export const APPS: Record<App, { nombre: string; desc: string; icono: NombreIcono; inicio: string; codigo: string; num: string }> = {
  crm: { nombre: 'CRM', desc: 'Leads, llamadas y tickets', icono: 'phone', inicio: '/', codigo: 'Digit1', num: '1' },
  clientes: { nombre: 'Clientes', desc: 'Cuotas, cobros y facturas', icono: 'euro', inicio: '/clientes', codigo: 'Digit2', num: '2' },
}

export const ORDEN: App[] = ['crm', 'clientes']

export const otra = (app: App): App => (app === 'crm' ? 'clientes' : 'crm')

/** ¿Es esta ruta de esa app? */
export function esDe(app: App, ruta: string): boolean {
  const cli = ruta === '/clientes' || ruta.startsWith('/clientes/') || ruta.startsWith('/clientes?')
  return app === 'clientes' ? cli : !cli && ruta.startsWith('/') && !ruta.startsWith('//') && !ruta.startsWith('/login')
}

const clave = (app: App) => `ultima-ruta-${app}`

export function guardarRuta(app: App, ruta: string) {
  if (!esDe(app, ruta)) return
  try {
    localStorage.setItem(clave(app), ruta)
  } catch {}
}

/** Última página de la app en este navegador, o su inicio. */
export function ultimaRuta(app: App): string {
  try {
    const r = localStorage.getItem(clave(app))
    if (r && esDe(app, r)) return r
  } catch {}
  return APPS[app].inicio
}

/** La barra de la app nueva hace un fundido (150 ms) solo si se llega con el selector. */
const CLAVE_FUNDIDO = 'cambio-app'

export function marcarCambio() {
  try {
    sessionStorage.setItem(CLAVE_FUNDIDO, '1')
  } catch {}
}

export function consumirCambio(): boolean {
  try {
    const v = sessionStorage.getItem(CLAVE_FUNDIDO) === '1'
    sessionStorage.removeItem(CLAVE_FUNDIDO)
    return v
  } catch {
    return false
  }
}

export function esMac(): boolean {
  if (typeof navigator === 'undefined') return false
  const n = navigator as Navigator & { userAgentData?: { platform?: string } }
  return /mac|iphone|ipad/i.test(n.userAgentData?.platform || navigator.platform || navigator.userAgent)
}

/** «⌥1» en Mac, «Alt 1» en el resto. */
export const etiquetaAtajo = (app: App, mac: boolean) => (mac ? `⌥${APPS[app].num}` : `Alt ${APPS[app].num}`)

/** ¿El foco está en un campo de texto? (Ahí Option+número escribe «¡», «|»…). */
export function escribiendo(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null
  return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
}
