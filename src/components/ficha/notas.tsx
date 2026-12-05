'use client'

/**
 * Pestaña «🎙 Notas» de la ficha (04/12/2026): notas de voz o escritas que se
 * quedan en el lead, para cuando vuelva a llamar o te llame él.
 *
 * Grabar: tocar para empezar y tocar para parar (más cómodo que mantener
 * pulsado mientras hablas un minuto). El audio sube en cuanto paras; si la
 * subida falla, se queda aquí con «Reintentar» para no perderlo.
 *
 * La transcripción NO la hace la app: la hace el PC de Ysst con Whisper
 * (`herramientas/transcriptor/`). Mientras haya notas pendientes, esta
 * pestaña pregunta cada 4 s y pinta el texto en cuanto llega.
 *
 * Solo la voz de Ysst después de la llamada: grabar la llamada en sí
 * necesitaría el consentimiento del otro.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Nota } from '@/lib/notas'
import type { Tono } from './toque'

const MONO = 'font-f-mono'
const ROTULO = 'text-[13px] font-semibold text-f-tinta-3'
const MAX_SEGUNDOS = 5 * 60
const CADA_MS = 4000

const fechaHora = new Intl.DateTimeFormat('es-ES', {
  timeZone: 'Europe/Madrid',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

function mmss(s: number) {
  const t = Math.max(0, Math.round(s))
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}

/** Opus a 24 kbps: ~180 KB por minuto, de sobra para voz. Safari no graba webm: mp4. */
function formatoGrabacion(): string {
  if (typeof MediaRecorder === 'undefined') return ''
  for (const t of ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm']) {
    if (MediaRecorder.isTypeSupported(t)) return t
  }
  return ''
}

type Fallida = { blob: Blob; duracion: number }

