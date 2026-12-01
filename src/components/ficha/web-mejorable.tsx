'use client'

/**
 * Marca «🌐 Web mejorable» (ver `lib/web-mejorable.ts`), dentro del panel de
 * Resultado, debajo de la rejilla (pedido por Ysst el 23/11/2026).
 *
 * ⚠️ Parece un resultado, pero NO es un toque: no escribe en `interacciones`,
 *    no cuenta como intento ni cambia la etapa. Va al disco por
 *    /api/web-mejorable y se guarda con su propio botón, no con «Guardar».
 *
 * Dos piezas: el botón a lo ancho (`BotonWebMejorable`) y el cajón que sube
 * desde debajo del teléfono, igual que el de «Otros» (`CajonWebMejorable`).
 */

import { useEffect, useState } from 'react'
import { MOTIVOS, type Motivo, type WebMejorable } from '@/lib/web-mejorable'
import type { Tono } from './toque'

const MONO = 'font-f-mono'
const CAMPO =
  'h-10 w-full rounded-[8px] border border-f-linea bg-f-campo px-3 text-[14px] text-f-tinta outline-none placeholder:text-f-tenue focus:border-f-tenue'
const AZUL = 'border-[#33475f] bg-[#152131] text-[#8fb6e0]'

export function BotonWebMejorable({ marca, onAbrir }: { marca: WebMejorable | null; onAbrir: () => void }) {
  return (
    <button
      type="button"
      onClick={onAbrir}
      title="Tiene web, pero rota, anticuada o mala. No cuenta como toque."
      className={`col-span-2 flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[8px] border px-3 text-[14px] font-semibold transition-[filter] hover:brightness-125 ${
        marca ? 'border-solid border-[#8fb6e0] bg-[#152131] text-[#8fb6e0]' : 'border-dashed border-[#33475f] bg-transparent text-[#8fb6e0]'
      }`}
    >
      <span className="truncate">
        {marca ? `✓ 🌐 Web mejorable · ${MOTIVOS[marca.motivo]}` : '🌐 Web mejorable'}
      </span>
    </button>
  )
}

export function CajonWebMejorable({
  leadKey,
  marca,
  webSugerida,
  tope,
  onCerrar,
  onCambio,
  avisar,
}: {
  leadKey: string
  marca: WebMejorable | null
  /** La web que ya conocemos (Google o investigación), para no tener que pegarla. */
  webSugerida: string | null
  /** Dónde empieza el cajón: justo debajo del teléfono, como «Otros». */
  tope: number
  onCerrar: () => void
  onCambio: (marca: WebMejorable | null) => void
  avisar: (texto: string, tono: Tono) => void
}) {
  const [motivo, setMotivo] = useState<Motivo | ''>(marca?.motivo ?? '')
  const [url, setUrl] = useState(marca?.url ?? webSugerida ?? '')
  const [nota, setNota] = useState(marca?.nota ?? '')
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [onCerrar])

  async function enviar(metodo: 'POST' | 'DELETE') {
    if (enviando) return
    if (metodo === 'POST' && !motivo) return avisar('Elige un motivo.', 'rojo')
    setEnviando(true)
    try {
      const r = await fetch('/api/web-mejorable', {
        method: metodo,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(metodo === 'POST' ? { leadKey, motivo, url, nota } : { leadKey }),
      })
      const datos = (await r.json()) as { marca?: WebMejorable; error?: string }
      if (!r.ok) {
        avisar(datos.error ?? 'No se pudo guardar.', 'rojo')
      } else {
        onCambio(metodo === 'POST' ? (datos.marca ?? null) : null)
        avisar(metodo === 'POST' ? 'Marcado: web mejorable' : 'Marca quitada', 'verde')
        onCerrar()
      }
    } catch {
      avisar('No hay respuesta del servidor.', 'rojo')
    }
    setEnviando(false)
  }

  return (
    <div
      role="dialog"
      aria-label="Web mejorable"
      style={{ top: tope }}
      className="absolute inset-x-0 bottom-0 z-10 flex min-h-0 flex-col border-t border-f-linea-2 bg-[#1f1d1b] shadow-[0_-20px_40px_rgba(0,0,0,.45)]"
    >
      <div className="flex flex-none items-center gap-2.5 px-5 pt-3.5 pb-1">
        <span className="text-[15px] font-semibold text-[#8fb6e0]">🌐 Web mejorable</span>
        <span className="flex-1" />
        <span className={`${MONO} rounded-[4px] border border-f-linea-2 px-[5px] py-px text-[11px] text-f-tenue`}>Esc</span>
        <button
          type="button"
          onClick={onCerrar}
          aria-label="Cerrar"
          className="size-8 cursor-pointer rounded-[7px] border border-f-linea-2 text-[14px] text-f-tinta-2 hover:bg-f-alto-3 hover:text-f-tinta"
        >
          ✕
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pt-2 pb-5">
        <span className="text-[13px] text-pretty text-f-tenue">
          Tiene web, pero se le puede vender una mejor. No cuenta como toque ni cambia la etapa: sale en «🌐 Webs a
          mejorar» de la lista.
          {marca && <span className={MONO}> · marcado el {marca.fecha}</span>}
        </span>

        <div>
          <span className="mb-2 block text-[13px] font-semibold text-f-tinta-3">¿Qué le pasa?</span>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(MOTIVOS) as Motivo[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMotivo(m)}
                className={`flex h-[42px] cursor-pointer items-center rounded-[8px] border px-3 text-left text-[14px] font-semibold ${
                  motivo === m ? 'border-[#8fb6e0] bg-[#8fb6e0] text-f-panel' : `border-solid ${AZUL} hover:brightness-125`
                }`}
              >
                <span className="truncate">{motivo === m ? `✓ ${MOTIVOS[m]}` : MOTIVOS[m]}</span>
              </button>
            ))}
          </div>
        </div>

        <label className="block">
          <span className="mb-2 block text-[13px] font-semibold text-f-tinta-3">Su web</span>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="ejemplo.es (opcional)" className={`${CAMPO} ${MONO}`} />
        </label>

        <label className="block">
          <span className="mb-2 block text-[13px] font-semibold text-f-tinta-3">Nota</span>
          <textarea
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            placeholder="Qué falla, qué le ofrecerías… (opcional)"
            className="h-[70px] w-full resize-none rounded-[8px] border border-f-linea bg-f-campo px-3 py-2.5 text-[14px] leading-[1.45] text-f-tinta outline-none placeholder:text-f-tenue focus:border-f-tenue"
          />
        </label>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => enviar('POST')}
            disabled={enviando}
            className="h-10 flex-1 cursor-pointer rounded-[8px] border border-[#8fb6e0] bg-[#8fb6e0] px-4 text-[14px] font-semibold text-f-panel hover:brightness-110 disabled:cursor-wait disabled:opacity-60"
          >
            {enviando ? 'Guardando…' : marca ? 'Guardar cambios' : 'Marcar'}
          </button>
          {marca && (
            <button
              type="button"
              onClick={() => enviar('DELETE')}
              disabled={enviando}
              className="h-10 flex-none cursor-pointer rounded-[8px] border border-f-linea-2 bg-f-alto-2 px-4 text-[14px] font-semibold text-f-tinta-2 hover:text-f-no disabled:cursor-wait disabled:opacity-60"
            >
              Quitar marca
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
