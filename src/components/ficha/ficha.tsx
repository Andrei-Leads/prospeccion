'use client'

/**
 * La ficha de negocio. Rediseño de Claude Design (22/10/2026), encargo en
 * `docs/rediseno-ficha/encargo-claude-design.md`.
 *
 * Se mira con el teléfono en la mano, justo antes de marcar, y tiene que
 * contestar sin leer: ¿llamo? (¿de verdad no tiene web?), ¿están abiertos?,
 * ¿por quién pregunto?, ¿qué le digo? y, si ya llamé, ¿en qué quedamos?
 *
 * Por niveles:
 *   1. Una franja de semáforo cruza la pantalla: el veredicto web a la
 *      izquierda y el «¿abierto ahora?» a la derecha, encima del teléfono.
 *      Debajo del nombre, el bloque de la llamada con rótulos de emoji:
 *      ↩️ Quedaste en (si hubo toque, va primero), 👤 Pregunta por,
 *      💬 Para abrir, 🔧 Hace, 🕐 cuándo no llamar y ⚠️ avisos.
 *   2. Nombre, ciudad, nota y fotos en una línea; el panel de resultado.
 *   3. Pestañas: Investigación (por defecto) · Fotos · Reseñas · Horario.
 *   4. Datos crudos, plegados al final de Investigación.
 */

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { PanelFotos, PanelHorario, PanelInvestigacion, PanelResenas, REJILLA, Rotulo } from './paneles'
import { PanelWeb } from './panel-web'
import { PanelNotas } from './notas'
import type { Nota } from '@/lib/notas'
import type { MetricasWeb } from '@/lib/metricas-web'
import { PUNTO, PanelToque, type Tono } from './toque'
import {
  ahoraEnMadrid,
  colorHorario,
  cuandoNoLlamar,
  detalleCorto,
  estadoHorario,
  etiquetaHorario,
  type Dia,
  type EstadoHorario,
} from '@/lib/horario'
import type { Negocio, Toque } from '@/lib/negocio'
import type { CalidadWeb, Investigacion } from '@/lib/investigacion'
import type { PuestoEnCola } from '@/lib/cola'
import { POR_CODIGO, tonoResultado } from '@/lib/resultados'
import { tipoTelefono } from '@/lib/toques'
import type { WebMejorable } from '@/lib/web-mejorable'
import { baseLista, leerSeccion } from '@/lib/seccion'
import type { Ticket } from '@/lib/tickets'
import { BotonTicket } from '@/components/tickets/boton-ticket'

const MONO = 'font-f-mono'

const numero = new Intl.NumberFormat('es-ES')
const conUnDecimal = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const diaMes = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' })

/** «2026-10-24» → «24 oct». En UTC a propósito: es una fecha sin hora y así
 *  servidor y cliente pintan lo mismo. */
const fechaCorta = (iso: string) => diaMes.format(new Date(`${iso}T12:00:00Z`)).replace('.', '')

/** Construye el enlace a un lead conservando el nicho que se está trabajando.
 *  Sin esto, el «siguiente» saldría de la cola entera y te sacaría del oficio
 *  que habías elegido para hoy. */
export function enlaceLead(
  leadKey: string,
  nicho: string | null,
  orden: string | null = null,
  seccion: string | null = null,
) {
  const q = new URLSearchParams()
  if (nicho) q.set('nicho', nicho)
  if (orden) q.set('orden', orden)
  if (seccion) q.set('seccion', seccion)
  const cola = q.toString()
  return `/negocio/${encodeURIComponent(leadKey)}${cola ? `?${cola}` : ''}`
}

/** La lista de la que vienes, con su oficio, su orden y su sección intactos. */
export function enlaceLista(nicho: string | null, orden: string | null, seccion: string | null = null) {
  const q = new URLSearchParams()
  if (nicho) q.set('nicho', nicho)
  if (orden) q.set('orden', orden)
  const cola = q.toString()
  const base = baseLista(leerSeccion(seccion))
  return cola ? `${base}?${cola}` : base
}

