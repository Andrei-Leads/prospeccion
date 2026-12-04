/**
 * Las cuatro formas de mandar un número al móvil, y cuál está elegida.
 *
 * El equipo tiene KDE Connect y es ya el handler de `tel:` del sistema
 * (`xdg-mime query default x-scheme-handler/tel`), con el móvil vinculado. Eso
 * abre cuatro caminos que NO son equivalentes, y por eso se puede elegir:
 *
 *   A `enlace`   — un <a href="tel:…"> normal. Lo hace el navegador.
 *   B `location` — window.location.href = "tel:…". Igual, pero por código.
 *   C `handler`  — kdeconnect-handler en el HOST, desde el servidor.
 *   D `share`    — kdeconnect-cli --share, le manda la URL al móvil. ← la de serie
 *   E `ayudante` — lo mismo que D, pero lo pide el NAVEGADOR al ayudante del PC
 *                  (`herramientas/ayudante-marcar/`). ← la de serie en la nube,
 *                  donde el servidor (Vercel) no tiene KDE Connect.
 *
 * A y B dependen de que Chrome acepte saltar a una aplicación externa, cosa que
 * puede bloquearse sin avisar. C y D no pasan por el navegador, así que son el
 * camino que sigue funcionando cuando el de arriba se cierra.
 *
 * La elección se recuerda: si D deja de funcionar un día, se cambia una vez y
 * no en cada ficha. Es el sentido del desplegable — un escape, no un ajuste que
 * haya que tocar a diario.
 */

import { marcarConAyudante } from './ayudante'

export type ViaMarcado = 'enlace' | 'location' | 'handler' | 'share' | 'ayudante'

export const VIA_POR_DEFECTO: ViaMarcado = 'share'
/** En la nube no hay servidor con KDE Connect: de serie, el ayudante del PC. */
export const VIA_POR_DEFECTO_NUBE: ViaMarcado = 'ayudante'

/** Dónde se recuerda la elección. Es una comodidad por navegador, no un ajuste
 *  del sistema: si se pierde, se vuelve a la de serie y no pasa nada. */
const CLAVE_ALMACEN = 'andrei-leads:via-marcado'

export type Via = {
  clave: ViaMarcado
  letra: 'A' | 'B' | 'C' | 'D' | 'E'
  etiqueta: string
  detalle: string
  /** true si hay que pedírselo al servidor; false si lo hace el navegador. */
  enServidor: boolean
  /** Dónde tiene sentido ofrecerla: la app en el PC, la de Vercel o las dos. */
  donde: 'local' | 'nube' | 'ambas'
}

export const VIAS: Via[] = [
  {
    clave: 'share',
    letra: 'D',
    etiqueta: 'Enviar al móvil',
    detalle: 'kdeconnect-cli --share · no pasa por el navegador',
    enServidor: true,
    donde: 'local',
  },
  {
    clave: 'ayudante',
    letra: 'E',
    etiqueta: 'Ayudante del PC',
    detalle: 'el navegador pide a 127.0.0.1 que use KDE Connect',
    enServidor: false,
    donde: 'nube',
  },
  {
    clave: 'handler',
    letra: 'C',
    etiqueta: 'Handler del escritorio',
    detalle: 'kdeconnect-handler en el host · tampoco pasa por el navegador',
    enServidor: true,
    donde: 'local',
  },
  {
    clave: 'enlace',
    letra: 'A',
    etiqueta: 'Enlace tel:',
    detalle: 'Lo abre el navegador · Chrome puede bloquearlo',
    enServidor: false,
    donde: 'ambas',
  },
  {
    clave: 'location',
    letra: 'B',
    etiqueta: 'Salto por código',
    detalle: 'window.location · mismo permiso de Chrome que el enlace',
    enServidor: false,
    donde: 'local',
  },
]

export const POR_CLAVE = new Map(VIAS.map((v) => [v.clave, v]))

/** Las vías que se ofrecen según dónde corre la app. */
export function viasDe(enNube: boolean): Via[] {
  return VIAS.filter((v) => v.donde === 'ambas' || v.donde === (enNube ? 'nube' : 'local'))
}

