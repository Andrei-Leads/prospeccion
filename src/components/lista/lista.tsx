'use client'

/**
 * La lista de llamadas: elegir el oficio del día y ver a quién toca llamar.
 *
 * Del lienzo de Claude Design NO se porta la barra de demostración de arriba
 * (los cuatro estados de ejemplo, el selector «hoy / mes 2» y la leyenda de
 * colores): es andamiaje del artboard para poder enseñar los estados sin datos
 * reales. Tampoco el toast de «abriendo ficha», que ahí sustituía a una
 * navegación que el lienzo no podía hacer — aquí la fila navega de verdad.
 *
 * La búsqueda se hace en el cliente sobre la lista ya cargada: el oficio más
 * grande son 158 filas, así que no compensa ir al servidor por cada tecla.
 */

import { createContext, useContext, useMemo, useState } from 'react'
import Link from 'next/link'
import { colorHorario, detalleCorto, etiquetaHorario } from '@/lib/horario'
import { escribirOrden, siguienteOrden, type Campo, type Orden } from '@/lib/orden'
import type { FilaLista, CitaPendiente, Tramos } from '@/lib/lista'
import { baseLista, seccionUrl, type Seccion } from '@/lib/seccion'

/** La sección en la que se está (sin web / con web). La leen todos los enlaces
 *  de esta pantalla, para que ninguno te saque de ella sin querer. */
const SeccionCtx = createContext<Seccion>('sin_web')
const useSeccion = () => useContext(SeccionCtx)

/** Enlace a la lista de un oficio dentro de la sección. */
const enlaceOficio = (seccion: Seccion, nicho: string) => `${baseLista(seccion)}?nicho=${encodeURIComponent(nicho)}`

const MONO = 'font-mono'
const ROTULO = `${MONO} text-[10.5px] tracking-[.13em] text-apagado uppercase`

/** Anchos de columna. Cabecera y filas leen de aquí para no descuadrarse. */
const COL = {
  tel: 'w-[136px] flex-none',
  resenas: 'w-[118px] flex-none',
  ahora: 'w-[186px] flex-none',
  senales: 'w-[150px] flex-none',
  etapa: 'w-[130px] flex-none',
  compromiso: 'w-[92px] flex-none',
  web: 'w-[170px] flex-none',
}

/** Punto del semáforo. El 24 h va hueco y el «sin horario» discontinuo: son los
 *  dos estados que no significan «así de bien/mal está», sino otra cosa. */
const PUNTO = {
  verde:   'bg-verde border-verde',
  ambar:   'bg-ambar border-ambar',
  naranja: 'bg-naranja border-naranja',
  rojo:    'bg-rojo border-rojo',
  gris:    'bg-transparent border-dashed border-gris-borde',
} as const

const TINTA_ESTADO = {
  verde:   'text-verde-tinta',
  ambar:   'text-ambar-tinta',
  naranja: 'text-naranja-tinta',
  rojo:    'text-rojo-tinta',
  gris:    'text-tinta-3',
} as const

/**
 * Las etapas del embudo, con más contraste cuanto más avanzada.
 *
 * ⚠️ Son las que produce la vista `lead_estado`, no los códigos de resultado.
 *    No se confundan: `no_contesta` y `pide_info` son RESULTADOS de un toque;
 *    la etapa que dejan es `en_cadencia` y `contactado`. `descartado` y
 *    `no_llamar` no llegan aquí —`cola_llamadas` los excluye— pero están para
 *    que ninguna etapa caiga en el estilo por defecto sin querer.
 */
const ETAPA = {
  nuevo:              'text-apagado bg-sello border-borde-suave',
  en_cadencia:        'text-tenue bg-sello border-borde-suave',
  contactado:         'text-tinta-2 bg-panel-3 border-borde-fuerte',
  interesado:         'text-verde-tinta bg-verde-fondo border-veredicto-verde-borde',
  web_en_construccion:'text-enlace bg-azul-fondo border-azul-borde',
  meet_agendado:      'text-sobre-color bg-verde border-verde',
  meet_realizado:     'text-sobre-color bg-verde border-verde',
  cliente:            'text-sobre-tinta bg-tinta border-tinta',
  upsell_ofrecido:    'text-sobre-tinta bg-tinta border-tinta',
  upsell_vendido:     'text-sobre-tinta bg-tinta border-tinta',
  descartado:         'text-rojo bg-rojo-fondo border-rojo-borde',
  no_llamar:          'text-rojo bg-rojo-fondo border-rojo-borde',
} as const