/* --------------------------------------------------------------- Semáforo */

/** Clases por tono. Tailwind necesita nombres completos, no armados. */
const TONO = {
  si: { fondo: 'bg-f-si-fondo', linea: 'border-f-si-linea', tinta: 'text-f-si', disco: 'bg-f-si', aro: 'border-f-si' },
  ojo: { fondo: 'bg-f-ojo-fondo', linea: 'border-f-ojo-linea', tinta: 'text-f-ojo', disco: 'bg-f-ojo', aro: 'border-f-ojo' },
  no: { fondo: 'bg-f-no-fondo', linea: 'border-f-no-linea', tinta: 'text-f-no', disco: 'bg-f-no', aro: 'border-f-no' },
  neutro: { fondo: 'bg-f-alto', linea: 'border-f-linea', tinta: 'text-f-neutro', disco: 'bg-transparent', aro: 'border-f-neutro' },
} as const

type Veredicto = { tono: keyof typeof TONO; icono: string; titulo: string; sub: string; enlace: string | null }

/**
 * Lo que dice Google manda si dice que SÍ tiene web. Si dice que no, manda la
 * investigación: puede haber encontrado una web que la ficha no enseña (pasó
 * en 3 de los 10 del piloto).
 */
function veredicto(negocio: Negocio, inv: Investigacion | null): Veredicto {
  if (negocio.tieneWeb) {
    // Leads con web investigados (`evaluacion_web`): el veredicto es su web.
    const ev = inv?.evaluacionWeb
    if (ev?.calidad) {
      const v = VEREDICTO_CALIDAD[ev.calidad]
      return { ...v, sub: ev.pitch ?? v.sub, enlace: ev.url ?? negocio.web }
    }
    return { tono: 'no', icono: '✕', titulo: 'Ya tiene web', sub: 'Según Google. El gancho gratis no aplica: si llamas, vas a rediseño o SEO local.', enlace: negocio.web }
  }
  switch (inv?.web.tiene) {
    case 'si':
      return { tono: 'ojo', icono: '!', titulo: 'Ojo: sí tiene web', sub: 'Google no la enseña; la encontró la investigación. Mírala antes de llamar.', enlace: inv.web.urls[0] ?? null }
    case 'solo_redes':
      return { tono: 'ojo', icono: '!', titulo: 'Solo redes', sub: 'Tiene presencia en redes o directorios, pero no web. El gancho aplica.', enlace: inv.web.urls[0] ?? null }
    case 'no':
      return { tono: 'si', icono: '✓', titulo: 'Sin web', sub: 'Comprobado por la investigación. El gancho aplica: web gratis a cambio de la reunión.', enlace: null }
    default:
      return { tono: 'si', icono: '✓', titulo: 'Sin web', sub: 'Según Google; la investigación no lo ha comprobado. El gancho aplica.', enlace: null }
  }
}

/** Su web, según la investigación de los leads con web. Rota o mala = buen
 *  lead para el pitch de rediseño (verde); buena = no merece la pena (rojo). */
const VEREDICTO_CALIDAD: Record<CalidadWeb, Omit<Veredicto, 'enlace'>> = {
  rota: { tono: 'si', icono: '✓', titulo: 'Su web está rota', sub: 'No carga o da error: el pitch de la web nueva aplica de lleno.' },
  mala: { tono: 'si', icono: '✓', titulo: 'Su web es mala', sub: 'Vieja o sin móvil: ofrece la versión nueva.' },
  mejorable: { tono: 'ojo', icono: '!', titulo: 'Su web es mejorable', sub: 'Funciona, pero con fallos claros: mira cuáles antes de llamar.' },
  buena: { tono: 'no', icono: '✕', titulo: 'Su web es buena', sub: 'Moderna y completa: no ofrezcas rediseño; como mucho SEO local.' },
}

const TONO_HORARIO = { verde: 'si', ambar: 'ojo', naranja: 'ojo', rojo: 'no', gris: 'neutro' } as const

