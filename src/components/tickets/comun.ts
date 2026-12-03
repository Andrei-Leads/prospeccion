/**
 * Piezas compartidas por las pantallas de tickets (tablero, detalle, cerrados
 * y el botón «Nuevo» de la ficha). Sin E/S de servidor: se importa desde el
 * cliente.
 */

import { toast } from 'sonner'
import { comandoAnalizar, type Etapa, type TipoTarea } from '@/lib/tickets'

// ───────────────────────── Aspecto ─────────────────────────

/** Color de cada etapa: neutro mientras espera, azul cuando trabaja Claude,
 *  ámbar cuando toca a Ysst, verde al acercarse al sí, rojo al cerrar. */
export const TONO_ETAPA: Record<Etapa, string> = {
  nuevo:          'border-borde-suave bg-[#26251f] text-tenue',
  analizando:     'border-azul-borde bg-azul-fondo text-enlace',
  web_analizada:  'border-ambar-halo bg-ambar-fondo text-ambar-tinta',
  email_enviado:  'border-borde-suave bg-[#26251f] text-tinta-2',
  llamar:         'border-naranja-halo bg-naranja-fondo text-naranja-tinta',
  interesado:     'border-veredicto-verde-borde bg-verde-fondo text-verde-tinta',
  web_construida: 'border-azul-borde bg-azul-fondo text-enlace',
  web_ensenada:   'border-veredicto-verde-borde bg-verde-fondo text-verde-tinta',
  cliente:        'border-tinta bg-tinta text-[#131312]',
  descartado:     'border-peligro-borde bg-rojo-fondo text-rojo-tinta',
  no_interesado:  'border-peligro-borde bg-rojo-fondo text-rojo-tinta',
}

/** Confirmación de los cierres (botones del detalle y arrastre del tablero). */
export const CONFIRMAR: Partial<Record<Etapa, { titulo: string; texto: string; accion: string; peligro: boolean }>> = {
  no_interesado: {
    titulo: '¿Cerrar como «No interesado»?',
    texto:
      'Es definitivo. El ticket se cierra para siempre, el lead pasa a «no llamar» y nunca se le podrá abrir otro ticket ni escribir otro email.',
    accion: 'Cerrar como no interesado',
    peligro: true,
  },
  descartado: {
    titulo: '¿Descartar este ticket?',
    texto:
      'Es definitivo. El ticket se cierra para siempre, el lead pasa a «no llamar» y nunca se le podrá abrir otro ticket ni escribir otro email.',
    accion: 'Descartar para siempre',
    peligro: true,
  },
  cliente: {
    titulo: '¿Cerrar como cliente?',
    texto: 'El ticket se cierra y no se puede reabrir. Quedará en «Cerrados».',
    accion: 'Cerrar como cliente',
    peligro: false,
  },
}

/** «https://www.foo.es/inicio?x» → «foo.es/inicio». */
export function dominio(url: string | null): string | null {
  if (!url) return null
  return url
    .trim()
    .replace(/^https?:\/\/(www\.)?/i, '')
    .replace(/[?#].*$/, '')
    .replace(/\/$/, '')
}

/** Enlace absoluto a la web del lead (en la base a veces falta el protocolo). */
export const hrefWeb = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`)

const DIA = 86_400_000

/** «hoy», «1 día», «5 días». `ahora` llega del servidor: mismo texto al hidratar. */
export function diasDesde(fecha: string, ahora: string): string {
  const d = Math.floor((Date.parse(ahora) - Date.parse(fecha)) / DIA)
  if (d <= 0) return 'hoy'
  return d === 1 ? '1 día' : `${d} días`
}

const FECHA = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' })
const FECHA_HORA = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Madrid',
})
const DIA_SEMANA = new Intl.DateTimeFormat('es-ES', {
  weekday: 'long',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
})

export const fechaCorta = (iso: string) => FECHA.format(new Date(iso)).replace('.', '')
export const fechaHora = (iso: string) => FECHA_HORA.format(new Date(iso)).replace('.', '')
/** «2026-12-04» → «viernes 4 dic». */
export const diaConSemana = (dia: string) => DIA_SEMANA.format(new Date(`${dia}T12:00:00Z`)).replace('.', '')

// ───────────────────────── Comandos para Claude Code ─────────────────────────

/**
 * El comando que se pega en Claude Code para cada tarea (skills en
 * `.claude/skills/<comando>/`, tabla en CLAUDE.md).
 */
export function comandoTarea(tipo: TipoTarea, leadKey: string): string {
  if (tipo === 'analizar') return comandoAnalizar(leadKey)
  return `${tipo === 'informe_completo' ? '/informe-completo' : '/construir-web'} ${leadKey}`
}

// ───────────────────────── Portapapeles ─────────────────────────

/**
 * Copia texto. `navigator.clipboard` solo existe en contextos seguros: desde
 * el móvil por la IP de casa (http://192.168.…) no está, así que cae al
 * `execCommand('copy')` de toda la vida. Hay que llamarla DENTRO del clic, sin
 * `await` antes: Safari pierde el permiso del gesto tras una espera.
 */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(texto)
      return true
    }
  } catch {
    // Sigue con el método antiguo.
  }
  try {
    const area = document.createElement('textarea')
    area.value = texto
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    area.setSelectionRange(0, texto.length)
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  } catch {
    return false
  }
}

// ───────────────────────── Llamadas a la API ─────────────────────────

export type RespuestaApi<T> = { ok: true; datos: T } | { ok: false; error: string; recargar: boolean }

/**
 * POST a `/api/tickets/*`. Los errores de la base ya vienen en español; aquí
 * solo se añade el de red. Un conflicto de versión trae `recargar: true`.
 */
export async function postApi<T>(url: string, cuerpo?: unknown): Promise<RespuestaApi<T>> {
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: cuerpo === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    })
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>
    if (r.ok) return { ok: true, datos: j as T }
    return {
      ok: false,
      error: typeof j.error === 'string' ? j.error : `Error ${r.status}.`,
      recargar: j.recargar === true,
    }
  } catch {
    return { ok: false, error: 'Sin conexión con el servidor. Vuelve a intentarlo.', recargar: false }
  }
}

/** Toast de error; si fue un conflicto de versión, avisa de que se recarga. */
export function avisarError(r: { error: string; recargar: boolean }, refrescar: () => void) {
  if (r.recargar) {
    toast.error('Este ticket cambió mientras lo mirabas', {
      description: 'Se ha recargado con su estado actual. Revisa y vuelve a pulsar si sigue haciendo falta.',
    })
    refrescar()
    return
  }
  toast.error(r.error)
}