const etapaClase = (e: string) =>
  ETAPA[e as keyof typeof ETAPA] ?? ETAPA.nuevo

function url(seccion: Seccion, nicho: string | null, orden: string | null, leadKey?: string) {
  const q = new URLSearchParams()
  if (nicho) q.set('nicho', nicho)
  if (orden) q.set('orden', orden)
  // La ficha es la misma para las dos secciones; `?seccion=` le dice de qué
  // cola sacar el anterior y el siguiente.
  const s = seccionUrl(seccion)
  if (leadKey && s) q.set('seccion', s)
  const cola = q.toString()
  const base = leadKey ? `/negocio/${encodeURIComponent(leadKey)}` : baseLista(seccion)
  return cola ? `${base}?${cola}` : base
}

/**
 * Cabecera pulsable. Primer clic: lo mejor arriba. Segundo: al revés. Tercero:
 * se apaga y vuelve el orden de la cola, que es la recomendación del sistema.
 *
 * ⚠️ Es un enlace, no un botón con estado: el orden viaja en la URL porque las
 *    flechas ← → de la ficha tienen que recorrer exactamente esta secuencia.
 */
function Cabecera({
  campo,
  etiqueta,
  ancho,
  nicho,
  orden,
}: {
  campo: Campo
  etiqueta: string
  ancho: string
  nicho: string
  orden: Orden
}) {
  const seccion = useSeccion()
  const activo = orden?.campo === campo
  const siguiente = siguienteOrden(orden, campo)
  const flecha = activo ? (orden.desc ? '↓' : '↑') : '↕'

  return (
    <Link
      href={url(seccion, nicho, escribirOrden(siguiente))}
      scroll={false}
      title={
        !activo
          ? `Ordenar por ${etiqueta.toLowerCase()}`
          : orden.desc
            ? 'Pulsa otra vez para invertirlo'
            : 'Pulsa otra vez para volver al orden de la cola'
      }
      className={`${ancho} inline-flex items-center gap-1 no-underline ${
        activo ? 'text-tinta' : 'text-fantasma hover:text-tenue-2'
      }`}
    >
      {etiqueta}
      <span className={activo ? 'text-verde' : 'text-borde-fuerte'}>{flecha}</span>
    </Link>
  )
}

/** Barra de progreso del oficio en la barra lateral. Fuera del componente para
 *  que React no la trate como un tipo nuevo en cada render. */
function BotonOficio({
  nicho,
  total,
  mayor,
  activo,
  fuerte,
}: {
  nicho: string
  total: number
  mayor: number
  activo: boolean
  fuerte: boolean
}) {
  const seccion = useSeccion()
  return (
    <Link
      href={enlaceOficio(seccion, nicho)}
      className={`block w-full rounded-[5px] px-2.5 pt-2 pb-2.5 no-underline ${
        activo ? 'bg-tinta text-sobre-tinta' : 'text-tinta-3 hover:bg-fila-hover'
      }`}
    >
      <span className="flex w-full items-baseline gap-2">
        <span className={`flex-1 text-left text-[13.5px] ${activo ? 'font-bold' : 'font-medium'}`}>
          {nicho}
        </span>
        <span
          className={`${MONO} text-[13px] ${
            activo ? 'text-sobre-tinta' : fuerte ? 'text-tenue' : 'text-apagado'
          }`}
        >
          {total}
        </span>
      </span>
      <span className="mt-[7px] block h-0.5 w-full rounded-sm bg-sello">
        <span
          style={{ width: `${Math.max(2, Math.round((total / mayor) * 100))}%` }}
          className={`block h-0.5 rounded-sm ${
            activo ? 'bg-sobre-tinta' : fuerte ? 'bg-verde-medio' : 'bg-pista'
          }`}
        />
      </span>
    </Link>
  )
}

