'use client'

/**
 * La columna derecha, debajo del estado «¿abierto ahora?»: el teléfono, el
 * resultado del toque y el histórico. Rediseño de Claude Design (22/10/2026).
 *
 * La restricción del diseño era poder registrar el resultado SIN perder de
 * vista el teléfono ni hacer scroll, con 16 resultados posibles. La respuesta
 * es esta: los cinco de siempre en una rejilla fija, y los otros once en un
 * cajón que sube desde debajo del teléfono y tapa el resto, nunca el teléfono.
 *
 * ⚠️ «Guardar» y «Guardar y →» son DOS botones, y avanzar no es automático.
 * En `no_contesta` quieres pasar al siguiente sin pensar; en `interesado`
 * quieres quedarte a terminar de escribir lo que te acaban de decir. Que lo
 * decida el botón que pulsas es más barato que acertar la regla de antemano.
 * ⌘/Ctrl + Intro es «Guardar y →», también desde las notas.
 *
 * ⚠️ El botón del teléfono NO es un enlace `tel:` a secas: es un botón partido
 * con las cuatro vías de marcado y la D de serie. Vive en `./llamar`.
 *
 * ⚠️ ELEGIR NO GUARDA. Pulsar un resultado lo SELECCIONA (y rellena la fecha
 * con la cadencia de ese resultado) y «Guardar» escribe. Así las notas y la
 * fecha viajan con el toque, y una tecla suelta no puede escribir en la base de
 * datos mientras hablas por teléfono.
 *
 * Los irreversibles (los de salida) piden pulsar dos veces el mismo botón o la
 * misma tecla, y esa segunda pulsación GUARDA directamente (sin «Guardar» ni
 * notas obligatorias; decisión de Ysst, 27/11/2026). El «¿Seguro?» se deshace solo a los 4 s: si te lo encuentras
 * armado al volver de otra cosa, una pulsación suelta no debe descartar a nadie.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  GRUPOS,
  N_OTROS,
  PELIGROSOS,
  POR_CODIGO,
  RAPIDOS,
  TODOS,
  proximaFechaPorDefecto,
  tonoResultado,
  type Resultado,
} from '@/lib/resultados'
import type { Negocio, Toque as ToqueHist } from '@/lib/negocio'
import { BotonLlamar } from './llamar'
import type { WebMejorable } from '@/lib/web-mejorable'
import { BotonWebMejorable, CajonWebMejorable } from './web-mejorable'

const MONO = 'font-f-mono'
const ROTULO = 'text-[13px] font-semibold text-f-tinta-3'

export type Tono = 'verde' | 'rojo'

/** Punto de color de un resultado en el histórico y en «Quedaste en». */
export const PUNTO = { si: 'bg-f-si', no: 'bg-f-no', neutro: 'bg-f-tenue' } as const

const ESPERA_CONFIRMAR = 4000

const ES_RAPIDO = new Set(RAPIDOS.map((r) => r.codigo))

/** Clases del botón, de su tecla y su texto según esté normal, armado o elegido. */
function aspecto(r: Resultado, elegido: string | null, pendiente: string | null) {
  const irreversible = PELIGROSOS.has(r.codigo)
  if (pendiente === r.codigo) {
    return {
      boton: 'border-solid border-f-no bg-f-no text-[#1a0d0a]',
      tecla: 'bg-black/20 text-[#1a0d0a]',
      texto: r.tecla ? `¿Seguro? Pulsa ${r.tecla}` : '¿Seguro? Pulsa otra vez',
    }
  }
  if (elegido === r.codigo) {
    return irreversible
      ? { boton: 'border-solid border-f-no bg-f-no-fondo text-f-no', tecla: 'bg-f-no-fondo text-f-no', texto: `✓ ${r.etiqueta}` }
      : { boton: 'border-solid border-f-tinta bg-f-tinta text-f-panel', tecla: 'bg-black/10 text-f-panel', texto: `✓ ${r.etiqueta}` }
  }
  return irreversible
    ? { boton: 'border-dashed border-f-no-linea bg-transparent text-f-no', tecla: 'bg-f-no-fondo text-f-no', texto: r.etiqueta }
    : { boton: 'border-solid border-f-linea-2 bg-f-alto text-f-tinta', tecla: 'bg-f-alto-2 text-f-tinta-3', texto: r.etiqueta }
}