/* --------------------------------------------------------- Pregunta por */

const CONFIANZA = {
  alta: { puntos: 3, texto: 'Confianza alta', porque: 'registro mercantil o aviso legal', tinta: 'text-f-si' },
  media: { puntos: 2, texto: 'Confianza media', porque: 'varias reseñas o perfil del negocio', tinta: 'text-f-ojo' },
  baja: { puntos: 1, texto: 'Confianza baja', porque: 'una sola reseña o deducción', tinta: 'text-f-ojo' },
} as const

/* ------------------------------------------------------------------ Flecha */

/** Flecha de navegación por la cola. Fuera del componente: si se declarara
 *  dentro, React la trataría como un tipo nuevo en cada render. */
function Flecha({
  hacia,
  destino,
  nicho,
  orden,
  seccion,
}: {
  hacia: '←' | '→'
  destino: string | null
  nicho: string | null
  orden: string | null
  seccion: string | null
}) {
  const clases = 'flex h-8 w-10 items-center justify-center rounded-[7px] border border-f-linea-2 bg-f-alto text-[16px] text-f-tinta'
  if (!destino) return <span className={`${clases} cursor-not-allowed opacity-35`}>{hacia}</span>
  return (
    <Link
      href={enlaceLead(destino, nicho, orden, seccion)}
      aria-label={hacia === '←' ? 'Anterior de la cola' : 'Siguiente de la cola'}
      className={`${clases} no-underline hover:bg-f-alto-2`}
    >
      {hacia}
    </Link>
  )
}

type Pestana = 'investigacion' | 'notas' | 'web' | 'fotos' | 'resenas' | 'horario'
type Aviso = { texto: string; tono: Tono; id: number } | null