/** Los dos botones de arriba del sidebar: cada uno lleva a su pantalla. */
function BotonesSeccion({ seccion, totales }: { seccion: Seccion; totales: Record<Seccion, number> }) {
  const botones: { s: Seccion; etiqueta: string; sub: string }[] = [
    { s: 'sin_web', etiqueta: 'Sin web', sub: 'web gratis' },
    { s: 'con_web', etiqueta: 'Con web', sub: 'rediseño' },
  ]
  return (
    <div className="grid flex-none grid-cols-2 gap-1.5 border-b border-borde-suave px-3 pt-3 pb-3">
      {botones.map((b) => {
        const activo = b.s === seccion
        return (
          <Link
            key={b.s}
            href={baseLista(b.s)}
            aria-current={activo ? 'page' : undefined}
            className={`flex flex-col gap-0.5 rounded-[5px] border px-2.5 py-2 no-underline ${
              activo ? 'border-tinta bg-tinta text-sobre-tinta' : 'border-borde-suave text-tinta-3 hover:border-tenue-3'
            }`}
          >
            <span className="flex items-baseline justify-between gap-2">
              <span className={`text-[13.5px] whitespace-nowrap ${activo ? 'font-bold' : 'font-medium'}`}>
                {b.s === 'con_web' ? '🌐 ' : ''}
                {b.etiqueta}
              </span>
              <span className={`${MONO} text-[12px] ${activo ? '' : 'text-apagado'}`}>{totales[b.s]}</span>
            </span>
            <span className={`${MONO} text-[10px] tracking-[.08em] uppercase ${activo ? 'opacity-70' : 'text-fantasma'}`}>
              {b.sub}
            </span>
          </Link>
        )
      })}
    </div>
  )
}

export function ListaLlamadas(props: Parameters<typeof Pantalla>[0] & { seccion: Seccion }) {
  return (
    <SeccionCtx.Provider value={props.seccion}>
      <Pantalla {...props} />
    </SeccionCtx.Provider>
  )
}