/** Botón de resultado. Vive fuera del componente para no redeclararse en
 *  cada render (react-hooks/static-components). */
function BotonResultado({
  r,
  alto,
  elegido,
  pendiente,
  onElegir,
}: {
  r: Resultado
  alto: string
  elegido: string | null
  pendiente: string | null
  onElegir: (codigo: string) => void
}) {
  const a = aspecto(r, elegido, pendiente)
  return (
    <button
      type="button"
      onClick={() => onElegir(r.codigo)}
      className={`flex ${alto} cursor-pointer items-center gap-2.5 rounded-[8px] border px-3 text-left text-[14px] font-semibold transition-[filter] hover:brightness-110 ${a.boton}`}
    >
      <span
        className={`${MONO} flex size-[22px] flex-none items-center justify-center rounded-[5px] text-[12px] font-medium ${a.tecla} ${r.tecla ? '' : 'opacity-0'}`}
      >
        {r.tecla ?? ''}
      </span>
      <span className="truncate">{a.texto}</span>
    </button>
  )
}

export function PanelToque({
  negocio,
  historico,
  enlaceSiguiente,
  avisar,
  webMejorable,
  webSugerida,
}: {
  negocio: Negocio
  historico: ToqueHist[]
  /** Marca «🌐 Web mejorable» (disco, no es un toque). Ver `./web-mejorable`. */
  webMejorable: WebMejorable | null
  /** Web ya conocida del negocio, para rellenar la marca. */
  webSugerida: string | null
  /** A dónde lleva «Guardar y →», ya con el `?nicho=` puesto. null si es el
   *  último de la cola: entonces ese botón no se pinta. */
  enlaceSiguiente: string | null
  /** El aviso flotante vive en la ficha, centrado abajo. */
  avisar: (texto: string, tono: Tono) => void
}) {
  const router = useRouter()
  const cajaTelefono = useRef<HTMLDivElement>(null)

  const [elegido, setElegido] = useState<string | null>(null)
  const [pendiente, setPendiente] = useState<string | null>(null)
  const [otrosAbierto, setOtrosAbierto] = useState(false)
  const [notas, setNotas] = useState('')
  const [fecha, setFecha] = useState('')
  const [copiado, setCopiado] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [topeOtros, setTopeOtros] = useState(104)
  const [marcaWeb, setMarcaWeb] = useState(webMejorable)
  const [webAbierto, setWebAbierto] = useState(false)
  const cerrarWeb = useCallback(() => setWebAbierto(false), [])

  // El cajón de «otros» arranca justo debajo del teléfono: se mide en vez de
  // fijarse a ojo por si ese bloque cambia de alto.
  useLayoutEffect(() => {
    const el = cajaTelefono.current
    if (el) setTopeOtros(el.offsetTop + el.offsetHeight)
  }, [negocio.leadKey])

  // El «¿Seguro?» se desarma solo.
  useEffect(() => {
    if (!pendiente) return
    const t = setTimeout(() => setPendiente(null), ESPERA_CONFIRMAR)
    return () => clearTimeout(t)
  }, [pendiente])

  // La última versión de `guardar` (ver más abajo): la usan `elegir` y los atajos.
  const guardarRef = useRef<(avanzar?: boolean, forzado?: string) => void>(() => {})

  const elegir = useCallback(
    (codigo: string) => {
      if (!POR_CODIGO.has(codigo)) return

      // Los irreversibles piden una segunda pulsación del MISMO botón.
      if (PELIGROSOS.has(codigo) && pendiente !== codigo) {
        setPendiente(codigo)
        // Solo se abre «Otros» si el botón vive ahí; «No interesado» está en la rejilla.
        setOtrosAbierto(!ES_RAPIDO.has(codigo))
        return
      }

      // Segunda pulsación de un descarte: se guarda YA y pasa al siguiente lead.
      if (PELIGROSOS.has(codigo)) {
        setPendiente(null)
        setOtrosAbierto(false)
        guardarRef.current(true, codigo)
        return
      }

      setElegido(codigo)
      setPendiente(null)
      setOtrosAbierto(false)
      setFecha(proximaFechaPorDefecto(codigo) ?? '')
    },
    [pendiente],
  )

  async function guardar(avanzar = false, forzado?: string) {
    const codigo = forzado ?? elegido
    if (!codigo || guardando) return
    const r = POR_CODIGO.get(codigo)!

    setGuardando(true)
    try {
      const res = await fetch('/api/interaccion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leadKey: negocio.leadKey,
          resultado: codigo,
          notas,
          proximaFecha: fecha || null,
          nIntentosVisto: negocio.crm.nIntentos,
        }),
      })
      const datos = await res.json()

      if (!res.ok) {
        avisar(datos.error ?? 'No se ha podido guardar.', 'rojo')
        return
      }

      setElegido(null)
      setNotas('')
      setFecha('')
      avisar(`Guardado · ${r.etiqueta}`, PELIGROSOS.has(codigo) ? 'rojo' : 'verde')

      // Los descartes (doble pulsación) también avanzan: el aviso rojo
      // «Guardado» confirma que ha cuajado (Ysst, 27/11/2026). Al avanzar no
      // hace falta refrescar: la ficha del siguiente se pide entera al servidor.
      if (avanzar && enlaceSiguiente) router.push(enlaceSiguiente)
      else router.refresh()
    } catch {
      avisar('No hay conexión con el servidor.', 'rojo')
    } finally {
      setGuardando(false)
    }
  }

  // `guardar` cambia en cada render; el atajo siempre llama a la última.
  useLayoutEffect(() => {
    guardarRef.current = guardar
  })

  // Atajos de teclado. Se ignoran mientras se escribe en un campo (en el CRM
  // viejo, pulsar Intro dentro de las notas disparaba «No contesta» en plena
  // llamada), salvo ⌘/Ctrl + Intro, que es justo para guardar desde las notas.
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      const destino = e.target as HTMLElement | null
      const escribiendo = destino?.tagName === 'TEXTAREA' || destino?.tagName === 'INPUT'

      if (e.key === 'Escape') {
        if (otrosAbierto) setOtrosAbierto(false)
        else if (pendiente) setPendiente(null)
        else if (escribiendo) destino?.blur()
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault()
        guardarRef.current(true)
        return
      }
      if (escribiendo || e.metaKey || e.ctrlKey || e.altKey) return

      const r = TODOS.find((x) => x.tecla && x.tecla === e.key)
      if (r) {
        e.preventDefault()
        elegir(r.codigo)
      }
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [elegir, otrosAbierto, pendiente])

  // El botón «Otros» cuenta qué hay elegido o armado dentro del cajón.
  const elegidoEnOtros = elegido && !ES_RAPIDO.has(elegido) ? POR_CODIGO.get(elegido)! : null
  const pendienteEnOtros = pendiente && !ES_RAPIDO.has(pendiente)
  const otros = elegidoEnOtros
    ? {
        clase: PELIGROSOS.has(elegidoEnOtros.codigo)
          ? 'border-solid border-f-no bg-f-no-fondo text-f-no'
          : 'border-solid border-f-tinta bg-f-tinta text-f-panel',
        texto: `✓ ${elegidoEnOtros.etiqueta} · cambiar`,
      }
    : pendienteEnOtros
      ? { clase: 'border-dashed border-f-no bg-transparent text-f-no', texto: 'Confirma en Otros…' }
      : { clase: 'border-dashed border-f-linea-2 bg-transparent text-f-tinta-2', texto: `Otros ${N_OTROS} →` }

  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* ------------------------------------------------------- Teléfono */}
      <div ref={cajaTelefono} className="flex h-[104px] flex-none gap-2 border-b border-f-linea px-5 py-4">
        {negocio.telefonoE164 ? (
          <>
            <BotonLlamar
              telefonoE164={negocio.telefonoE164}
              etiqueta={negocio.telefono ?? `+${negocio.telefonoE164}`}
              onAviso={avisar}
              soloEnlace={!negocio.appLocal}
            />
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(`+${negocio.telefonoE164}`).catch(() => {})
                setCopiado(true)
                setTimeout(() => setCopiado(false), 1500)
              }}
              className="w-[76px] flex-none cursor-pointer rounded-[10px] border border-f-linea-2 bg-f-alto-2 text-[13px] font-semibold text-f-tinta hover:bg-f-alto-3"
            >
              {copiado ? 'Copiado' : 'Copiar'}
            </button>
          </>
        ) : (
          <div className="flex flex-1 flex-col justify-center gap-1 rounded-[10px] border border-dashed border-f-linea-2 px-4">
            <span className="text-[15px] font-semibold">📵 Sin teléfono</span>
            <span className="text-[13px] text-f-tenue">
              No se puede llamar (4% de la base). Descártalo o busca el número por otra vía.
            </span>
          </div>
        )}
      </div>

      {/* -------------------------------------------- Resultado del toque */}
      <div className="flex-none px-5 pt-4">
        <div className="flex items-baseline">
          <span className={ROTULO}>Resultado</span>
          <span className="flex-1" />
          <span className={`${MONO} text-[12px] text-f-tenue`}>teclas 1–4</span>
        </div>
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          {RAPIDOS.map((r) => (
            <BotonResultado
              key={r.codigo}
              r={r}
              alto="h-12"
              elegido={elegido}
              pendiente={pendiente}
              onElegir={elegir}
            />
          ))}
          {N_OTROS > 0 && (
          <button
            type="button"
            onClick={() => {
              setWebAbierto(false)
              setOtrosAbierto(true)
            }}
            className={`flex h-12 cursor-pointer items-center justify-center rounded-[8px] border px-3 text-[14px] font-semibold transition-[filter] hover:brightness-110 ${otros.clase}`}
          >
            <span className="truncate">{otros.texto}</span>
          </button>
          )}
          <BotonWebMejorable
            marca={marcaWeb}
            onAbrir={() => {
              setOtrosAbierto(false)
              setWebAbierto(true)
            }}
          />
        </div>
      </div>

      {/* ------------------------------------------- Notas, fecha, guardar */}
      <div className="flex-none px-5 pt-4">
        <label htmlFor="notas-toque" className={`mb-2 block ${ROTULO}`}>
          📝 Notas
        </label>
        <textarea
          id="notas-toque"
          value={notas}
          onChange={(e) => setNotas(e.target.value)}
          placeholder="Qué ha dicho, con quién has hablado, cuándo volver…"
          className="h-[76px] w-full resize-none rounded-[8px] border border-f-linea bg-f-campo px-3 py-2.5 text-[14px] leading-[1.45] text-f-tinta outline-none placeholder:text-f-tenue focus:border-f-tenue"
        />
      </div>

      <div className="flex-none px-5 pt-3.5 pb-4">
        <label htmlFor="fecha-toque" className={`mb-2 block ${ROTULO}`}>
          📅 Próximo toque
        </label>
        <div className="flex gap-2">
          <input
            id="fecha-toque"
            type="date"
            value={fecha}
            min={hoy}
            onChange={(e) => setFecha(e.target.value)}
            className={`${MONO} h-10 min-w-0 flex-1 rounded-[8px] border border-f-linea bg-f-campo px-2.5 text-[13px] text-f-tinta [color-scheme:dark] outline-none focus:border-f-tenue`}
          />
          <button
            type="button"
            onClick={() => guardar(false)}
            disabled={!elegido || guardando}
            title="Guarda el toque y se queda en esta ficha"
            className="h-10 flex-none cursor-pointer rounded-[8px] border border-f-linea-2 bg-f-alto-2 px-4 text-[14px] font-semibold text-f-tinta hover:bg-f-alto-3 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {guardando ? 'Guardando…' : 'Guardar'}
          </button>
          {enlaceSiguiente && !(elegido && PELIGROSOS.has(elegido)) && (
            <button
              type="button"
              onClick={() => guardar(true)}
              disabled={!elegido || guardando}
              title="Guarda el toque y salta al siguiente de la cola (⌘/Ctrl + Intro)"
              className="h-10 flex-none cursor-pointer rounded-[8px] border border-f-tinta bg-f-tinta px-4 text-[14px] font-semibold text-f-panel hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              {guardando ? '…' : 'Guardar y →'}
            </button>
          )}
        </div>
      </div>

      {/* ------------------------------------------------ Toques anteriores */}
      <div className="flex min-h-0 flex-1 flex-col border-t border-f-linea">
        <div className="flex flex-none items-baseline px-5 pt-3 pb-1.5">
          <span className={ROTULO}>Toques anteriores</span>
          <span className="flex-1" />
          <span className={`${MONO} text-[12px] text-f-tenue`}>
            {historico.length === 0 ? '' : historico.length === 1 ? '1 toque' : `${historico.length} toques`}
          </span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-3.5">
          {historico.length === 0 ? (
            <div className="pt-1 text-[13px] text-f-tenue">Primera llamada. Nadie ha llamado a este número todavía.</div>
          ) : (
            historico.map((h) => {
              const r = h.resultado ? POR_CODIGO.get(h.resultado) : undefined
              const nota = h.notas || h.proximaAccion
              return (
                <div key={h.id} className="grid grid-cols-[56px_minmax(0,1fr)] gap-2.5 border-b border-f-alto-2 py-[9px]">
                  <span className={`${MONO} pt-px text-[12px] text-f-tenue`}>{h.fecha}</span>
                  <div className="flex flex-col gap-0.5">
                    <span className="flex items-center gap-1.5 text-[13px] font-semibold">
                      <span className={`size-[7px] flex-none rounded-full ${PUNTO[tonoResultado(h.resultado)]}`} />
                      {r?.etiqueta ?? h.resultado ?? '—'}
                    </span>
                    <span className="text-[13px] leading-[1.45] text-pretty text-f-tinta-3">{nota || 'Sin nota.'}</span>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>

      {/* ------------------------------------- Cajón de «🌐 Web mejorable» */}
      {webAbierto && (
        <CajonWebMejorable
          leadKey={negocio.leadKey}
          marca={marcaWeb}
          webSugerida={webSugerida}
          tope={topeOtros}
          onCerrar={cerrarWeb}
          onCambio={setMarcaWeb}
          avisar={avisar}
        />
      )}

      {/* ------------------------------------------- Cajón de «los otros» */}
      {otrosAbierto && (
        <div
          role="dialog"
          aria-label="Otros resultados"
          style={{ top: topeOtros }}
          className="absolute inset-x-0 bottom-0 z-10 flex min-h-0 flex-col border-t border-f-linea-2 bg-[#1f1d1b] shadow-[0_-20px_40px_rgba(0,0,0,.45)]"
        >
          <div className="flex flex-none items-center gap-2.5 px-5 pt-3.5 pb-1">
            <span className="text-[15px] font-semibold">Otros resultados</span>
            <span className="flex-1" />
            <span className={`${MONO} rounded-[4px] border border-f-linea-2 px-[5px] py-px text-[11px] text-f-tenue`}>Esc</span>
            <button
              type="button"
              onClick={() => {
                setOtrosAbierto(false)
                setPendiente(null)
              }}
              aria-label="Cerrar"
              className="size-8 cursor-pointer rounded-[7px] border border-f-linea-2 text-[14px] text-f-tinta-2 hover:bg-f-alto-3 hover:text-f-tinta"
            >
              ✕
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-1.5 pb-5">
            {GRUPOS.map((g, i) => (
              <div key={g.nombre}>
                <div className={`mb-2 flex items-baseline ${i === 0 ? 'mt-2.5' : 'mt-5'}`}>
                  <span className={ROTULO}>
                    {g.peligro ? '🗑️' : '🚀'} {g.nombre}
                  </span>
                  <span className="flex-1" />
                  {g.peligro ? (
                    <span className="text-[12px] text-f-tenue">irreversible · doble pulsación</span>
                  ) : (
                    <span className={`${MONO} text-[12px] text-f-tenue`}>teclas 6–0</span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {g.items.map((r) => (
                    <BotonResultado
                      key={r.codigo}
                      r={r}
                      alto="h-[42px]"
                      elegido={elegido}
                      pendiente={pendiente}
                      onElegir={elegir}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