export function Ficha({
  negocio,
  historico,
  investigacion,
  webMejorable,
  metricas,
  notas,
  ticket,
  puesto: puestoDelServidor,
  estadoInicial,
  relojInicial,
}: {
  negocio: Negocio
  historico: Toque[]
  investigacion: Investigacion | null
  /** Marca «🌐 Web mejorable» de `data/webs-mejorables/`, o null. */
  webMejorable: WebMejorable | null
  /** Velocidad, PageSpeed, emails y captura de su web (`data/metricas-web/`), o null. */
  metricas: MetricasWeb | null
  /** Notas del lead (voz o escritas). null si la migración 0004 no está aplicada. */
  notas: Nota[] | null
  /** Ticket del kanban (leads con web): el abierto o el último cerrado, y si se puede crear uno. */
  ticket: { ticket: Ticket | null; puedeCrear: boolean }
  puesto: PuestoEnCola
  estadoInicial: EstadoHorario
  /** Día y hora de Madrid al pintar en el servidor: la misma hora en el HTML y
   *  en la hidratación. Luego se refresca sola. */
  relojInicial: { dia: Dia; hora: string }
}) {
  const router = useRouter()

  // ⚠️ El puesto en la cola se congela con el que trajo la carga inicial.
  // Registrar un toque le pone al lead una próxima fecha futura y lo saca de
  // `cola_llamadas`: si esto se refrescara, al guardar desaparecerían las
  // flechas y te quedarías sin poder pasar al siguiente justo después de
  // colgar, que es cuando más falta hacen. (La página monta una Ficha nueva por
  // lead con `key`, así que al cambiar de lead sí llega el puesto nuevo.)
  const [puesto] = useState(puestoDelServidor)

  // Investigación primero: dueño, si de verdad no tiene web y a qué se dedica
  // es lo que decide la llamada. Fotos, segunda.
  const [pestana, setPestana] = useState<Pestana>('investigacion')
  const [crudos, setCrudos] = useState(false)

  // Notas: la cuenta de la pestaña la lleva el panel; «🎙 Nota de voz» de la
  // cabecera cambia `grabarAhora` y el panel empieza a grabar.
  const [cuentaNotas, setCuentaNotas] = useState(notas?.length ?? 0)
  const [grabarAhora, setGrabarAhora] = useState(0)

  // Arranca con lo que calculó el servidor (mismo HTML en la hidratación) y a
  // partir de ahí se recalcula solo: la ficha puede quedarse abierta media hora
  // encima de la mesa y «abierto» dejaría de ser verdad sin avisar.
  const [estado, setEstado] = useState<EstadoHorario>(estadoInicial)
  const [reloj, setReloj] = useState(relojInicial)

  useEffect(() => {
    const refrescar = () => {
      setEstado(estadoHorario(negocio.horario))
      setReloj(ahoraEnMadrid())
    }
    const t = setInterval(refrescar, 30_000)
    return () => clearInterval(t)
  }, [negocio.horario])

  // El aviso flotante, abajo en el centro. Lo usan el teléfono y el guardado.
  const [aviso, setAviso] = useState<Aviso>(null)
  const avisar = useCallback((texto: string, tono: Tono) => setAviso({ texto, tono, id: Date.now() }), [])
  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), 2600)
    return () => clearTimeout(t)
  }, [aviso])

  // Flechas para moverse por la cola. El anterior y el siguiente se calcularon
  // al cargar la página: guardar un toque recoloca el lead, y recalcularlos en
  // caliente haría saltar el orden justo después de guardar.
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      const d = e.target as HTMLElement | null
      if (d?.tagName === 'TEXTAREA' || d?.tagName === 'INPUT') return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowLeft' && puesto.anterior) {
        e.preventDefault()
        router.push(enlaceLead(puesto.anterior, puesto.nicho, puesto.orden, puesto.seccion))
      }
      if (e.key === 'ArrowRight' && puesto.siguiente) {
        e.preventDefault()
        router.push(enlaceLead(puesto.siguiente, puesto.nicho, puesto.orden, puesto.seccion))
      }
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [router, puesto.anterior, puesto.siguiente, puesto.nicho, puesto.orden, puesto.seccion])

  const v = veredicto(negocio, investigacion)
  const tv = TONO[v.tono]
  const th = TONO[TONO_HORARIO[colorHorario(estado)]]
  const { etiqueta: etiquetaEstado } = etiquetaHorario(estado)

  const inv = investigacion
  const dueno = inv?.dueno
  const confianza = dueno?.nombre && dueno.confianza ? CONFIANZA[dueno.confianza] : null
  const ultimo = historico[0]
  const ultimoResultado = ultimo?.resultado ? POR_CODIGO.get(ultimo.resultado) : undefined
  const noLlamar = cuandoNoLlamar(negocio.horario)
  const telefono = tipoTelefono(negocio.telefonoE164)
  const nota = negocio.nota != null && negocio.nResenas > 0 ? conUnDecimal.format(negocio.nota) : null

  // La pestaña «📊 Web» solo tiene sentido si hay web: según Google, según la
  // investigación o porque ya se midió.
  const conWeb = negocio.tieneWeb || inv?.web.tiene === 'si' || metricas !== null
  const pestanas: { id: Pestana; etiqueta: string; cuenta: string }[] = [
    { id: 'investigacion', etiqueta: '🔍 Investigación', cuenta: inv ? '' : 'sin hacer' },
    { id: 'notas', etiqueta: '🎙 Notas', cuenta: String(cuentaNotas) },
    ...(conWeb
      ? [
          {
            id: 'web' as const,
            etiqueta: '📊 Web',
            cuenta: !metricas
              ? 'sin medir'
              : metricas.movil.carga === false
                ? 'no carga'
                : metricas.pagespeed?.rendimiento != null
                  ? `PSI ${metricas.pagespeed.rendimiento}`
                  : '',
          },
        ]
      : []),
    { id: 'fotos', etiqueta: '📷 Fotos', cuenta: String(negocio.fotos.nPropias) },
    { id: 'resenas', etiqueta: '⭐ Reseñas', cuenta: String(negocio.resenas.lista.length) },
    { id: 'horario', etiqueta: '🕐 Horario', cuenta: '' },
  ]

  return (
    <main className="flex min-h-screen flex-col items-center bg-f-lienzo p-[22px] font-f-sans text-f-tinta antialiased">
      <div className="relative grid h-[872px] w-[1280px] flex-none grid-rows-[48px_minmax(0,1fr)] overflow-hidden rounded-[10px] border border-f-linea bg-f-panel shadow-[0_30px_80px_var(--sombra)]">
        {/* ------------------------------------------------- Barra de cola */}
        <header className="flex items-center gap-3.5 border-b border-f-linea bg-f-barra pr-3.5 pl-3">
          <Link
            href={enlaceLista(puesto.nicho, puesto.orden, puesto.seccion)}
            className="flex h-8 items-center rounded-[7px] px-2.5 text-[13px] font-medium text-f-tinta-3 no-underline hover:bg-f-alto hover:text-f-tinta"
          >
            ← Lista
          </Link>
          <span className="h-5 w-px bg-f-linea" />
          <span className="text-[14px] font-semibold">
            {puesto.indice > 0 ? `Ficha ${numero.format(puesto.indice)} de ${numero.format(puesto.total)}` : 'Fuera de la cola'}
          </span>
          {puesto.contexto && <span className={`${MONO} truncate text-[13px] text-f-tenue`}>cola: {puesto.contexto}</span>}
          {puesto.seccion === 'con-web' && (
            <span className="rounded-[4px] border border-azul-borde bg-azul-fondo px-2 py-0.5 text-[12px] text-enlace">🌐 con web</span>
          )}
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => {
              setPestana('notas')
              setGrabarAhora((n) => n + 1)
            }}
            title="Graba una nota de voz para este lead"
            className="flex h-8 cursor-pointer items-center rounded-[7px] border border-f-linea-2 bg-f-alto px-2.5 text-[13px] font-semibold text-f-tinta hover:bg-f-alto-2"
          >
            🎙 Nota de voz
          </button>
          {/* Kanban de leads con web: «Nuevo ticket» o la etapa del que ya tiene. */}
          <BotonTicket leadKey={negocio.leadKey} ticket={ticket.ticket} puedeCrear={ticket.puedeCrear} />
          {puesto.indice > 0 && <span className="text-[12px] text-f-tenue">← → para moverte por la cola</span>}
          <div className="flex gap-1.5">
            <Flecha hacia="←" destino={puesto.anterior} nicho={puesto.nicho} orden={puesto.orden} seccion={puesto.seccion} />
            <Flecha hacia="→" destino={puesto.siguiente} nicho={puesto.nicho} orden={puesto.orden} seccion={puesto.seccion} />
          </div>
        </header>

        <div className="grid min-h-0 grid-cols-[minmax(0,1fr)_440px]">
          {/* ============================================= Lado izquierdo */}
          <div className="flex min-h-0 min-w-0 flex-col">
            {/* Veredicto web */}
            <div className={`flex h-20 flex-none items-center gap-4 border-b px-7 ${tv.fondo} ${tv.linea}`}>
              <span className={`flex size-9 flex-none items-center justify-center rounded-full text-[18px] font-bold text-f-panel ${tv.disco}`}>
                {v.icono}
              </span>
              <div className="flex min-w-0 flex-col gap-[3px]">
                <span className={`text-[24px] leading-[1.1] font-bold tracking-[-0.01em] ${tv.tinta}`}>{v.titulo}</span>
                <span className="text-[14px] leading-[1.3] text-f-tinta-2">{v.sub}</span>
              </div>
              <span className="flex-1" />
              {v.enlace && (
                <a
                  href={v.enlace}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${MONO} flex h-9 max-w-[260px] flex-none items-center rounded-[8px] border bg-black/30 px-3.5 text-[14px] text-f-tinta no-underline hover:bg-black/50 ${tv.linea}`}
                >
                  <span className="truncate">{v.enlace.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</span>&nbsp;↗
                </a>
              )}
            </div>

            {/* Identidad */}
            <div className="flex-none px-7 pt-[22px]">
              <h1 className="m-0 text-[24px] leading-[1.2] font-semibold tracking-[-0.01em] text-pretty">{negocio.nombre}</h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-[18px] gap-y-1 text-[14px] text-f-tinta-3">
                <span className="flex items-baseline gap-1.5 first-letter:uppercase">
                  📍 {negocio.ciudad ?? '—'}
                  {negocio.codigoPostal && <span className={`${MONO} text-[13px] text-f-tenue`}>{negocio.codigoPostal}</span>}
                </span>
                {nota ? (
                  <button type="button" onClick={() => setPestana('resenas')} className="flex cursor-pointer items-baseline gap-1.5 hover:text-f-tinta">
                    <span className="text-f-ojo">★</span>
                    <span className="font-semibold text-f-tinta">{nota}</span>
                    <span>{numero.format(negocio.nResenas)} reseñas</span>
                  </button>
                ) : (
                  <span className="text-f-tenue">Sin reseñas</span>
                )}
                <button
                  type="button"
                  onClick={() => setPestana('fotos')}
                  className={`cursor-pointer hover:text-f-tinta ${negocio.fotos.nPropias ? '' : 'text-f-ojo'}`}
                >
                  {negocio.fotos.nPropias
                    ? `📷 ${negocio.fotos.nPropias} ${negocio.fotos.nPropias === 1 ? 'foto propia' : 'fotos propias'}`
                    : '⚠️ Sin fotos propias, solo Street View'}
                </button>
              </div>
              <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[13px] text-f-tenue">
                <span>{negocio.categoria ?? '—'}</span>
                {negocio.nicho && <span className={`${MONO} text-[12px]`}>{negocio.nicho}</span>}
                <span>{negocio.resenas.respondeResenas ? '✦ responde a sus reseñas' : 'no responde a sus reseñas'}</span>
                {negocio.mapaUrl && (
                  <a href={negocio.mapaUrl} target="_blank" rel="noopener noreferrer" className="text-f-enlace hover:underline">
                    Google Maps ↗
                  </a>
                )}
                {negocio.fichaGoogle && (
                  <a href={negocio.fichaGoogle} target="_blank" rel="noopener noreferrer" className="text-f-enlace hover:underline">
                    Ficha de Google ↗
                  </a>
                )}
              </div>
            </div>

            {/* La llamada: lo que hay que tener delante al marcar */}
            <div className="flex flex-none flex-col gap-5 px-7 pt-6 pb-6">
              {ultimo && (
                <div className="rounded-[10px] border border-f-linea-2 bg-f-tarjeta px-4 pt-3 pb-3.5">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px]">
                    <span className="font-semibold">↩️ Quedaste en</span>
                    <span className={`${MONO} text-f-tinta-3`}>
                      {ultimo.fecha}
                      {ultimo.relativo && ` · ${ultimo.relativo}`}
                    </span>
                    <span className="flex items-center gap-1.5 text-f-tinta-3">
                      <span className={`size-[7px] rounded-full ${PUNTO[tonoResultado(ultimo.resultado)]}`} />
                      {ultimoResultado?.etiqueta ?? ultimo.resultado ?? '—'}
                    </span>
                    {ultimo.proximaFecha && (
                      <span className={`${MONO} text-f-tenue`}>· 📅 próximo toque {fechaCorta(ultimo.proximaFecha)}</span>
                    )}
                  </div>
                  <div className="mt-1.5 text-[19px] leading-[1.4] font-medium text-pretty">
                    {ultimo.notas || ultimo.proximaAccion || 'Sin nota.'}
                  </div>
                </div>
              )}

              <div className={`${REJILLA} gap-y-[18px]`}>
                <Rotulo className="pt-[7px]">👤 Pregunta por</Rotulo>
                <div className="min-w-0">
                  {dueno?.nombre ? (
                    <>
                      <span
                        className={`text-[22px] leading-[1.15] font-semibold tracking-[-0.01em] ${
                          dueno.confianza === 'baja' ? 'underline decoration-f-ojo decoration-dotted underline-offset-[5px]' : ''
                        }`}
                      >
                        {dueno.nombre}
                      </span>
                      <div className="mt-[5px] flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[14px]">
                        {dueno.cargo && <span className="text-f-tinta-3">{dueno.cargo}</span>}
                        {confianza && (
                          <span className={`flex items-center gap-1.5 text-[13px] font-semibold ${confianza.tinta}`}>
                            <span className="tracking-[1px]">
                              {'●'.repeat(confianza.puntos)}
                              <span className="opacity-30">{'●'.repeat(3 - confianza.puntos)}</span>
                            </span>
                            {confianza.texto}
                            <span className="font-normal text-f-tenue">{confianza.porque}</span>
                          </span>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <span className="text-[22px] leading-[1.15] font-semibold text-f-tinta-2">el encargado</span>
                      <div className="mt-[5px] text-[14px] text-f-tenue">
                        {inv ? 'La investigación no encontró ningún nombre.' : 'Sin investigar: no hay nombre de dueño.'}
                      </div>
                    </>
                  )}
                  {telefono && (
                    <div className="mt-1 text-[13px] text-f-tenue">
                      {telefono === 'movil'
                        ? '📱 Es un móvil: seguramente lo coge el dueño.'
                        : '☎️ Es un fijo: puede cogerlo cualquiera del negocio.'}
                    </div>
                  )}
                </div>

                {inv?.notaLlamada && (
                  <>
                    <Rotulo className="pt-[3px]">💬 Para abrir</Rotulo>
                    <p className="m-0 max-w-[660px] text-[16px] leading-[1.5] text-pretty">{inv.notaLlamada}</p>
                  </>
                )}

                {inv && inv.seDedicaA.length > 0 && (
                  <>
                    <Rotulo className="pt-0.5">🔧 Hace</Rotulo>
                    <span className="text-[15px] leading-[1.45] text-pretty text-f-tinta-2">{inv.seDedicaA.join(' · ')}</span>
                  </>
                )}

                {inv?.evaluacionWeb && (inv.evaluacionWeb.problemas.length > 0 || inv.evaluacionWeb.anio) && (
                  <>
                    <Rotulo className="pt-0.5">🩺 Su web</Rotulo>
                    <span className="text-[15px] leading-[1.45] text-pretty text-f-tinta-2">
                      {[
                        inv.evaluacionWeb.anio ? `de ${inv.evaluacionWeb.anio}` : null,
                        ...inv.evaluacionWeb.problemas,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </>
                )}

                {metricas && metricas.emails.length > 0 && (
                  <>
                    <Rotulo className="pt-0.5">✉️ Email</Rotulo>
                    <span className={`${MONO} text-[15px] leading-[1.45] text-f-tinta-2`}>{metricas.emails.slice(0, 2).join(' · ')}</span>
                  </>
                )}

                {(noLlamar || !negocio.horario) && (
                  <>
                    <Rotulo className="pt-0.5">🕐 Cuándo</Rotulo>
                    <span className={`text-[15px] leading-[1.45] ${noLlamar ? 'text-f-tinta-2' : 'text-f-tenue'}`}>
                      {noLlamar ?? 'Google no da horario: llama y averígualo.'}
                    </span>
                  </>
                )}

                {inv && inv.avisos.length > 0 && (
                  <>
                    <Rotulo className="pt-0.5">⚠️ Ojo</Rotulo>
                    <div className="flex flex-col gap-1 text-[15px] leading-[1.45] text-f-ojo">
                      {inv.avisos.map((a) => (
                        <span key={a}>{a}</span>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Pestañas */}
            <div role="tablist" className="flex flex-none gap-0.5 border-b border-f-linea px-5">
              {pestanas.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={pestana === p.id}
                  onClick={() => setPestana(p.id)}
                  className={`-mb-px flex h-11 cursor-pointer items-center gap-1.5 border-b-2 px-2.5 text-[14px] hover:text-f-tinta ${
                    pestana === p.id ? 'border-f-tinta font-semibold text-f-tinta' : 'border-transparent font-medium text-f-tinta-3'
                  }`}
                >
                  {p.etiqueta}
                  {p.cuenta && <span className={`${MONO} text-[12px] font-normal text-f-tenue`}>{p.cuenta}</span>}
                </button>
              ))}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-7 pt-5 pb-7">
              {pestana === 'investigacion' && (
                <PanelInvestigacion
                  investigacion={inv}
                  crudos={negocio.crudos}
                  crudosAbiertos={crudos}
                  alternarCrudos={() => setCrudos((c) => !c)}
                />
              )}
              {/* Siempre montada (oculta si no toca): así una grabación no se corta al cambiar de pestaña. */}
              <div className={pestana === 'notas' ? '' : 'hidden'}>
                <PanelNotas
                  leadKey={negocio.leadKey}
                  notasIniciales={notas}
                  avisar={avisar}
                  grabarAhora={grabarAhora}
                  onCuenta={setCuentaNotas}
                />
              </div>
              {pestana === 'web' && <PanelWeb metricas={metricas} leadKey={negocio.leadKey} />}
              {pestana === 'fotos' && <PanelFotos fotos={negocio.fotos} leadKey={negocio.leadKey} fichaGoogle={negocio.fichaGoogle} appLocal={negocio.appLocal} />}
              {pestana === 'resenas' && <PanelResenas resenas={negocio.resenas} nota={nota} nResenas={negocio.nResenas} />}
              {pestana === 'horario' && (
                <PanelHorario horario={negocio.horario} atributos={negocio.atributos} diaActual={reloj.dia} />
              )}
            </div>
          </div>

          {/* ============================================== Lado derecho */}
          <div className="flex min-h-0 flex-col border-l border-f-linea bg-f-llamada">
            <div className={`flex h-20 flex-none items-center gap-3.5 border-b px-5 ${th.fondo} ${th.linea}`}>
              <span className={`size-3 flex-none rounded-full border-2 ${th.disco} ${th.aro}`} />
              <div className="flex min-w-0 flex-col gap-[3px]">
                <span className={`text-[22px] leading-[1.1] font-bold ${th.tinta}`}>{etiquetaEstado}</span>
                <span className={`${MONO} truncate text-[13px] text-f-tinta-2`}>{detalleCorto(estado)}</span>
              </div>
              <span className="flex-1" />
              <span className={`${MONO} text-right text-[12px] leading-[1.5] text-f-tenue`}>
                ahora
                <br />
                {reloj.dia.slice(0, 3)} {reloj.hora}
              </span>
            </div>

            {/* El `key` es cinturón y tirantes: si este panel no se remontara al
                cambiar de lead, las notas del lead anterior se guardarían contra
                el siguiente y el control de concurrencia no lo vería — dos leads
                sin tocar tienen los dos `n_intentos = 0`. */}
            <PanelToque
              key={negocio.leadKey}
              negocio={negocio}
              historico={historico}
              avisar={avisar}
              webMejorable={webMejorable}
              webSugerida={negocio.web ?? inv?.web.urls[0] ?? null}
              enlaceSiguiente={
                puesto.siguiente ? enlaceLead(puesto.siguiente, puesto.nicho, puesto.orden, puesto.seccion) : null
              }
            />
          </div>
        </div>

        {aviso && (
          <div
            key={aviso.id}
            role="status"
            className="absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 animate-in items-center gap-2.5 rounded-[8px] bg-f-tinta px-4 py-2.5 text-[13px] font-semibold text-f-panel shadow-[0_10px_30px_var(--sombra)] fade-in slide-in-from-bottom-1"
          >
            <span className={`size-2 flex-none rounded-full ${aviso.tono === 'rojo' ? 'bg-f-no' : 'bg-f-si-solido'}`} />
            {aviso.texto}
          </div>
        )}
      </div>
    </main>
  )
}