function Pantalla({
  totales,
  tramos,
  nicho,
  filas,
  agenda,
  orden,
  ordenUrl,
  toquesHoy,
  ahora,
}: {
  /** Pendientes de cada sección, para los botones del sidebar. */
  totales: Record<Seccion, number>
  tramos: Tramos
  /** null = todavía no se ha elegido oficio. */
  nicho: string | null
  filas: FilaLista[]
  agenda: CitaPendiente[]
  orden: Orden
  /** El mismo orden en forma de URL, para colgarlo de los enlaces. */
  ordenUrl: string | null
  toquesHoy: number
  /** «lun 31 ago · 10:20», ya formateado en el servidor. */
  ahora: string
}) {
  const seccion = useSeccion()
  const [busqueda, setBusqueda] = useState('')
  const [soloEmail, setSoloEmail] = useState(false)

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    const base = soloEmail ? filas.filter((f) => f.metricas?.email) : filas
    if (!q) return base
    // Con tres dígitos o más se busca por teléfono: es el caso de «me devuelven
    // la llamada y solo tengo el número en la pantalla del móvil».
    const digitos = q.replace(/\D/g, '')
    const aguja = digitos.length >= 3 ? digitos : q
    return base.filter((f) => f.buscable.includes(aguja))
  }, [filas, busqueda, soloEmail])

  const buscando = busqueda.trim().length > 0 || soloEmail
  const agotado = nicho !== null && filas.length === 0
  const sinResultados = buscando && visibles.length === 0 && filas.length > 0

  return (
    <main className="flex min-h-screen flex-col items-center gap-3.5 bg-lienzo px-[22px] pt-[22px] pb-10">
      <div className="flex h-[920px] w-[1560px] flex-col overflow-hidden border border-border bg-card">
        {/* ------------------------------------------------------- La barra */}
        <header className="flex h-14 flex-none items-center justify-between border-b border-borde-suave bg-barra pr-[18px] pl-5">
          <div className={`${MONO} flex items-center gap-3.5 text-[11px] tracking-[.08em] text-tenue-2`}>
            <span className="font-semibold tracking-[.16em] text-tinta uppercase">Prospección</span>
            <span className="text-fantasma">·</span>
            <span>{ahora}</span>
            <span className="text-fantasma">·</span>
            <span>{tramos.totalPendientes} pendientes</span>
          </div>
          <div className="flex items-center gap-3.5">
            {/* Kanban de los leads con web (02/12/2026). */}
            <Link
              href="/tickets"
              className="rounded-[4px] border border-borde-fuerte bg-panel px-2.5 py-[5px] text-[12.5px] text-tinta-2 no-underline hover:border-tenue-2"
            >
              Tickets
            </Link>
            <Link
              href={seccion === 'con_web' ? '/webs-mejorables?desde=con-web' : '/webs-mejorables'}
              className="mr-2 rounded-[4px] border border-azul-borde bg-azul-fondo px-2.5 py-[5px] text-[12.5px] text-enlace no-underline hover:border-enlace"
            >
              🌐 Webs a mejorar
            </Link>
            <div className="flex h-[22px] items-end gap-[3px]">
              {Array.from({ length: 12 }, (_, i) => (
                <span
                  key={i}
                  style={{ height: i < toquesHoy ? `${14 + (i % 3) * 4}px` : '10px' }}
                  className={`w-[7px] rounded-[1.5px] ${i < toquesHoy ? 'bg-verde' : 'bg-pista-2'}`}
                />
              ))}
            </div>
            <div className="flex items-baseline gap-2">
              <span
                className={`${MONO} text-[26px] leading-none font-medium ${
                  toquesHoy > 0 ? 'text-tinta' : 'text-tenue'
                }`}
              >
                {toquesHoy}
              </span>
              <div className="flex flex-col gap-px">
                <span className={`${MONO} text-[10.5px] tracking-[.13em] text-tenue-2 uppercase`}>
                  toques hoy
                </span>
                <span className="text-[11.5px] text-apagado">
                  {toquesHoy > 0 ? 'sigue la tanda' : 'tanda sin empezar'}
                </span>
              </div>
            </div>
          </div>
        </header>

        <div className="flex min-h-0 flex-1">
          {/* --------------------------------------------- Los oficios */}
          <nav className="flex w-[272px] min-h-0 flex-none flex-col border-r border-borde-suave bg-lateral">
            <BotonesSeccion seccion={seccion} totales={totales} />
            <div className="flex flex-none flex-col gap-[3px] px-4 pt-[15px] pb-[11px]">
              <span className={ROTULO}>Oficio de hoy</span>
              <span className="text-[12.5px] text-pretty text-tenue-2">
                {tramos.tanda.length + tramos.corta.length + tramos.residuales.length} oficios · lo
                demás depende de esto
              </span>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-3 pb-4">
              {[
                { nombre: 'Para una tanda entera', items: tramos.tanda, fuerte: true },
                { nombre: 'Cola corta · un rato', items: tramos.corta, fuerte: false },
              ]
                .filter((g) => g.items.length > 0)
                .map((g) => (
                  <div key={g.nombre} className="flex flex-col gap-[5px]">
                    <div className="flex items-center gap-2 px-1">
                      <span className={`${MONO} text-[9.5px] tracking-[.14em] text-fantasma uppercase`}>
                        {g.nombre}
                      </span>
                      <span className="h-px flex-1 bg-sello" />
                    </div>
                    {g.items.map((o) => (
                      <BotonOficio
                        key={o.nicho}
                        nicho={o.nicho}
                        total={o.total}
                        mayor={tramos.mayor}
                        activo={o.nicho === nicho}
                        fuerte={g.fuerte}
                      />
                    ))}
                  </div>
                ))}

              {tramos.residuales.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2 px-1">
                    <span className={`${MONO} text-[9.5px] tracking-[.14em] text-fantasma uppercase`}>
                      Residuales · {tramos.totalResiduales} leads
                    </span>
                    <span className="h-px flex-1 bg-sello" />
                  </div>
                  <div className="flex flex-wrap gap-[5px] px-1">
                    {tramos.residuales.map((o) => (
                      <Link
                        key={o.nicho}
                        href={enlaceOficio(seccion, o.nicho)}
                        className={`inline-flex items-baseline gap-1.5 rounded-[3px] border px-[7px] py-[3px] text-[11.5px] no-underline ${
                          o.nicho === nicho
                            ? 'border-tinta bg-tinta text-sobre-tinta'
                            : 'border-borde-suave text-tenue-2 hover:border-tenue-3'
                        }`}
                      >
                        <span>{o.nicho}</span>
                        <span className={`${MONO} ${o.nicho === nicho ? '' : 'text-fantasma'}`}>
                          {o.total}
                        </span>
                      </Link>
                    ))}
                  </div>
                  <span className="px-1 text-[11.5px] text-pretty text-fantasma">
                    Menos de 4 leads: no dan para una tanda, se llaman de propina.
                  </span>
                </div>
              )}
            </div>
          </nav>

          {/* ------------------------------------------------- El contenido */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {nicho === null ? (
              <SinElegir tramos={tramos} />
            ) : (
              <>
                <div className="flex flex-none items-end justify-between gap-6 border-b border-borde-suave px-5 pt-[17px] pb-3.5">
                  <div className="flex min-w-0 items-baseline gap-[13px]">
                    <h1 className="m-0 text-[30px] leading-none font-bold tracking-[-.02em]">
                      {nicho}
                    </h1>
                    {seccion === 'con_web' && (
                      <span className="rounded-[3px] border border-azul-borde bg-azul-fondo px-2 py-[3px] text-[12px] text-enlace">
                        🌐 con web
                      </span>
                    )}
                    <span className={`${MONO} text-sm text-tenue`}>
                      {filas.length} {filas.length === 1 ? 'pendiente' : 'pendientes'}
                    </span>
                    <span className="text-[13px] text-apagado">
                      {agotado
                        ? 'ninguno disponible ahora mismo'
                        : orden
                          ? orden.campo === 'resenas'
                            ? orden.desc
                              ? 'mejor valorados primero · sin reseñas al final'
                              : 'peor valorados primero · sin reseñas al final'
                            : orden.desc
                              ? 'abiertos primero · sin horario al final'
                              : 'cerrados primero · sin horario al final'
                          : filas.length === 1
                            ? 'el oficio entero cabe en una fila'
                            : seccion === 'con_web'
                              ? 'compromisos, luego 🌐 web mejorable, luego por nota'
                              : 'ordenados por compromiso y luego por nota'}
                    </span>
                  </div>
                  <div className="flex flex-none items-center gap-2.5">
                    {buscando && (
                      <span className={`${MONO} text-[11.5px] text-tenue-2`}>
                        {visibles.length} de {filas.length}
                      </span>
                    )}
                    {seccion === 'con_web' && (
                      <button
                        type="button"
                        onClick={() => setSoloEmail((v) => !v)}
                        aria-pressed={soloEmail}
                        className={`rounded-[5px] border px-3 py-2.5 text-[13px] ${
                          soloEmail ? 'border-tinta bg-tinta font-semibold text-sobre-tinta' : 'border-input bg-panel text-tenue hover:border-borde-foco'
                        }`}
                      >
                        ✉ Solo con email
                      </button>
                    )}
                    <input
                      value={busqueda}
                      onChange={(e) => setBusqueda(e.target.value)}
                      placeholder="Nombre, teléfono o dueño…"
                      className="w-[296px] rounded-[5px] border border-input bg-panel px-3 py-2.5 text-[13.5px] text-tinta outline-none focus:border-borde-foco"
                    />
                  </div>
                </div>

                {!agotado && (
                  <div
                    className={`${MONO} flex flex-none items-center gap-3.5 border-b border-borde-suave bg-lateral px-5 py-[7px] text-[9.5px] tracking-[.13em] text-fantasma uppercase`}
                  >
                    <span className="min-w-0 flex-1">Negocio</span>
                    {seccion === 'con_web' && <span className={COL.web}>Web</span>}
                    <span className={COL.tel}>Teléfono</span>
                    <Cabecera campo="resenas" etiqueta="Reseñas" ancho={COL.resenas} nicho={nicho} orden={orden} />
                    <Cabecera campo="abierto" etiqueta="Ahora mismo" ancho={COL.ahora} nicho={nicho} orden={orden} />
                    <span className={COL.senales}>Señales</span>
                    <span className={COL.etapa}>Etapa</span>
                    <span className={COL.compromiso}>Compromiso</span>
                    <span className="w-[18px] flex-none" />
                  </div>
                )}

                <div className="min-h-0 flex-1 overflow-y-auto">
                  {visibles.map((f) => (
                    <Fila key={f.leadKey} f={f} nicho={nicho} ordenUrl={ordenUrl} />
                  ))}

                  {/* El cierre solo tiene sentido sobre la lista entera: bajo
                      tres resultados de una búsqueda diría una mentira. */}
                  {!agotado && !buscando && filas.length > 0 && filas.length <= 3 && (
                    <FinDeLista nicho={nicho} n={filas.length} tramos={tramos} />
                  )}

                  {sinResultados && (
                    <div className="flex flex-col items-center gap-2 px-5 py-12">
                      <span className="text-base font-semibold">
                        {busqueda.trim()
                          ? `Ningún negocio de este oficio con «${busqueda}»${soloEmail ? ' y con email' : ''}`
                          : 'Ningún negocio de este oficio con email (todavía)'}
                      </span>
                      <span className="text-[13.5px] text-tenue-2">
                        La búsqueda mira nombre, teléfono y posible dueño, solo dentro del oficio elegido.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setBusqueda('')
                          setSoloEmail(false)
                        }}
                        className="mt-1.5 cursor-pointer rounded-[4px] border border-input bg-panel px-3 py-[7px] text-[13px] text-tenue hover:border-tenue-3"
                      >
                        Borrar búsqueda
                      </button>
                    </div>
                  )}

                  {agotado && <Agotado nicho={nicho} agenda={agenda} tramos={tramos} />}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </main>
  )
}

