'use client'

/**
 * Pestaña «📊 Web» de la ficha: cómo va la web del lead en un móvil, la nota de
 * PageSpeed, los emails y la captura. Datos de `scripts/metricas_web.py`
 * (ver `lib/metricas-web.ts`).
 *
 * Es munición para la llamada: «su web tarda 6 s en verse en el móvil y Google
 * le pone un 34». Por eso cada número lleva su semáforo con los umbrales de
 * Google, no solo la cifra.
 */

import {
  megas,
  segundos,
  semaforoCls,
  semaforoLcp,
  semaforoNota,
  semaforoPeso,
  type MetricasWeb,
  type Semaforo,
} from '@/lib/metricas-web'
import { REJILLA, Rotulo } from './paneles'

const MONO = 'font-f-mono'
const TINTA: Record<Semaforo, string> = { bien: 'text-f-si', regular: 'text-f-ojo', mal: 'text-f-no' }
const PUNTO: Record<Semaforo, string> = { bien: 'bg-f-si', regular: 'bg-f-ojo', mal: 'bg-f-no' }

function Dato({ etiqueta, valor, s, nota }: { etiqueta: string; valor: string; s: Semaforo | null; nota?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-[8px] border border-f-linea bg-f-alto px-3 py-2">
      <span className="text-[12px] text-f-tenue">{etiqueta}</span>
      <span className={`flex items-center gap-1.5 text-[18px] font-semibold ${s ? TINTA[s] : 'text-f-tinta-2'}`}>
        {s && <span className={`size-2 flex-none rounded-full ${PUNTO[s]}`} />}
        {valor}
      </span>
      {nota && <span className="text-[11.5px] text-f-tenue">{nota}</span>}
    </div>
  )
}

export function PanelWeb({ metricas: m, leadKey }: { metricas: MetricasWeb | null; leadKey: string }) {
  if (!m) {
    return (
      <div className="flex flex-col gap-1.5 pt-2 text-[14px]">
        <span className="font-semibold">Su web aún no se ha medido.</span>
        <span className={`${MONO} text-[13px] text-f-tenue`}>
          venv/bin/python scripts/metricas_web.py {leadKey}
        </span>
      </div>
    )
  }
  const v = m.movil
  const ps = m.pagespeed

  return (
    <div className="flex gap-6">
      <div className={`${REJILLA} min-w-0 flex-1 content-start gap-y-[20px] text-[14px] leading-[1.45]`}>
        <Rotulo>✉️ Email</Rotulo>
        <div className="flex flex-col gap-1">
          {m.emails.length ? (
            m.emails.map((e) => (
              <a key={e} href={`mailto:${e}`} className={`${MONO} text-[14px] text-f-enlace hover:underline`}>
                {e}
              </a>
            ))
          ) : (
            <span className="text-f-tenue">No se ha encontrado ninguno en su web.</span>
          )}
        </div>

        <Rotulo>🌐 Carga</Rotulo>
        <div className="flex flex-col gap-0.5">
          {v.carga === false ? (
            <span className="font-semibold text-f-no">No carga{v.error ? `: ${v.error}` : ''}</span>
          ) : (
            <span className="text-f-tinta-2">
              {v.https === false ? '⚠️ Sin HTTPS (Chrome la marca como «No seguro»)' : '🔒 Con HTTPS'}
              {v.cabeEnMovil === false && ' · ⚠️ no cabe en la pantalla del móvil'}
            </span>
          )}
          {m.url && (
            <a href={m.url} target="_blank" rel="noopener noreferrer" className={`${MONO} text-[13px] text-f-enlace hover:underline`}>
              {m.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')} ↗
            </a>
          )}
        </div>

        <Rotulo className="pt-2">📱 En el móvil</Rotulo>
        <div className="grid grid-cols-3 gap-2">
          <Dato
            etiqueta="Se ve lo principal (LCP)"
            valor={v.lcpMs !== null ? segundos(v.lcpMs) : '—'}
            s={v.lcpMs !== null ? semaforoLcp(v.lcpMs) : null}
            nota="Google: bien ≤ 2,5 s"
          />
          <Dato etiqueta="Carga completa" valor={v.cargaMs !== null ? segundos(v.cargaMs) : '—'} s={null} />
          <Dato
            etiqueta="Saltos al cargar (CLS)"
            valor={v.cls !== null ? v.cls.toFixed(2).replace('.', ',') : '—'}
            s={v.cls !== null ? semaforoCls(v.cls) : null}
            nota="Google: bien ≤ 0,1"
          />
          <Dato
            etiqueta="Peso de la portada"
            valor={v.pesoKb !== null ? megas(v.pesoKb) : '—'}
            s={v.pesoKb !== null ? semaforoPeso(v.pesoKb) : null}
          />
          <Dato etiqueta="Peticiones" valor={v.peticiones !== null ? String(v.peticiones) : '—'} s={null} />
          <Dato etiqueta="Responde el servidor" valor={v.ttfbMs !== null ? segundos(v.ttfbMs) : '—'} s={null} />
        </div>

        <Rotulo className="pt-2">⚡ PageSpeed</Rotulo>
        {ps ? (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  ['Rendimiento', ps.rendimiento],
                  ['SEO', ps.seo],
                  ['Accesibilidad', ps.accesibilidad],
                  ['Buenas prácticas', ps.buenasPracticas],
                ] as const
              ).map(([e, n]) => (
                <Dato key={e} etiqueta={e} valor={n !== null ? String(n) : '—'} s={n !== null ? semaforoNota(n) : null} />
              ))}
            </div>
            {ps.informe && (
              <a href={ps.informe} target="_blank" rel="noopener noreferrer" className="text-[13px] text-f-enlace hover:underline">
                Abrir el informe de Google (lo puede ver el cliente) ↗
              </a>
            )}
          </div>
        ) : (
          <span className="text-f-tenue">Sin nota{m.pagespeedError ? ` (${m.pagespeedError})` : ''}.</span>
        )}

        {m.fecha && (
          <>
            <Rotulo>🗓️ Medido</Rotulo>
            <span className={`${MONO} text-[13px] text-f-tenue`}>
              {m.fecha} · una medición desde aquí: orientativa
            </span>
          </>
        )}
      </div>

      {m.captura && (
        <a href={`/api/captura/${encodeURIComponent(leadKey)}`} target="_blank" rel="noopener noreferrer" className="flex-none">
          {/* eslint-disable-next-line @next/next/no-img-element -- captura local servida por la API */}
          <img
            src={`/api/captura/${encodeURIComponent(leadKey)}`}
            alt="Su web en un móvil"
            className="w-[190px] rounded-[10px] border border-f-linea-2"
          />
        </a>
      )}
    </div>
  )
}
