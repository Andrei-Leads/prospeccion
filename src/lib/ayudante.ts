/**
 * El ayudante de marcado del PC (`herramientas/ayudante-marcar/`).
 *
 * En la nube el servidor no tiene KDE Connect, pero el navegador sí está en el
 * PC de Ysst. Así que la página le pasa el número al ayudante, que escucha en
 * 127.0.0.1, y él ejecuta `kdeconnect-cli --share`. Es la vía D, pero pedida
 * por el navegador en vez de por el servidor.
 *
 * ⚠️ La clave se guarda en `localStorage` de ESTE navegador: no viaja a Vercel
 *    ni a la base. Si se pierde, se vuelve a pegar (está en
 *    `~/.config/andrei-leads/ayudante-marcar.env`).
 */

export const URL_AYUDANTE = 'http://127.0.0.1:47160'
const CLAVE_ALMACEN = 'andrei-leads:clave-ayudante'

export function leerClave(): string {
  try {
    return window.localStorage.getItem(CLAVE_ALMACEN) ?? ''
  } catch {
    return ''
  }
}

export function guardarClave(clave: string): void {
  try {
    if (clave) window.localStorage.setItem(CLAVE_ALMACEN, clave)
    else window.localStorage.removeItem(CLAVE_ALMACEN)
  } catch {
    // Sin almacén (ventana privada): habrá que pegarla en cada visita.
  }
}

export type RespuestaAyudante =
  | { tipo: 'ok'; mensaje: string }
  | { tipo: 'error'; mensaje: string } // el ayudante contestó, pero algo falló
  | { tipo: 'apagado'; mensaje: string } // no contesta: apagado o Chrome lo bloquea
  | { tipo: 'sin-clave'; mensaje: string }

async function pedir(ruta: string, clave: string, init: RequestInit = {}): Promise<Response | null> {
  try {
    return await fetch(`${URL_AYUDANTE}${ruta}`, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${clave}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    return null
  }
}

const APAGADO =
  'El ayudante del PC no responde: ¿está encendido (systemctl --user status ayudante-marcar) y has aceptado el permiso de Chrome?'

export async function marcarConAyudante(telE164: string): Promise<RespuestaAyudante> {
  const clave = leerClave()
  if (!clave) return { tipo: 'sin-clave', mensaje: 'Falta la clave del ayudante (flechita junto al número).' }
  const res = await pedir('/marcar', clave, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ telefono: telE164 }),
  })
  if (!res) return { tipo: 'apagado', mensaje: APAGADO }
  const datos = (await res.json().catch(() => ({}))) as { error?: string }
  return res.ok
    ? { tipo: 'ok', mensaje: `Número enviado al móvil · ${telE164}` }
    : { tipo: 'error', mensaje: datos.error ?? `El ayudante respondió ${res.status}.` }
}

export async function probarAyudante(clave: string): Promise<RespuestaAyudante> {
  if (!clave) return { tipo: 'sin-clave', mensaje: 'Pega la clave que mostró instalar.sh.' }
  const res = await pedir('/estado', clave)
  if (!res) return { tipo: 'apagado', mensaje: APAGADO }
  const datos = (await res.json().catch(() => ({}))) as { error?: string; accesible?: boolean }
  if (!res.ok) return { tipo: 'error', mensaje: datos.error ?? `El ayudante respondió ${res.status}.` }
  return datos.accesible
    ? { tipo: 'ok', mensaje: 'Ayudante listo y móvil accesible.' }
    : { tipo: 'error', mensaje: 'El ayudante funciona, pero el móvil no está accesible en KDE Connect.' }
}