function Fila({ f, nicho, ordenUrl }: { f: FilaLista; nicho: string; ordenUrl: string | null }) {
  const seccion = useSeccion()
  const color = colorHorario(f.horario)
  const { etiqueta } = etiquetaHorario(f.horario)
  const detalle = detalleCorto(f.horario)
  const inv = f.investigacion

  return (
    <Link
      href={url(seccion, nicho, ordenUrl, f.leadKey)}
      className={`relative flex items-center gap-3.5 border-b border-borde-fila py-[11px] pr-5 pl-5 no-underline ${
        f.urge ? 'bg-fila-urge' : 'hover:bg-fila-hoy'
      }`}
    >
      {f.urge && <span className="absolute inset-y-0 left-0 w-[3px] bg-rojo" />}

      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <span className="truncate text-[15px] font-semibold tracking-[-.01em] text-tinta">
          {f.nombre}
        </span>
        <span className={`${MONO} truncate text-[11.5px] text-tenue-2`}>
          {f.ciudad ?? '—'}
          {inv?.dueno && (
            <>
              {' · '}
              <span className="font-sans text-[12.5px] text-tinta-2">👤 {inv.dueno}</span>
            </>
          )}
          {inv && inv.seDedicaA.length > 0 && (
            <span className="font-sans text-[12.5px]"> · {inv.seDedicaA.slice(0, 2).join(', ')}</span>
          )}
        </span>
      </div>

      {seccion === 'con_web' && (
        <span className={`${COL.web} ${MONO} truncate text-[12.5px] text-enlace`} title={f.web ?? undefined}>
          {f.web ? f.web.replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '') : '—'}
        </span>
      )}
      <span className={`${COL.tel} ${MONO} text-sm text-tinta-2`}>{f.telefono ?? '—'}</span>

      <div className={COL.resenas}>
        {f.nota !== null ? (
          <span className="inline-flex items-baseline gap-1.5">
            <span className="text-[14.5px] text-ambar">★</span>
            <span className={`${MONO} text-sm text-tinta`}>
              {f.nota.toFixed(1).replace('.', ',')}
            </span>
            <span className={`${MONO} text-[11.5px] text-tenue-2`}>({f.nResenas})</span>
          </span>
        ) : (
          /* 🔴 Nunca «★ 0,0»: 124 de los 674 tienen la nota a cero porque no
             tienen ninguna reseña, no porque estén mal valorados. */
          <span
            className={`${MONO} inline-flex rounded-[3px] border border-dashed border-input px-[7px] py-[3px] text-[11px] tracking-[.06em] text-tenue-2 uppercase`}
          >
            sin reseñas
          </span>
        )}
      </div>

      <div className={`${COL.ahora} flex items-center gap-2.5`}>
        <span className={`size-[9px] flex-none rounded-full border ${PUNTO[color]}`} />
        <div className="flex min-w-0 flex-col gap-px">
          <span className={`text-[13px] font-semibold ${TINTA_ESTADO[color]}`}>{etiqueta}</span>
          <span className={`${MONO} truncate text-[11px] text-tenue-2`}>{detalle}</span>
        </div>
      </div>

      <div className={`${COL.senales} flex flex-wrap gap-1`}>
        {f.nFotos === 0 ? (
          /* El gancho es «te monto la web con TUS fotos». En 1 de cada 3 no se
             puede cumplir, y eso hay que saberlo antes de marcar. */
          <span className="inline-flex items-center rounded-[3px] border border-naranja-borde bg-naranja-fondo px-1.5 py-0.5 text-[11.5px] text-naranja-tinta">
            sin fotos propias
          </span>
        ) : (
          <span
            className={`${MONO} inline-flex items-center rounded-[3px] border border-borde-suave px-1.5 py-0.5 text-[11px] text-tenue-2`}
          >
            {f.nFotos} fotos
          </span>
        )}
        {f.respondeResenas && (
          <span className="inline-flex items-center gap-1 rounded-[3px] border border-azul-borde bg-azul-fondo px-1.5 py-0.5 text-[11.5px] text-enlace">
            ✦ responde
          </span>
        )}
        {/* Google dijo «sin web» y la investigación encontró una: no llamar sin mirarla antes. */}
        {inv?.tieneWeb === 'si' && (
          <span className="inline-flex items-center rounded-[3px] border border-veredicto-rojo-borde bg-rojo-fondo px-1.5 py-0.5 text-[11.5px] font-semibold text-rojo-tinta">
            ⚠ tiene web
          </span>
        )}
        {/* Leads con web investigados: cómo está su web. */}
        {inv?.calidadWeb && (
          <span
            className={`inline-flex items-center rounded-[3px] border px-1.5 py-0.5 text-[11.5px] ${
              inv.calidadWeb === 'buena'
                ? 'border-borde-suave text-tenue-2'
                : inv.calidadWeb === 'mejorable'
                  ? 'border-naranja-borde bg-naranja-fondo text-naranja-tinta'
                  : 'border-veredicto-verde-borde bg-verde-fondo font-semibold text-verde-tinta'
            }`}
          >
            web {inv.calidadWeb}
          </span>
        )}
        {/* Medición de su web (scripts/metricas_web.py): nota de PageSpeed y email. */}
        {f.metricas?.carga === false && (
          <span className="inline-flex items-center rounded-[3px] border border-veredicto-verde-borde bg-verde-fondo px-1.5 py-0.5 text-[11.5px] font-semibold text-verde-tinta">
            no carga
          </span>
        )}
        {f.metricas?.nota != null && (
          <span
            title="Nota de rendimiento de PageSpeed (móvil)"
            className={`${MONO} inline-flex items-center rounded-[3px] border px-1.5 py-0.5 text-[11px] ${
              f.metricas.nota >= 90
                ? 'border-borde-suave text-tenue-2'
                : f.metricas.nota >= 50
                  ? 'border-naranja-borde bg-naranja-fondo text-naranja-tinta'
                  : 'border-rojo-borde bg-rojo-fondo text-rojo-tinta'
            }`}
          >
            PSI {f.metricas.nota}
          </span>
        )}
        {f.metricas?.email && (
          <span title={f.metricas.email} className="inline-flex items-center rounded-[3px] border border-borde-suave px-1.5 py-0.5 text-[11.5px] text-tinta-2">
            ✉ email
          </span>
        )}
        {f.webMejorable && (
          <span className="inline-flex items-center rounded-[3px] border border-azul-borde bg-azul-fondo px-1.5 py-0.5 text-[11.5px] text-enlace">
            🌐 web mejorable
          </span>
        )}
      </div>

      <div className={`${COL.etapa} flex items-center gap-[7px]`}>
        <span
          className={`${MONO} rounded-[3px] border px-[7px] py-[3px] text-[11px] tracking-[.05em] whitespace-nowrap ${etapaClase(f.etapa)}`}
        >
          {f.etapa.replace(/_/g, ' ')}
        </span>
        <span className={`${MONO} text-[11.5px] ${f.nIntentos > 0 ? 'text-tenue' : 'text-tenue-3'}`}>
          ·{f.nIntentos}
        </span>
      </div>

      <div className={COL.compromiso}>
        {f.urge ? (
          <span
            className={`${MONO} rounded-[3px] bg-rojo px-2 py-[3px] text-[11.5px] font-semibold tracking-[.08em] text-sobre-color`}
          >
            HOY
          </span>
        ) : f.compromiso ? (
          <span className={`${MONO} text-[12.5px] text-ambar`}>{f.compromiso}</span>
        ) : (
          <span className={`${MONO} text-[12.5px] text-borde-fuerte`}>—</span>
        )}
      </div>

      <span className="w-[18px] flex-none text-right text-base text-tenue-3">›</span>
    </Link>
  )
}

