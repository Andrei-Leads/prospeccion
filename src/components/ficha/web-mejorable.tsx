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
import { Ic } from '@/components/v2/ic'

export type Tono = 'verde' | 'rojo'


export function BotonWebMejorable({ marca, onAbrir }: { marca: WebMejorable | null; onAbrir: () => void }) {
  return (
    <button
      type="button"
      className="btn"
      onClick={onAbrir}
      style={{
        width: '100%',
        height: 40,
        borderStyle: marca ? 'solid' : 'dashed',
        borderColor: 'var(--f-enlace)',
        color: 'var(--f-enlace)',
        background: 'transparent',
      }}
    >
      <Ic n="globe" t="s" />
      <span className="ell">{marca ? `✓ Web mejorable · ${MOTIVOS[marca.motivo]}` : 'Web mejorable'}</span>
    </button>
  )
}

export function CajonWebMejorable({
  leadKey,
  marca,
  webSugerida,
  onCerrar,
  onCambio,
  avisar,
}: {
  leadKey: string
  marca: WebMejorable | null
  /** La web que ya conocemos (Google o investigación), para no tener que pegarla. */
  webSugerida: string | null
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
      className="float"
      role="dialog"
      aria-label="Web mejorable"
      style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, display: 'flex', flexDirection: 'column', gap: 14, zIndex: 8 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Ic n="globe" className="ce" />
        <h3 style={{ fontSize: 15, fontWeight: 600 }}>Web mejorable</h3>
        <span className="kbd" style={{ marginLeft: 'auto' }}>Esc</span>
        <button type="button" className="btn g ico sm" aria-label="Cerrar" onClick={onCerrar} style={{ width: 28 }}>
          <Ic n="x" t="s" />
        </button>
      </div>
      <p className="t3" style={{ fontSize: 13 }}>No cuenta como toque ni cambia la etapa: sale en «Webs a mejorar».</p>
      <div>
        <div className="sh">¿Qué le pasa?</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          {(Object.keys(MOTIVOS) as Motivo[]).map((m) => (
            <button key={m} type="button" className={motivo === m ? 'pill on' : 'pill'} aria-pressed={motivo === m} onClick={() => setMotivo(m)}>
              {MOTIVOS[m]}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className="sh" style={{ display: 'block' }} htmlFor="suweb">Su web</label>
        <input id="suweb" className="inp" placeholder="ejemplo.es (opcional)" value={url} onChange={(e) => setUrl(e.target.value)} />
      </div>
      <div>
        <label className="sh" style={{ display: 'block' }} htmlFor="wnota">Nota</label>
        <textarea id="wnota" className="inp" rows={3} placeholder="Qué falla, qué le ofrecerías… (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} />
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="btn p lg" style={{ flex: 1 }} disabled={enviando} onClick={() => enviar('POST')}>
          {enviando ? 'Guardando…' : 'Marcar'}
        </button>
        <button type="button" className="btn lg" disabled={!marca || enviando} onClick={() => enviar('DELETE')}>
          Quitar marca
        </button>
      </div>
    </div>
  )
}
