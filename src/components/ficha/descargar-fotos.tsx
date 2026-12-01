'use client'

/**
 * Botón «Descargar fotos»: baja la galería completa de la ficha de Google
 * (POST /api/fotos → scripts/fotos_ficha.py) y abre la carpeta al terminar.
 *
 * Tarda de 20 s a 1 min, así que el botón se bloquea mientras tanto y el
 * resultado se queda escrito debajo: no es un aviso que se pierde a los 3 s.
 */

import { useState } from 'react'

const MONO = 'font-f-mono'

type Resultado = {
  estado: 'ok' | 'sesion' | 'parcial' | 'error'
  bajadas?: number
  carpeta?: string | null
  salida?: string
  error?: string
}

const TEXTO: Record<Resultado['estado'], (r: Resultado) => string> = {
  ok: (r) => `✓ ${r.bajadas} fotos en ${r.carpeta}`,
  sesion: (r) =>
    `⚠ Sesión de Google caducada: solo ${r.bajadas} fotos. ` +
    'Ejecuta en la raíz del repo: venv/bin/python scripts/fotos_ficha.py --login',
  parcial: (r) => `⚠ Descarga incompleta (se acabó el tiempo): ${r.bajadas} fotos en ${r.carpeta}`,
  error: (r) => `✗ ${r.error ?? 'Falló la descarga.'}`,
}

export function DescargarFotos({ leadKey }: { leadKey: string }) {
  const [bajando, setBajando] = useState(false)
  const [resultado, setResultado] = useState<Resultado | null>(null)

  async function descargar() {
    if (bajando) return
    setBajando(true)
    setResultado(null)
    try {
      const r = await fetch('/api/fotos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadKey }),
      })
      const datos = (await r.json()) as Resultado
      setResultado(r.ok ? datos : { ...datos, estado: 'error' })
    } catch {
      setResultado({ estado: 'error', error: 'No hay respuesta del servidor.' })
    }
    setBajando(false)
  }

  const tono =
    resultado?.estado === 'ok' ? 'text-f-si' : resultado?.estado === 'error' ? 'text-f-no' : 'text-f-ojo'

  return (
    <div className="flex max-w-[420px] flex-col items-end gap-1.5">
      <button
        type="button"
        onClick={descargar}
        disabled={bajando}
        className="h-8 cursor-pointer rounded-[7px] border border-f-linea-2 bg-f-alto px-3 text-[13px] font-medium text-f-tinta hover:bg-f-alto-2 disabled:cursor-wait disabled:opacity-60"
      >
        {bajando ? 'Descargando… (hasta 1 min)' : 'Descargar fotos'}
      </button>
      {resultado && (
        <div className="flex flex-col items-end gap-1 text-right">
          <span className={`${MONO} text-[12px] ${tono}`}>{TEXTO[resultado.estado](resultado)}</span>
          {resultado.estado === 'error' && resultado.salida && (
            <pre className={`${MONO} max-h-40 overflow-auto whitespace-pre-wrap text-[11px] text-f-tenue`}>
              {resultado.salida}
            </pre>
          )}
        </div>
      )}
    </div>
  )
}