/** Atajos a otros oficios. Se repite en tres sitios, así que vive suelto. */
function OtrosOficios({ tramos, excluye }: { tramos: Tramos; excluye: string }) {
  const seccion = useSeccion()
  const otros = [...tramos.tanda, ...tramos.corta].filter((o) => o.nicho !== excluye).slice(0, 3)
  return (
    <div className="flex gap-2">
      {otros.map((o) => (
        <Link
          key={o.nicho}
          href={enlaceOficio(seccion, o.nicho)}
          className="flex items-baseline gap-2.5 rounded-[5px] border border-input bg-panel px-3.5 py-2.5 text-[13.5px] font-semibold text-tinta no-underline hover:border-verde"
        >
          <span>{o.nicho}</span>
          <span className={`${MONO} text-[12.5px] text-verde`}>{o.total}</span>
        </Link>
      ))}
    </div>
  )
}

function SinElegir({ tramos }: { tramos: Tramos }) {
  const seccion = useSeccion()
  const sugeridos = [...tramos.tanda, ...tramos.corta].slice(0, 3)
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-[26px] p-10">
      <div className="flex flex-col items-center gap-2.5">
        <span className="text-3xl font-bold tracking-[-.015em]">
          {seccion === 'con_web' ? '¿Qué oficio trabajas hoy? · 🌐 con web' : '¿Qué oficio trabajas hoy?'}
        </span>
        <span className="max-w-[520px] text-center text-[14.5px] text-pretty text-tenue">
          Elige uno a la izquierda y aparece su lista. Es la única decisión de esta pantalla.
        </span>
      </div>
      <div className="flex gap-2.5">
        {sugeridos.map((o) => (
          <Link
            key={o.nicho}
            href={enlaceOficio(seccion, o.nicho)}
            className="flex w-[196px] flex-col items-start gap-2 rounded-[6px] border border-input bg-panel-2 px-4 py-[15px] no-underline hover:border-verde"
          >
            <span className={`${MONO} text-[27px] leading-none font-medium text-verde`}>
              {o.total}
            </span>
            <span className="text-left text-sm font-semibold text-tinta">{o.nicho}</span>
            <span className={`${MONO} text-[10.5px] tracking-[.11em] text-apagado uppercase`}>
              pendientes
            </span>
          </Link>
        ))}
      </div>
      <span className={`${MONO} text-[11.5px] text-fantasma`}>
        {tramos.totalPendientes} pendientes repartidos en{' '}
        {tramos.tanda.length + tramos.corta.length + tramos.residuales.length} oficios
      </span>
    </div>
  )
}

