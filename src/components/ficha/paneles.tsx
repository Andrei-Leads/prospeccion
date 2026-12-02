'use client'

/**
 * Las cuatro pestañas del lado izquierdo, en el orden del rediseño de Claude
 * Design (22/10/2026): Investigación (abierta por defecto) · Fotos · Reseñas ·
 * Horario. Los datos crudos de Google viven al final de Investigación,
 * plegados.
 *
 * Cada una tiene su estado vacío escrito, y no como adorno: el 16% no tiene
 * fotos propias, el 9% no tiene reseñas y el 20% no tiene horario. El hueco es
 * la vista normal, no la excepción.
 *
 * Rótulos con emoji en una columna fija, como en la terminal: se reconocen de
 * un vistazo sin leer. La mono queda solo para datos (fechas, CIF, códigos).
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { DIAS, type Dia, type Horario } from '@/lib/horario'
import { AVISO_SIN_FOTOS, type Foto, type Fotos } from '@/lib/fotos'
import type { Resenas } from '@/lib/resenas'
import { esEnlace, type Investigacion } from '@/lib/investigacion'
import { DescargarFotos } from './descargar-fotos'

const MONO = 'font-f-mono'

/** Rejilla de rótulo + valor, la misma que el bloque de arriba de la ficha. */
export const REJILLA = 'grid grid-cols-[124px_minmax(0,1fr)] gap-x-5'

export function Rotulo({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`text-[13px] whitespace-nowrap text-f-tenue ${className}`}>{children}</div>
}

function Vacio({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="flex max-w-[560px] flex-col gap-1">
      <span className="text-[14px] font-semibold">{titulo}</span>
      <span className="text-[14px] text-pretty text-f-tinta-3">{texto}</span>
    </div>
  )
}