/** La vía guardada, si vale aquí; si no, la de serie de este sitio. */
export function viaValida(guardada: ViaMarcado, enNube: boolean): ViaMarcado {
  if (viasDe(enNube).some((v) => v.clave === guardada)) return guardada
  return enNube ? VIA_POR_DEFECTO_NUBE : VIA_POR_DEFECTO
}

/** Los teléfonos vienen como `+34600111222`, `34600111222` o `600 11 12 22`. */
export function aE164(crudo: string): string | null {
  const limpio = crudo.replace(/[\s.()–—-]/g, '')
  if (/^\+[1-9]\d{7,14}$/.test(limpio)) return limpio
  if (/^00[1-9]\d{7,14}$/.test(limpio)) return `+${limpio.slice(2)}`
  if (/^34\d{9}$/.test(limpio)) return `+${limpio}`
  if (/^\d{9}$/.test(limpio)) return `+34${limpio}` // España sin prefijo
  return null
}

/**
 * La vía elegida se sirve como almacén externo (`useSyncExternalStore`) y no
 * como estado leído en un efecto.
 *
 * ⚠️ El motivo es la hidratación. En el servidor no hay `localStorage`, así que
 *    ahí la vía es siempre la de serie; si el navegador tuviera guardada la A,
 *    el control principal pasaría de <button> a <a> y React se quejaría de que
 *    el HTML no coincide. Con `useSyncExternalStore` eso es justo lo previsto:
 *    se pinta la instantánea del servidor, se hidrata, y React vuelve a pintar
 *    con la del cliente.
 *
 * La instantánea se cachea porque `getSnapshot` tiene que devolver un valor
 * estable: si leyera `localStorage` en cada llamada, React entraría en bucle.
 */
const oyentes = new Set<() => void>()
let cache: ViaMarcado | null = null

function leerDelAlmacen(): ViaMarcado {
  try {
    const v = window.localStorage.getItem(CLAVE_ALMACEN)
    return v && POR_CLAVE.has(v as ViaMarcado) ? (v as ViaMarcado) : VIA_POR_DEFECTO
  } catch {
    return VIA_POR_DEFECTO // ventana privada, cookies bloqueadas, etc.
  }
}

export function suscribirVia(alCambiar: () => void): () => void {
  oyentes.add(alCambiar)
  return () => {
    oyentes.delete(alCambiar)
  }
}

export function viaActual(): ViaMarcado {
  if (cache === null) cache = leerDelAlmacen()
  return cache
}

/** En el servidor no hay elección posible: siempre la de serie. */
export function viaEnServidor(): ViaMarcado {
  return VIA_POR_DEFECTO
}

export function guardarVia(via: ViaMarcado): void {
  cache = via
  try {
    window.localStorage.setItem(CLAVE_ALMACEN, via)
  } catch {
    // Que no se recuerde es molesto, no grave. No se interrumpe la llamada.
  }
  oyentes.forEach((cb) => cb())
}

export type Marcado = { ok: boolean; mensaje: string }

/**
 * Marca por la vía indicada. La `enlace` NO pasa por aquí: la resuelve el
 * propio <a> del botón, que es justo lo que la distingue de `location`.
 */
export async function marcar(telE164: string, via: ViaMarcado): Promise<Marcado> {
  const v = POR_CLAVE.get(via)
  if (!v) return { ok: false, mensaje: 'Vía de marcado desconocida.' }

  if (via === 'ayudante') {
    const r = await marcarConAyudante(telE164)
    if (r.tipo === 'ok') return { ok: true, mensaje: r.mensaje }
    if (r.tipo === 'error') return { ok: false, mensaje: r.mensaje }
    // Apagado o sin clave: no dejar a Ysst sin llamar. Se prueba el `tel:`.
    window.location.href = `tel:${telE164}`
    return { ok: false, mensaje: `${r.mensaje} Probando con el enlace tel:.` }
  }

  if (!v.enServidor) {
    window.location.href = `tel:${telE164}`
    return { ok: true, mensaje: `Abriendo el marcador con ${telE164}` }
  }

  try {
    const res = await fetch('/api/marcar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ telefono: telE164, via }),
    })
    const datos = await res.json()
    return res.ok
      ? { ok: true, mensaje: `Número enviado al móvil · ${telE164}` }
      : { ok: false, mensaje: datos.error ?? 'No se ha podido marcar.' }
  } catch {
    return { ok: false, mensaje: 'No hay conexión con el servidor.' }
  }
}