function FinDeLista({ nicho, n, tramos }: { nicho: string; n: number; tramos: Tramos }) {
  return (
    <div className="flex flex-col gap-3.5 px-5 pt-[22px] pb-[26px]">
      <div className="flex items-center gap-3">
        <span className={`${MONO} text-[10px] tracking-[.14em] text-fantasma uppercase`}>
          fin de la lista
        </span>
        <span className="h-px flex-1 bg-sello" />
      </div>
      <span className="max-w-[640px] text-[13.5px] text-pretty text-tenue">
        {n === 1
          ? `Es el único lead de ${nicho} pendiente en toda la base. Cuando lo llames, el oficio queda cerrado — no lo trates como una tanda: cuélalo entre dos llamadas de otro oficio.`
          : `Son los ${n} únicos de ${nicho} pendientes. No dan para una tanda: cuélalos entre llamadas de otro oficio.`}
      </span>
      <OtrosOficios tramos={tramos} excluye={nicho} />
    </div>
  )
}

function Agotado({
  nicho,
  agenda,
  tramos,
}: {
  nicho: string
  agenda: CitaPendiente[]
  tramos: Tramos
}) {
  const primera = agenda[0]
  return (
    <div className="flex justify-center px-5 py-14">
      <div className="flex w-[620px] flex-col gap-4">
        <span className={`${MONO} text-[10.5px] tracking-[.14em] text-verde uppercase`}>
          oficio agotado · nada que hacer aquí hoy
        </span>
        <span className="text-[25px] leading-[1.15] font-bold text-pretty tracking-[-.015em]">
          {agenda.length > 0
            ? `Todos los de ${nicho} están tocados y con fecha comprometida.`
            : `No queda nadie a quien llamar en ${nicho}.`}
        </span>
        <span className="text-[14.5px] leading-relaxed text-pretty text-tenue">
          {primera
            ? `No hay nadie a quien llamar en frío en este oficio. El más cercano vuelve el ${primera.fecha}: ${primera.nombre}, en «${primera.etapa.replace(/_/g, ' ')}». Hasta entonces, la lista se queda vacía a propósito.`
            : 'Ni pendientes ni citas futuras: este oficio está cerrado del todo. Elige otro.'}
        </span>

        {agenda.length > 0 && (
          <div className="flex flex-col rounded-[5px] border border-borde-suave bg-caja">
            <div
              className={`${MONO} border-b border-sello px-[13px] py-[9px] text-[10px] tracking-[.13em] text-apagado uppercase`}
            >
              Vuelven a la cola
            </div>
            {agenda.map((a) => (
              <div
                key={`${a.fecha}-${a.nombre}`}
                className="flex items-center gap-3 border-b border-fila-hover px-[13px] py-[9px] last:border-b-0"
              >
                <span className={`${MONO} w-16 flex-none text-[12.5px] text-ambar`}>{a.fecha}</span>
                <span className="flex-1 text-[13.5px] text-tinta">{a.nombre}</span>
                <span className={`${MONO} text-[11.5px] text-tenue-2`}>
                  {a.etapa.replace(/_/g, ' ')}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          <span className={ROTULO}>Sigue por aquí</span>
          <OtrosOficios tramos={tramos} excluye={nicho} />
        </div>
      </div>
    </div>
  )
}