const sinEsquema = (u: string) => u.replace(/^https?:\/\//, '').replace(/\/$/, '')

function Enlace({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="truncate text-f-enlace hover:underline">
      {children}
    </a>
  )
}

/* ---------------------------------------------------------- Investigación */

const TEXTO_WEB = {
  no: 'No tiene web, comprobado.',
  solo_redes: 'Solo redes o directorios:',
  si: 'Tiene web:',
} as const

export function PanelInvestigacion({
  investigacion: inv,
  crudos,
  crudosAbiertos,
  alternarCrudos,
}: {
  investigacion: Investigacion | null
  crudos: { k: string; v: string }[]
  crudosAbiertos: boolean
  alternarCrudos: () => void
}) {
  return (
    <div className={`${REJILLA} gap-y-[22px] text-[14px] leading-[1.45]`}>
      {inv ? (
        <>
          {inv.otrosNombres.length > 0 && (
            <>
              <Rotulo>👥 Si no está</Rotulo>
              <div className="flex flex-col gap-1.5">
                {inv.otrosNombres.map((n) => (
                  <div key={n.nombre}>
                    <span className="font-semibold">{n.nombre}</span>
                    {n.contexto && <span className="text-f-tinta-3"> · {n.contexto}</span>}
                  </div>
                ))}
              </div>
            </>
          )}

          {(inv.formaJuridica || inv.cif) && (
            <>
              <Rotulo>🏢 Empresa</Rotulo>
              <div className="flex flex-wrap items-baseline gap-x-3.5">
                <span>{inv.formaJuridica ?? 'Forma jurídica sin dato'}</span>
                <span className={`${MONO} text-[13px] text-f-tinta-3`}>{inv.cif ? `CIF ${inv.cif}` : 'CIF sin dato'}</span>
              </div>
            </>
          )}

          <Rotulo>🌐 Web</Rotulo>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-f-tinta-2">{inv.web.tiene ? TEXTO_WEB[inv.web.tiene] : 'Sin comprobar.'}</span>
            {inv.web.urls.map((u) => (
              <Enlace key={u} href={u}>
                {sinEsquema(u)} ↗
              </Enlace>
            ))}
          </div>

          {inv.template && (
            <>
              <Rotulo>🧩 Template</Rotulo>
              <span className={`${MONO} text-[13px] text-f-tinta-2`}>{inv.template}</span>
            </>
          )}

          {inv.notas && (
            <>
              <Rotulo>📝 Notas</Rotulo>
              <p className="m-0 max-w-[680px] text-pretty text-f-tinta-2">{inv.notas}</p>
            </>
          )}

          {inv.fuentes.length > 0 && (
            <>
              <Rotulo>🔗 Fuentes</Rotulo>
              <div className="flex min-w-0 flex-col gap-1 text-f-tinta-3">
                {inv.fuentes.map((f) =>
                  esEnlace(f) ? (
                    <Enlace key={f} href={f}>
                      {sinEsquema(f)}
                    </Enlace>
                  ) : (
                    <span key={f}>{f}</span>
                  ),
                )}
              </div>
            </>
          )}

          {inv.fecha && (
            <>
              <Rotulo>📅 Investigado</Rotulo>
              <span className={`${MONO} text-[13px] text-f-tinta-3`}>{inv.fecha}</span>
            </>
          )}
        </>
      ) : (
        <>
          <Rotulo>🔍 Investigación</Rotulo>
          <Vacio
            titulo="Sin investigar"
            texto="Aún no hay ficha: ni dueño, ni web comprobada, ni servicios. La escriben los agentes en data/fichas/."
          />
        </>
      )}

      <div className="col-span-full h-px bg-f-linea" />

      <Rotulo>🗂️ Datos crudos</Rotulo>
      <div>
        <button
          type="button"
          onClick={alternarCrudos}
          aria-expanded={crudosAbiertos}
          className="cursor-pointer text-[14px] text-f-tinta-3 hover:text-f-tinta"
        >
          {crudosAbiertos ? 'Ocultar ▾' : 'Mostrar ▸'}
        </button>
        {crudosAbiertos && (
          <div className={`${MONO} mt-2.5 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-[18px] gap-y-1 text-[12px] leading-[1.6]`}>
            {crudos.map((r) => (
              <div key={r.k} className="contents">
                <span className="text-f-tenue">{r.k}</span>
                <span className="[overflow-wrap:anywhere] text-f-tinta-2">{r.v}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ Fotos */

/**
 * Una foto de Google. Las URLs de `leads.images` caducan (Google las firma) y
 * entonces dan 403: en vez del icono roto del navegador se dice qué pasa.
 *
 * El error puede llegar ANTES de hidratar (la imagen viene en el HTML del
 * servidor), y ese `onError` se pierde. Por eso también se mira al montar si
 * la imagen ya terminó sin píxeles.
 */
function FotoGoogle({ foto, alFallar }: { foto: Foto; alFallar: (url: string, falla: boolean) => void }) {
  const img = useRef<HTMLImageElement>(null)
  const [rota, setRota] = useState(false)
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    const el = img.current
    if (el && el.complete && el.naturalWidth === 0) {
      setRota(true)
      alFallar(foto.url, true)
    }
  }, [foto.url, intento, alFallar])

  return (
    <div className="relative aspect-[4/3] overflow-hidden rounded-[8px] bg-f-alto">
      {rota ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 rounded-[8px] border border-dashed border-f-linea-2 bg-f-campo p-3 text-center">
          <span className="flex size-7 items-center justify-center rounded-full border border-f-linea-2 text-[14px] text-f-tenue">✕</span>
          <span className="text-[13px] font-semibold text-f-tinta-2">No carga</span>
          <span className="text-[12px] text-f-tenue">El enlace de Google ha caducado</span>
          <button
            type="button"
            onClick={() => {
              setRota(false)
              setIntento((n) => n + 1)
            }}
            className="mt-0.5 h-[26px] cursor-pointer rounded-[6px] border border-f-linea-2 bg-f-alto px-2.5 text-[12px] text-f-tinta-2 hover:text-f-tinta"
          >
            Reintentar
          </button>
        </div>
      ) : (
        <a href={foto.url} target="_blank" rel="noopener noreferrer" className="absolute inset-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={intento}
            ref={img}
            src={foto.url}
            alt={foto.titulo || 'Foto de Google'}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => {
              setRota(true)
              alFallar(foto.url, true)
            }}
            onLoad={() => alFallar(foto.url, false)}
            className="size-full object-cover"
          />
          {foto.titulo && (
            <span className={`${MONO} absolute bottom-2.5 left-2.5 rounded-[4px] bg-f-panel px-1.5 py-0.5 text-[11px] text-f-tenue`}>
              {foto.titulo}
            </span>
          )}
        </a>
      )}
    </div>
  )
}

export function PanelFotos({
  fotos,
  leadKey,
  fichaGoogle,
  appLocal,
}: {
  fotos: Fotos
  leadKey: string
  fichaGoogle: string | null
  appLocal: boolean
}) {
  const [rotas, setRotas] = useState<Set<string>>(() => new Set())

  // Estable: cada FotoGoogle la tiene en las dependencias de su efecto.
  const alFallar = useCallback((url: string, falla: boolean) => {
    setRotas((prev) => {
      if (prev.has(url) === falla) return prev
      const sig = new Set(prev)
      if (falla) sig.add(url)
      else sig.delete(url)
      return sig
    })
  }, [])

  const n = fotos.nPropias
  const cabecera =
    n === 0
      ? 'Ninguna foto propia'
      : `📷 ${n} ${n === 1 ? 'foto propia' : 'fotos propias'} de Google${rotas.size ? ` · ${rotas.size} no ${rotas.size === 1 ? 'carga' : 'cargan'}` : ''}`

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-start gap-3">
        <span className="pt-1.5 text-[14px] text-f-tinta-2">{cabecera}</span>
        <span className="flex-1" />
        {appLocal && <DescargarFotos leadKey={leadKey} />}
      </div>

      {n === 0 ? (
        <div className="flex max-w-[640px] gap-3 rounded-[8px] border border-f-ojo-linea bg-f-ojo-fondo px-4 py-3 text-[14px] text-f-ojo">
          <span>⚠️</span>
          <span className="text-pretty">{AVISO_SIN_FOTOS}</span>
        </div>
      ) : fotos.propias.length === 0 ? (
        // La base ya no guarda las fotos (solo cuántas hay): se miran en Google.
        <div className="flex max-w-[640px] flex-col gap-1 text-[14px] text-f-tinta-2">
          <span>Las fotos no se guardan en la app. Míralas en la ficha de Google.</span>
          {fichaGoogle && (
            <a href={fichaGoogle} target="_blank" rel="noopener noreferrer" className="text-f-enlace hover:underline">
              Abrir ficha de Google ↗
            </a>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-3">
          {fotos.propias.map((f) => (
            <FotoGoogle key={f.url} foto={f} alFallar={alFallar} />
          ))}
        </div>
      )}

      {fotos.streetView.length > 0 && (
        <div className="flex flex-col gap-2 pt-1">
          <span className="text-[13px] text-f-tenue">
            🏠 {fotos.streetView.length} de Street View: la fachada desde la calle, no es su trabajo.
          </span>
          <div className="grid grid-cols-6 gap-2">
            {fotos.streetView.map((f) => (
              <a
                key={f.url}
                href={f.url}
                target="_blank"
                rel="noopener noreferrer"
                className="aspect-[4/3] overflow-hidden rounded-[6px] bg-f-alto opacity-60 grayscale"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.url} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" />
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/* ---------------------------------------------------------------- Reseñas */

const estrellas = (n: number | null) => {
  const llenas = Math.max(0, Math.min(5, Math.round(n ?? 0)))
  return '★★★★★'.slice(0, llenas) + '☆☆☆☆☆'.slice(0, 5 - llenas)
}

export function PanelResenas({
  resenas,
  nota,
  nResenas,
}: {
  resenas: Resenas
  /** Texto ya formateado («4,6»), o null si no hay reseñas. */
  nota: string | null
  nResenas: number
}) {
  if (resenas.lista.length === 0) {
    return (
      <Vacio
        titulo="Ninguna reseña con texto"
        texto="No hay guion de llamada: no sabes qué valoran sus clientes ni cómo habla de él la gente. Tira de categoría y de zona. 9% de la base está así."
      />
    )
  }

  return (
    <div className="flex flex-col">
      <div className="mb-1.5 text-[14px] text-f-tinta-2">
        {nota && (
          <>
            <span className="text-f-ojo">★</span> <span className="font-semibold text-f-tinta">{nota}</span> ·{' '}
          </>
        )}
        {nResenas} reseñas en Google · se muestran {resenas.lista.length}
      </div>
      {resenas.lista.map((r) => (
        <div key={r.id} className="flex max-w-[700px] flex-col gap-1.5 border-b border-f-linea py-3.5">
          <div className="flex items-baseline gap-2.5 text-[14px]">
            <span className="font-semibold">{r.autor}</span>
            {r.nota != null && <span className="text-[12px] tracking-[1px] text-f-ojo">{estrellas(r.nota)}</span>}
            {r.cuando && <span className={`${MONO} text-[12px] text-f-tenue`}>{r.cuando}</span>}
          </div>
          {r.texto && <p className="m-0 text-[14px] leading-[1.5] text-pretty text-f-tinta-2">{r.texto}</p>}
          {r.respuesta && (
            <div className="mt-1 pl-4 text-[13px] leading-[1.5] text-f-tinta-3">
              <span className="text-f-tenue">💬 Respuesta del propietario · </span>
              {r.respuesta}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

/* ---------------------------------------------------------------- Horario */

export function PanelHorario({
  horario,
  atributos,
  diaActual,
}: {
  horario: Horario | null
  atributos: string[]
  diaActual: Dia
}) {
  const manana = DIAS[(DIAS.indexOf(diaActual) + 1) % DIAS.length]

  return (
    <div className="flex flex-col gap-5">
      {!horario ? (
        <Vacio
          titulo="Google no da horario para este negocio"
          texto="No se puede saber si está abierto: llama y averígualo. 20% de la base está así. Si contesta, apunta el horario en las notas del toque."
        />
      ) : (
        <div className="flex max-w-[460px] flex-col">
          {DIAS.map((dia) => {
            const tramos = horario[dia] ?? ['Cerrado']
            const cerrado = tramos.every((t) => /^\s*cerrado\s*$/i.test(t))
            const esHoy = dia === diaActual
            return (
              <div
                key={dia}
                className={`grid grid-cols-[110px_minmax(0,1fr)_auto] items-center gap-3 rounded-[7px] px-3 py-[9px] text-[14px] ${
                  esHoy ? 'bg-f-alto font-semibold' : ''
                }`}
              >
                <span className="capitalize">{dia}</span>
                <span className={`${MONO} text-[13px] font-normal ${cerrado ? 'text-f-tenue' : 'text-f-tinta-2'}`}>
                  {tramos.join(' · ')}
                </span>
                <span className="text-[12px] font-normal text-f-tenue">{esHoy ? 'hoy' : dia === manana ? 'mañana' : ''}</span>
              </div>
            )
          })}
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <Rotulo>🏷️ Atributos de Google</Rotulo>
        <span className="text-[14px] text-f-tinta-3">
          {atributos.length > 0 ? atributos.join(' · ') : 'Sin atributos (27% de la base).'}
        </span>
      </div>
    </div>
  )
}