export function PanelNotas({
  leadKey,
  notasIniciales,
  avisar,
  grabarAhora,
  onCuenta,
}: {
  leadKey: string
  /** null = la migración 0004 aún no está aplicada (o la consulta falló). */
  notasIniciales: Nota[] | null
  avisar: (texto: string, tono: Tono) => void
  /** Cambia cada vez que se pulsa «🎙 Nota de voz» en la cabecera: empieza a grabar. */
  grabarAhora: number
  onCuenta: (n: number) => void
}) {
  const [notas, setNotas] = useState<Nota[]>(notasIniciales ?? [])
  const [grabando, setGrabando] = useState(false)
  const [segundos, setSegundos] = useState(0)
  const [subiendo, setSubiendo] = useState(false)
  const [fallida, setFallida] = useState<Fallida | null>(null)
  const [texto, setTexto] = useState('')
  const [editando, setEditando] = useState<{ id: number; texto: string } | null>(null)
  const [borrarArmado, setBorrarArmado] = useState<number | null>(null)

  const grabadora = useRef<MediaRecorder | null>(null)
  const inicio = useRef(0)

  useEffect(() => onCuenta(notas.length), [notas.length, onCuenta])

  // ---------------------------------------------------------- Refresco
  const hayPendientes = notas.some((n) => n.estado === 'pendiente' || n.estado === 'transcribiendo')
  const refrescar = useCallback(async () => {
    try {
      const r = await fetch(`/api/notas?leadKey=${encodeURIComponent(leadKey)}`, { cache: 'no-store' })
      if (!r.ok) return
      const { notas: nuevas } = (await r.json()) as { notas: Nota[] }
      setNotas(nuevas)
    } catch {
      // Sin red: se reintenta en el siguiente ciclo.
    }
  }, [leadKey])

  useEffect(() => {
    if (!hayPendientes) return
    const t = setInterval(refrescar, CADA_MS)
    return () => clearInterval(t)
  }, [hayPendientes, refrescar])

  // ---------------------------------------------------------- Subir
  const subir = useCallback(
    async ({ blob, duracion }: Fallida) => {
      setSubiendo(true)
      try {
        const form = new FormData()
        form.set('leadKey', leadKey)
        form.set('duracion', String(duracion))
        const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm'
        form.set('audio', blob, `nota.${ext}`)
        const r = await fetch('/api/notas', { method: 'POST', body: form })
        const datos = (await r.json().catch(() => ({}))) as { nota?: Nota; error?: string }
        if (!r.ok || !datos.nota) throw new Error(datos.error ?? `Error ${r.status}`)
        setNotas((n) => [datos.nota!, ...n])
        setFallida(null)
        avisar('Nota guardada. Se transcribe en tu PC.', 'verde')
      } catch (e) {
        setFallida({ blob, duracion })
        avisar(`No se pudo subir la nota: ${e instanceof Error ? e.message : 'sin red'}`, 'rojo')
      } finally {
        setSubiendo(false)
      }
    },
    [leadKey, avisar],
  )

  // ---------------------------------------------------------- Grabar
  const parar = useCallback(() => {
    const g = grabadora.current
    if (g && g.state !== 'inactive') g.stop()
  }, [])

  const empezar = useCallback(async () => {
    if (grabadora.current && grabadora.current.state !== 'inactive') return
    const tipo = formatoGrabacion()
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      avisar('Este navegador no puede grabar audio.', 'rojo')
      return
    }
    let flujo: MediaStream
    try {
      flujo = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
    } catch {
      avisar('Sin permiso para el micrófono. Actívalo en el candado de la barra de direcciones.', 'rojo')
      return
    }
    const g = new MediaRecorder(flujo, { ...(tipo ? { mimeType: tipo } : {}), audioBitsPerSecond: 24_000 })
    const trozos: Blob[] = []
    g.ondataavailable = (e) => {
      if (e.data.size > 0) trozos.push(e.data)
    }
    g.onstop = () => {
      flujo.getTracks().forEach((t) => t.stop())
      setGrabando(false)
      grabadora.current = null
      const duracion = (Date.now() - inicio.current) / 1000
      const blob = new Blob(trozos, { type: (g.mimeType || tipo || 'audio/webm').split(';')[0] })
      if (duracion < 1 || blob.size === 0) {
        avisar('Nota demasiado corta: no se ha guardado.', 'rojo')
        return
      }
      void subir({ blob, duracion })
    }
    grabadora.current = g
    inicio.current = Date.now()
    setSegundos(0)
    setGrabando(true)
    g.start(1000)
  }, [avisar, subir])

  // Contador y corte a los 5 minutos.
  useEffect(() => {
    if (!grabando) return
    const t = setInterval(() => {
      const s = (Date.now() - inicio.current) / 1000
      setSegundos(s)
      if (s >= MAX_SEGUNDOS) parar()
    }, 250)
    return () => clearInterval(t)
  }, [grabando, parar])

  // Botón de la cabecera.
  const ultimaOrden = useRef(grabarAhora)
  useEffect(() => {
    if (grabarAhora === ultimaOrden.current) return
    ultimaOrden.current = grabarAhora
    void empezar()
  }, [grabarAhora, empezar])

  // Al salir de la ficha con la grabación en marcha, se para (y se sube).
  useEffect(() => () => parar(), [parar])

  // ---------------------------------------------------------- Texto
  async function guardarTexto() {
    const t = texto.trim()
    if (!t) return
    const r = await fetch('/api/notas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ leadKey, texto: t }),
    })
    const datos = (await r.json().catch(() => ({}))) as { nota?: Nota; error?: string }
    if (!r.ok || !datos.nota) return avisar(datos.error ?? 'No se pudo guardar la nota.', 'rojo')
    setNotas((n) => [datos.nota!, ...n])
    setTexto('')
    avisar('Nota guardada.', 'verde')
  }

  async function cambiar(id: number, cuerpo: { texto: string } | { reintentar: true }) {
    const r = await fetch(`/api/notas/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    })
    const datos = (await r.json().catch(() => ({}))) as { nota?: Nota; error?: string }
    if (!r.ok || !datos.nota) {
      avisar(datos.error ?? 'No se pudo cambiar la nota.', 'rojo')
      return false
    }
    setNotas((ns) => ns.map((n) => (n.id === id ? datos.nota! : n)))
    return true
  }

  async function borrar(id: number) {
    if (borrarArmado !== id) {
      setBorrarArmado(id)
      setTimeout(() => setBorrarArmado((b) => (b === id ? null : b)), 4000)
      return
    }
    const r = await fetch(`/api/notas/${id}`, { method: 'DELETE' })
    if (!r.ok && r.status !== 404) return avisar('No se pudo borrar la nota.', 'rojo')
    setNotas((ns) => ns.filter((n) => n.id !== id))
    setBorrarArmado(null)
  }

  // ---------------------------------------------------------- Pintar
  if (notasIniciales === null) {
    return (
      <p className="m-0 text-[14px] text-f-tenue">
        Las notas no están disponibles: falta aplicar la migración <span className={MONO}>0004 · notas</span> en Supabase.
      </p>
    )
  }

  return (
    <div className="flex max-w-[720px] flex-col gap-5">
      {/* Grabar */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={grabando ? parar : () => void empezar()}
          disabled={subiendo}
          aria-pressed={grabando}
          className={`flex h-12 cursor-pointer items-center gap-2.5 rounded-[8px] border px-4 text-[15px] font-semibold transition-[filter] hover:brightness-110 disabled:cursor-wait disabled:opacity-50 ${
            grabando ? 'border-f-no bg-f-no text-f-sobre-no' : 'border-f-linea-2 bg-f-alto text-f-tinta'
          }`}
        >
          <span className={`size-2.5 rounded-full ${grabando ? 'animate-pulse bg-f-sobre-no' : 'bg-f-no'}`} />
          {grabando ? `Parar y guardar · ${mmss(segundos)}` : subiendo ? 'Subiendo…' : '🎙 Grabar nota de voz'}
        </button>
        {grabando && <span className="text-[13px] text-f-tenue">Máximo {MAX_SEGUNDOS / 60} min. Solo tu voz: no grabes la llamada.</span>}
        {fallida && !subiendo && (
          <button
            type="button"
            onClick={() => void subir(fallida)}
            className="h-10 cursor-pointer rounded-[8px] border border-f-no-linea px-3 text-[14px] font-semibold text-f-no hover:bg-f-no-fondo"
          >
            ↻ Reintentar subida ({mmss(fallida.duracion)})
          </button>
        )}
      </div>

      {/* Escribir */}
      <div>
        <label htmlFor="nota-nueva" className={`mb-2 block ${ROTULO}`}>
          ✍️ O escríbela
        </label>
        <textarea
          id="nota-nueva"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              void guardarTexto()
            }
          }}
          placeholder="Con quién has hablado, qué le interesa, cuándo volver a llamar…"
          className="h-[68px] w-full resize-y rounded-[8px] border border-f-linea bg-f-campo px-3 py-2.5 text-[14px] leading-[1.45] text-f-tinta outline-none placeholder:text-f-tenue focus:border-f-tenue"
        />
        <div className="mt-2 flex items-center gap-3">
          <button
            type="button"
            onClick={() => void guardarTexto()}
            disabled={!texto.trim()}
            className="h-9 cursor-pointer rounded-[8px] border border-f-linea-2 bg-f-alto-2 px-3.5 text-[14px] font-semibold text-f-tinta hover:bg-f-alto-3 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Añadir nota
          </button>
          <span className={`${MONO} text-[12px] text-f-tenue`}>⌘/Ctrl + Intro</span>
        </div>
      </div>

      {/* Lista */}
      {notas.length === 0 ? (
        <p className="m-0 text-[14px] text-f-tenue">Sin notas todavía.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {notas.map((n) => (
            <li key={n.id} className="border-b border-f-alto-2 py-3">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-f-tenue">
                <span>{n.origen === 'voz' ? '🎙' : '✍️'}</span>
                <span className={MONO}>{fechaHora.format(new Date(n.creadoAt)).replace('.', '')}</span>
                {n.duracionS != null && <span className={MONO}>{mmss(n.duracionS)}</span>}
                {n.editado && <span>· corregida</span>}
                <span className="flex-1" />
                {(n.estado === 'lista' || n.estado === 'error') && editando?.id !== n.id && (
                  <button
                    type="button"
                    onClick={() => setEditando({ id: n.id, texto: n.texto ?? '' })}
                    className="cursor-pointer text-f-enlace hover:underline"
                  >
                    Corregir
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void borrar(n.id)}
                  className={`cursor-pointer hover:underline ${borrarArmado === n.id ? 'font-semibold text-f-no' : 'text-f-tenue'}`}
                >
                  {borrarArmado === n.id ? '¿Seguro? Pulsa otra vez' : 'Borrar'}
                </button>
              </div>

              {editando?.id === n.id ? (
                <div className="mt-2">
                  <textarea
                    value={editando.texto}
                    onChange={(e) => setEditando({ id: n.id, texto: e.target.value })}
                    className="min-h-[90px] w-full resize-y rounded-[8px] border border-f-linea bg-f-campo px-3 py-2.5 text-[14px] leading-[1.45] text-f-tinta outline-none focus:border-f-tenue"
                  />
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        if (await cambiar(n.id, { texto: editando.texto })) setEditando(null)
                      }}
                      className="h-9 cursor-pointer rounded-[8px] border border-f-linea-2 bg-f-alto-2 px-3.5 text-[14px] font-semibold text-f-tinta hover:bg-f-alto-3"
                    >
                      Guardar
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditando(null)}
                      className="h-9 cursor-pointer rounded-[8px] px-3 text-[14px] text-f-tinta-3 hover:text-f-tinta"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : n.estado === 'lista' ? (
                <p className="m-0 mt-1.5 text-[15px] leading-[1.5] whitespace-pre-wrap text-pretty">{n.texto}</p>
              ) : n.estado === 'error' ? (
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[14px] text-f-no">
                  <span>No se pudo transcribir{n.error ? `: ${n.error}` : ''}.</span>
                  <button type="button" onClick={() => void cambiar(n.id, { reintentar: true })} className="cursor-pointer font-semibold hover:underline">
                    ↻ Reintentar
                  </button>
                </div>
              ) : (
                <p className="m-0 mt-1.5 text-[14px] text-f-tenue">
                  {n.estado === 'transcribiendo' ? '⏳ Transcribiendo en tu PC…' : '⏳ Pendiente de transcribir (se hace en tu PC cuando está encendido)'}
                </p>
              )}

              {n.hayAudio && (
                <audio controls preload="none" src={`/api/notas/${n.id}/audio`} className="mt-2 h-9 w-full max-w-[420px]" />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
