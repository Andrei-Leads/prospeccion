'use client'

/**
 * El tablero: una columna por etapa abierta, en el orden de `COLUMNAS`.
 *
 * Arrastrar (03/12/2026, migración 0003): una tarjeta se puede llevar de
 * cualquier columna abierta a cualquier otra. Con ratón, se arrastra sin más;
 * en el móvil, se mantiene pulsada un momento y luego se arrastra (así el
 * deslizar normal sigue moviendo las columnas). Mientras se arrastra:
 *   · las columnas y las pastillas de etapas de arriba aceptan la tarjeta (en
 *     el móvil, soltar en una pastilla evita tener que desplazarse);
 *   · cerca de los bordes, el tablero se desplaza solo;
 *   · abajo aparece una barra con los cierres («Cliente», «No interesado»,
 *     «Descartar»), que piden confirmación: los dos últimos son definitivos.
 *   · Esc cancela.
 * Con teclado (o sin arrastrar), cada tarjeta tiene su menú «Mover a…».
 *
 * El movimiento se pinta al momento y se guarda con `mover_ticket_libre` con
 * la versión que se pintó: si otra pestaña, Claude o el paso automático a
 * «Llamar» lo movieron antes, la base lo rechaza, la tarjeta vuelve a su sitio
 * y la pantalla se recarga. Los tickets cerrados no están en el tablero, así
 * que nunca se pueden sacar de un cierre.
 *
 * Móvil primero: las columnas se deslizan en horizontal con imán (una por
 * pantalla) y la fila de etapas de arriba salta a cada una con su recuento.
 *
 * Aviso de «Llamar»: los tickets que el sistema pasó a «Llamar» y aún no se
 * han visto (`aviso_visto = false`) salen en un aviso arriba y cuentan en la
 * insignia de la columna. Se dan por vistos con «Entendido» o al abrir el
 * ticket.
 */

import { useEffect, useRef, useState, type PointerEvent as PointerEventReact, type RefObject } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AnimatePresence, MotionConfig, motion, useMotionValue } from 'motion/react'
import { toast } from 'sonner'
import { ArrowRightLeftIcon, CheckIcon, PhoneIcon } from 'lucide-react'
import {
  CIERRES_TABLERO,
  COLUMNAS,
  DIAS_LABORABLES_ESPERA,
  diaLlamar,
  diaMadrid,
  esCierreTablero,
  ETIQUETA_TAREA,
  etiquetaActor,
  INFO_ETAPA,
  tareaEncaja,
  type CierreTablero,
  type Etapa,
  type EtapaAbierta,
  type FilaTablero,
  type Ticket,
} from '@/lib/tickets'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Textarea } from '@/components/ui/textarea'
import { CabeceraTickets } from './cabecera'
import { avisarError, CONFIRMAR, diaConSemana, diasDesde, dominio, postApi } from './comun'
import { cn } from '@/lib/utils'

const MONO = 'font-mono'

// ───────────────────────── Movimientos pendientes ─────────────────────────

/**
 * Lo que la pantalla ya pinta movido y el servidor aún no ha devuelto en
 * `tickets`. `versionAntes` es la versión desde la que se movió: en cuanto
 * `tickets` trae una versión mayor (la recarga tras guardar), manda el
 * servidor y esto se ignora. `version` es la nueva al guardar (null mientras
 * se guarda), para poder volver a moverla antes de que llegue la recarga.
 */
type Pendiente = { a: Etapa; versionAntes: number; version: number | null; fecha: string }

/** Una tarjeta tal como se pinta: con su movimiento pendiente aplicado. */
type FilaVista = FilaTablero & { guardando: boolean }

function aplicarPendientes(tickets: FilaTablero[], pendientes: Map<number, Pendiente>): FilaVista[] {
  const filas: FilaVista[] = []
  for (const t of tickets) {
    const p = pendientes.get(t.id)
    if (!p || t.version > p.versionAntes) {
      filas.push({ ...t, guardando: false })
      continue
    }
    if (esCierreTablero(p.a)) continue // se cierra: sale del tablero
    filas.push({
      ...t,
      etapa: p.a,
      version: p.version ?? t.version,
      guardando: p.version === null,
      avisoVisto: true,
      emailEnviadoAt: p.a === 'email_enviado' ? p.fecha : t.emailEnviadoAt,
      ultimoEvento: { a: p.a, actor: 'ysst', fecha: p.fecha },
    })
  }
  return filas
}

/** Segunda línea del toast tras mover: qué ha pasado además del cambio de columna. */
function efectoMovimiento(a: Etapa): string | undefined {
  if (a === 'nuevo' || a === 'analizando') return 'Claude tiene encargado el análisis: copia el comando en el ticket.'
  if (a === 'interesado') return 'Claude tiene encargado el informe completo: copia el comando en el ticket.'
  if (a === 'email_enviado')
    return `Si no contesta, pasa a «Llamar» el ${diaConSemana(diaLlamar(diaMadrid(new Date())))}.`
  if (a === 'no_interesado' || a === 'descartado') return 'El lead queda en «no llamar». Lo verás en «Cerrados».'
  if (a === 'cliente') return 'Lo verás en «Cerrados».'
  return undefined
}

// ───────────────────────── Arrastre ─────────────────────────

/** Dónde se suelta: una columna (o su pastilla) o un cierre de la barra de abajo. */
const ATRIBUTO_SOLTAR = 'data-soltar'

/** Ratón: píxeles antes de que empiece el arrastre (un clic normal abre el ticket). */
const UMBRAL_RATON = 6
/** Táctil: pulsación larga antes de arrastrar, y lo que puede moverse el dedo sin que cuente como deslizar. */
const PULSACION_LARGA_MS = 280
const TOLERANCIA_TACTIL = 10
/** Zona de los bordes que desplaza el tablero sola, y velocidad máxima por fotograma. */
const BORDE = 56
const VELOCIDAD_MAX = 18

type Arrastre = { fila: FilaVista; ancho: number }

type Gesto = {
  fila: FilaVista
  pointerId: number
  tactil: boolean
  x0: number
  y0: number
  /** Dónde se cogió la tarjeta, respecto a su esquina. */
  dx: number
  dy: number
  rect: DOMRect
  px: number
  py: number
  activo: boolean
  temporizador: number | null
  frame: number | null
  limpiar: () => void
}

function destinoEn(x: number, y: number): Etapa | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const v = el.getAttribute(ATRIBUTO_SOLTAR)
    if (v) return v as Etapa
  }
  return null
}

// ───────────────────────── Tablero ─────────────────────────

export function Tablero({ tickets, movidos, ahora }: { tickets: FilaTablero[]; movidos: number; ahora: string }) {
  const router = useRouter()
  const [cerrandoAviso, setCerrandoAviso] = useState(false)
  const [pendientes, setPendientes] = useState<Map<number, Pendiente>>(() => new Map())
  const [arrastre, setArrastre] = useState<Arrastre | null>(null)
  const [destino, setDestino] = useState<Etapa | null>(null)
  const [cierre, setCierre] = useState<{ fila: FilaVista; a: CierreTablero } | null>(null)

  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const scrollRef = useRef<HTMLDivElement>(null)
  const gesto = useRef<Gesto | null>(null)
  const destinoRef = useRef<Etapa | null>(null)
  /** Tras soltar con ratón, el navegador lanza un clic sobre la tarjeta: no debe abrirla. */
  const sinClic = useRef(false)

  // Si la pantalla se desmonta a mitad de un arrastre, fuera escuchas.
  useEffect(() => () => gesto.current?.limpiar(), [])

  const filas = aplicarPendientes(tickets, pendientes)
  const porEtapa = new Map<EtapaAbierta, FilaVista[]>(COLUMNAS.map((c) => [c.etapa, []]))
  for (const t of filas) porEtapa.get(t.etapa as EtapaAbierta)?.push(t)
  const sinVer = filas.filter((t) => t.etapa === 'llamar' && !t.avisoVisto)

  async function entendido() {
    setCerrandoAviso(true)
    const res = await Promise.all(sinVer.map((t) => postApi(`/api/tickets/${t.id}/aviso-visto`)))
    setCerrandoAviso(false)
    const fallo = res.find((r) => !r.ok)
    if (fallo && !fallo.ok) avisarError(fallo, () => router.refresh())
    router.refresh()
  }

  function irAColumna(etapa: EtapaAbierta) {
    const reducido = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document
      .getElementById(`col-${etapa}`)
      ?.scrollIntoView({ behavior: reducido ? 'auto' : 'smooth', inline: 'start', block: 'nearest' })
  }

  /** Mueve en pantalla al momento y lo guarda; si la base lo rechaza, vuelve a su sitio. */
  async function mover(f: FilaVista, a: Etapa, nota: string | null): Promise<boolean> {
    if (f.etapa === a || f.guardando) return false
    const fecha = new Date().toISOString()
    const versionAntes = f.version
    setPendientes((m) => new Map(m).set(f.id, { a, versionAntes, version: null, fecha }))
    const r = await postApi<{ ticket: Ticket }>(`/api/tickets/${f.id}/mover-libre`, { a, version: f.version, nota })
    if (!r.ok) {
      setPendientes((m) => {
        const n = new Map(m)
        n.delete(f.id)
        return n
      })
      avisarError(r, () => router.refresh())
      router.refresh()
      return false
    }
    setPendientes((m) => new Map(m).set(f.id, { a, versionAntes, version: r.datos.ticket.version, fecha }))
    const nombre = f.lead.title ?? f.leadKey
    toast.success(
      esCierreTablero(a) ? `${nombre}: cerrado como «${INFO_ETAPA[a].etiqueta}»` : `${nombre} → «${INFO_ETAPA[a].etiqueta}»`,
      { description: efectoMovimiento(a) },
    )
    router.refresh()
    return true
  }

  /** Destino elegido (arrastrando o en el menú). Los cierres piden confirmación. */
  function elegir(f: FilaVista, a: Etapa) {
    if (f.etapa === a) return
    if (esCierreTablero(a)) setCierre({ fila: f, a })
    else void mover(f, a, null)
  }

  function ponerDestino(d: Etapa | null) {
    if (destinoRef.current === d) return
    destinoRef.current = d
    setDestino(d)
  }

  /** Desplaza el tablero (y la página) cuando el dedo o el ratón está cerca de un borde. */
  function autoDesplazar() {
    const g = gesto.current
    if (!g || !g.activo) return
    const sc = scrollRef.current
    let movido = false
    if (sc) {
      const r = sc.getBoundingClientRect()
      const izq = Math.max(r.left, 0) + BORDE - g.px
      const der = g.px - (Math.min(r.right, window.innerWidth) - BORDE)
      const antes = sc.scrollLeft
      if (izq > 0) sc.scrollLeft -= Math.ceil((Math.min(izq, BORDE) / BORDE) * VELOCIDAD_MAX)
      else if (der > 0) sc.scrollLeft += Math.ceil((Math.min(der, BORDE) / BORDE) * VELOCIDAD_MAX)
      movido = sc.scrollLeft !== antes
    }
    const arriba = BORDE - g.py
    const abajo = g.py - (window.innerHeight - BORDE)
    const antesY = window.scrollY
    if (arriba > 0) window.scrollBy(0, -Math.ceil((Math.min(arriba, BORDE) / BORDE) * VELOCIDAD_MAX))
    else if (abajo > 0) window.scrollBy(0, Math.ceil((Math.min(abajo, BORDE) / BORDE) * VELOCIDAD_MAX))
    if (movido || window.scrollY !== antesY) ponerDestino(destinoEn(g.px, g.py))
    g.frame = requestAnimationFrame(autoDesplazar)
  }

  function activar() {
    const g = gesto.current
    if (!g || g.activo) return
    g.activo = true
    g.temporizador = null
    x.set(g.px - g.dx)
    y.set(g.py - g.dy)
    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'grabbing'
    if (g.tactil) navigator.vibrate?.(8)
    setArrastre({ fila: g.fila, ancho: g.rect.width })
    ponerDestino(destinoEn(g.px, g.py))
    g.frame = requestAnimationFrame(autoDesplazar)
  }

  function empezar(e: PointerEventReact<HTMLDivElement>, f: FilaVista) {
    if (gesto.current || f.guardando || !e.isPrimary) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if ((e.target as HTMLElement).closest('[data-no-arrastre]')) return
    const rect = e.currentTarget.getBoundingClientRect()
    const tactil = e.pointerType !== 'mouse'

    const alMover = (ev: PointerEvent) => {
      const g = gesto.current
      if (!g || ev.pointerId !== g.pointerId) return
      g.px = ev.clientX
      g.py = ev.clientY
      if (!g.activo) {
        const dist = Math.hypot(ev.clientX - g.x0, ev.clientY - g.y0)
        if (!g.tactil && dist > UMBRAL_RATON) activar()
        else if (g.tactil && dist > TOLERANCIA_TACTIL) g.limpiar() // estaba deslizando, no arrastrando
        return
      }
      x.set(ev.clientX - g.dx)
      y.set(ev.clientY - g.dy)
      ponerDestino(destinoEn(ev.clientX, ev.clientY))
    }
    const alSoltar = (ev: PointerEvent) => {
      const g = gesto.current
      if (!g || ev.pointerId !== g.pointerId) return
      const { activo, fila } = g
      const d = activo ? destinoEn(ev.clientX, ev.clientY) : null
      g.limpiar()
      if (!activo) return // fue un clic o un toque: abre el ticket
      sinClic.current = true
      window.setTimeout(() => (sinClic.current = false), 0)
      if (d) elegir(fila, d)
    }
    const alCancelar = (ev: PointerEvent) => {
      if (gesto.current && ev.pointerId === gesto.current.pointerId) gesto.current.limpiar()
    }
    const alTecla = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && gesto.current?.activo) {
        ev.preventDefault()
        gesto.current.limpiar()
      }
    }
    // Ya arrastrando, el dedo no desplaza la página.
    const alTocarMover = (ev: TouchEvent) => {
      if (gesto.current?.activo && ev.cancelable) ev.preventDefault()
    }
    // Pulsación larga: ni menú contextual ni vista previa del enlace.
    const alMenuContextual = (ev: Event) => {
      if (gesto.current?.tactil) ev.preventDefault()
    }

    const limpiar = () => {
      const g = gesto.current
      if (g?.temporizador != null) window.clearTimeout(g.temporizador)
      if (g?.frame != null) cancelAnimationFrame(g.frame)
      window.removeEventListener('pointermove', alMover)
      window.removeEventListener('pointerup', alSoltar)
      window.removeEventListener('pointercancel', alCancelar)
      window.removeEventListener('keydown', alTecla)
      document.removeEventListener('touchmove', alTocarMover)
      window.removeEventListener('contextmenu', alMenuContextual)
      if (g?.activo) {
        document.body.style.userSelect = ''
        document.body.style.cursor = ''
        setArrastre(null)
        ponerDestino(null)
      }
      gesto.current = null
    }

    gesto.current = {
      fila: f,
      pointerId: e.pointerId,
      tactil,
      x0: e.clientX,
      y0: e.clientY,
      dx: e.clientX - rect.left,
      dy: e.clientY - rect.top,
      rect,
      px: e.clientX,
      py: e.clientY,
      activo: false,
      temporizador: tactil ? window.setTimeout(activar, PULSACION_LARGA_MS) : null,
      frame: null,
      limpiar,
    }
    window.addEventListener('pointermove', alMover)
    window.addEventListener('pointerup', alSoltar)
    window.addEventListener('pointercancel', alCancelar)
    window.addEventListener('keydown', alTecla)
    document.addEventListener('touchmove', alTocarMover, { passive: false })
    window.addEventListener('contextmenu', alMenuContextual)
  }

  const origen = arrastre?.fila.etapa ?? null

  return (
    <MotionConfig reducedMotion="user">
      <main className="min-h-dvh bg-lienzo pb-[env(safe-area-inset-bottom)] text-tinta">
        <CabeceraTickets volver={{ href: '/con-web', texto: 'Con web' }} activa="tablero">
          <span className={`${MONO} hidden text-[12px] text-tenue-2 sm:inline`}>
            {filas.length} {filas.length === 1 ? 'abierto' : 'abiertos'}
          </span>
        </CabeceraTickets>

        <div className="mx-auto max-w-[1800px]">
          {sinVer.length > 0 && (
            <section
              role="status"
              aria-label="Tickets que pasaron a Llamar"
              className="mx-3 mt-3 rounded-[8px] border border-naranja-halo bg-naranja-fondo px-4 py-3 sm:mx-5"
            >
              <div className="flex flex-wrap items-start gap-x-4 gap-y-2.5">
                <PhoneIcon aria-hidden className="mt-0.5 size-4 flex-none text-naranja" />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <p className="m-0 text-[14.5px] font-semibold text-naranja-tinta">
                    {sinVer.length === 1
                      ? '1 ticket pasó a «Llamar»'
                      : `${sinVer.length} tickets pasaron a «Llamar»`}
                    {movidos > 0 && <span className="font-normal text-naranja-sub"> · {movidos} ahora mismo</span>}
                  </p>
                  <p className="m-0 text-[13px] text-pretty text-naranja-sub">
                    El email lleva {DIAS_LABORABLES_ESPERA} días laborables sin respuesta. Toca llamar:{' '}
                    {sinVer.map((t, i) => (
                      <span key={t.id}>
                        {i > 0 && ', '}
                        <Link href={`/tickets/${t.id}`} className="font-medium text-naranja-tinta underline-offset-2 hover:underline">
                          {t.lead.title ?? t.leadKey}
                        </Link>
                      </span>
                    ))}
                    .
                  </p>
                </div>
                <button
                  type="button"
                  onClick={entendido}
                  disabled={cerrandoAviso}
                  className="h-9 flex-none cursor-pointer rounded-[6px] border border-naranja-halo bg-black/25 px-3 text-[13px] font-medium text-naranja-tinta transition-[background-color,transform] hover:bg-black/40 active:scale-[.97] disabled:opacity-60"
                >
                  {cerrandoAviso ? 'Guardando…' : 'Entendido'}
                </button>
              </div>
            </section>
          )}

          {/* Salto a cada columna, con su recuento. En escritorio también ayuda:
              las 8 columnas no caben a la vez. Arrastrando, cada pastilla acepta
              la tarjeta (en el móvil, sin tener que desplazarse). */}
          <nav
            aria-label="Etapas"
            className="flex gap-1.5 overflow-x-auto px-3 pt-3 pb-2 [scrollbar-width:none] sm:px-5 [&::-webkit-scrollbar]:hidden"
          >
            {COLUMNAS.map((c) => {
              const n = porEtapa.get(c.etapa)!.length
              const avisos = c.etapa === 'llamar' ? sinVer.length : 0
              const encima = arrastre !== null && destino === c.etapa && origen !== c.etapa
              return (
                <button
                  key={c.etapa}
                  type="button"
                  onClick={() => irAColumna(c.etapa)}
                  data-soltar={c.etapa}
                  className={cn(
                    'flex h-8 flex-none cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[12.5px] whitespace-nowrap transition-[color,border-color,background-color,transform] duration-150',
                    n > 0 ? 'border-borde-fuerte text-tinta-2 hover:border-tenue-2' : 'border-borde-suave text-apagado hover:text-tenue',
                    arrastre && origen !== c.etapa && 'border-dashed',
                    encima && 'scale-[1.04] border-solid border-enlace bg-azul-fondo text-tinta',
                  )}
                >
                  {c.etiqueta}
                  <span className={`${MONO} text-[11.5px] ${n > 0 ? 'text-tenue' : 'text-fantasma'}`}>{n}</span>
                  {avisos > 0 && <Insignia n={avisos} />}
                </button>
              )
            })}
          </nav>

          <motion.div
            ref={scrollRef}
            layoutScroll
            className={cn(
              'flex scroll-px-3 gap-3 overflow-x-auto px-3 pt-1 pb-8 sm:scroll-px-5 sm:px-5',
              // Arrastrando, sin imán: si no, el desplazamiento automático se queda pegado.
              arrastre ? 'snap-none' : 'snap-x snap-mandatory',
              arrastre && 'pb-28',
            )}
          >
            {COLUMNAS.map((c) => (
              <Columna
                key={c.etapa}
                etapa={c.etapa}
                filas={porEtapa.get(c.etapa)!}
                avisos={c.etapa === 'llamar' ? sinVer.length : 0}
                ahora={ahora}
                arrastrando={arrastre?.fila.id ?? null}
                encima={arrastre !== null && destino === c.etapa && origen !== c.etapa}
                aceptaSoltar={arrastre !== null && origen !== c.etapa}
                empezar={empezar}
                elegir={elegir}
                sinClic={sinClic}
              />
            ))}
          </motion.div>

          {filas.length === 0 && (
            <p className="mx-auto -mt-4 max-w-md px-5 pb-10 text-center text-[13.5px] text-pretty text-tenue-2">
              Ningún ticket abierto. Se crean con «Nuevo ticket» en la ficha de un lead con web.{' '}
              <Link href="/con-web" className="text-enlace underline-offset-2 hover:underline">
                Ir a la lista con web
              </Link>
            </p>
          )}
        </div>

        {/* La tarjeta que se arrastra: sigue al puntero por encima de todo. */}
        <AnimatePresence>
          {arrastre && (
            <motion.div
              key={arrastre.fila.id}
              aria-hidden
              className="pointer-events-none fixed top-0 left-0 z-[60]"
              style={{ x, y, width: arrastre.ancho }}
              initial={{ scale: 1, rotate: 0 }}
              animate={{ scale: 1.03, rotate: -1.2 }}
              exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.12 } }}
              transition={{ type: 'spring', duration: 0.25, bounce: 0.2 }}
            >
              <div className="flex flex-col gap-1.5 rounded-[6px] border border-borde-fuerte bg-panel-2 px-3 pt-2.5 pb-2.5 shadow-[0_18px_40px_rgba(0,0,0,.55),0_2px_6px_rgba(0,0,0,.4)]">
                <CuerpoTarjeta f={arrastre.fila} ahora={ahora} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Cierres: solo aparecen arrastrando y piden confirmación al soltar. */}
        <AnimatePresence>
          {arrastre && (
            <motion.div
              className="fixed inset-x-0 bottom-0 z-50 flex justify-center px-3 pb-[max(12px,env(safe-area-inset-bottom))]"
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 24, opacity: 0, transition: { duration: 0.12 } }}
              transition={{ type: 'spring', duration: 0.3, bounce: 0 }}
            >
              <div className="flex w-full max-w-[560px] flex-col gap-1.5 rounded-[10px] border border-borde-fuerte bg-barra/95 p-2 shadow-[0_-8px_30px_rgba(0,0,0,.45)] backdrop-blur">
                <p className="m-0 px-1 text-[11.5px] text-apagado">Suelta aquí para cerrar el ticket (pide confirmación)</p>
                <div className="grid grid-cols-3 gap-2">
                  {CIERRES_TABLERO.map((a) => {
                    const encima = destino === a
                    const peligro = CONFIRMAR[a]?.peligro
                    return (
                      <div
                        key={a}
                        data-soltar={a}
                        className={cn(
                          'flex h-12 items-center justify-center rounded-[7px] border border-dashed px-2 text-center text-[13px] leading-tight font-medium transition-[background-color,border-color,color,transform] duration-150',
                          peligro ? 'border-peligro-borde text-rojo-tinta' : 'border-borde-fuerte text-tinta-2',
                          encima && 'scale-[1.03] border-solid',
                          encima && (peligro ? 'bg-rojo-fondo' : 'bg-panel-2'),
                        )}
                      >
                        {a === 'descartado' ? 'Descartar' : INFO_ETAPA[a].etiqueta}
                      </div>
                    )
                  })}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <ConfirmarCierre cierre={cierre} cerrar={() => setCierre(null)} mover={mover} />
      </main>
    </MotionConfig>
  )
}

function Insignia({ n }: { n: number }) {
  return (
    <span
      aria-label={`${n} sin ver`}
      className={`${MONO} inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-naranja px-1 text-[11px] font-semibold text-[#131312]`}
    >
      {n}
    </span>
  )
}

type Empezar = (e: PointerEventReact<HTMLDivElement>, f: FilaVista) => void
type Elegir = (f: FilaVista, a: Etapa) => void

function Columna({
  etapa,
  filas,
  avisos,
  ahora,
  arrastrando,
  encima,
  aceptaSoltar,
  empezar,
  elegir,
  sinClic,
}: {
  etapa: EtapaAbierta
  filas: FilaVista[]
  avisos: number
  ahora: string
  arrastrando: number | null
  encima: boolean
  aceptaSoltar: boolean
  empezar: Empezar
  elegir: Elegir
  sinClic: RefObject<boolean>
}) {
  const info = INFO_ETAPA[etapa]
  return (
    <section
      id={`col-${etapa}`}
      aria-labelledby={`tit-${etapa}`}
      data-soltar={etapa}
      className={cn(
        'flex w-[calc(100vw-2.5rem)] max-w-[320px] flex-none snap-start flex-col rounded-[8px] border bg-card transition-[border-color,background-color,box-shadow] duration-150 sm:w-[264px]',
        encima
          ? 'border-enlace bg-azul-fondo/40 shadow-[inset_0_0_0_1px_var(--color-enlace)]'
          : aceptaSoltar
            ? 'border-dashed border-borde-fuerte'
            : 'border-borde-suave',
      )}
    >
      <header className="flex flex-col gap-1 border-b border-borde-suave px-3 pt-2.5 pb-2.5">
        <div className="flex items-center gap-2">
          <h2 id={`tit-${etapa}`} className="m-0 text-[14px] font-semibold tracking-[-.005em]">
            {info.etiqueta}
          </h2>
          <span className={`${MONO} text-[12px] text-tenue-2`}>{filas.length}</span>
          {avisos > 0 && <Insignia n={avisos} />}
        </div>
        <p className="m-0 text-[12px] leading-snug text-pretty text-apagado">{info.ayuda}</p>
      </header>

      <ol className="m-0 flex list-none flex-col gap-2 p-2">
        <AnimatePresence initial={false} mode="popLayout">
          {filas.map((f) => (
            <motion.li
              key={f.id}
              layout="position"
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.12 } }}
              transition={{ type: 'spring', duration: 0.3, bounce: 0 }}
            >
              <Tarjeta
                f={f}
                ahora={ahora}
                cogida={arrastrando === f.id}
                empezar={empezar}
                elegir={elegir}
                sinClic={sinClic}
              />
            </motion.li>
          ))}
        </AnimatePresence>
        {filas.length === 0 && (
          <li className={cn('px-1.5 py-3 text-[12.5px]', encima ? 'text-enlace' : 'text-fantasma')}>
            {encima ? 'Suelta aquí' : 'Vacía'}
          </li>
        )}
      </ol>
    </section>
  )
}

/** Estado de la tarea de Claude, solo cuando dice algo que no dice la columna. */
function estadoTarea(f: FilaTablero): { texto: string; tono: 'error' | 'trabajo' | 'espera' } | null {
  const t = f.tarea
  // Una tarea que ya no encaja en la etapa (se movió a mano y la base la canceló) no se pinta.
  if (!t || !tareaEncaja(t.tipo, f.etapa)) return null
  if (t.estado === 'error') return { texto: `Error: ${ETIQUETA_TAREA[t.tipo].toLowerCase()}`, tono: 'error' }
  if (t.estado === 'en_curso') return { texto: `Claude: ${ETIQUETA_TAREA[t.tipo].toLowerCase()}`, tono: 'trabajo' }
  if (t.estado === 'pendiente') return { texto: `Sin empezar: ${ETIQUETA_TAREA[t.tipo].toLowerCase()}`, tono: 'espera' }
  return null
}

const TONO_TAREA = {
  error: 'border-peligro-borde bg-rojo-fondo text-rojo-tinta',
  trabajo: 'border-azul-borde bg-azul-fondo text-enlace',
  espera: 'border-borde-suave text-tenue-2',
} as const

function Tarjeta({
  f,
  ahora,
  cogida,
  empezar,
  elegir,
  sinClic,
}: {
  f: FilaVista
  ahora: string
  cogida: boolean
  empezar: Empezar
  elegir: Elegir
  sinClic: RefObject<boolean>
}) {
  const nuevoAviso = f.etapa === 'llamar' && !f.avisoVisto
  return (
    <div
      className={cn('relative', f.guardando && 'pointer-events-none')}
      onPointerDown={(e) => empezar(e, f)}
      onClickCapture={(e) => {
        if (sinClic.current) {
          e.preventDefault()
          e.stopPropagation()
        }
      }}
    >
      <Link
        href={`/tickets/${f.id}`}
        draggable={false}
        onDragStart={(e) => e.preventDefault()}
        aria-busy={f.guardando || undefined}
        className={cn(
          'group flex cursor-grab flex-col gap-1.5 rounded-[6px] border bg-panel px-3 pt-2.5 pb-2.5 no-underline transition-[border-color,background-color,opacity,transform] duration-150 select-none [-webkit-touch-callout:none] hover:bg-panel-2 active:scale-[.985]',
          nuevoAviso ? 'border-naranja-halo' : 'border-borde-fila hover:border-borde-fuerte',
          cogida && 'border-dashed border-borde-fuerte opacity-35',
          f.guardando && 'opacity-60',
        )}
      >
        <CuerpoTarjeta f={f} ahora={ahora} />
      </Link>
      <MenuMover f={f} elegir={elegir} />
    </div>
  )
}

/** Lo que se ve de una tarjeta (en su columna y mientras se arrastra). */
function CuerpoTarjeta({ f, ahora }: { f: FilaVista; ahora: string }) {
  const nuevoAviso = f.etapa === 'llamar' && !f.avisoVisto
  const web = dominio(f.lead.website)
  const desde = f.ultimoEvento?.fecha ?? f.actualizadoAt
  const tarea = estadoTarea(f)
  const llamarEl =
    f.etapa === 'email_enviado' && f.emailEnviadoAt ? diaConSemana(diaLlamar(diaMadrid(f.emailEnviadoAt))) : null

  return (
    <>
      <div className="flex items-start gap-2 pr-7">
        <span className="line-clamp-2 min-w-0 flex-1 text-[14px] leading-snug font-semibold text-tinta">
          {f.lead.title ?? f.leadKey}
        </span>
        {nuevoAviso && (
          <span className="mt-px flex-none rounded-[3px] bg-naranja px-1.5 py-px text-[10.5px] font-semibold text-[#131312]">
            Nuevo
          </span>
        )}
      </div>

      <span className="truncate text-[12.5px] text-tenue-2">
        {[f.lead.ciudad, f.lead.nicho].filter(Boolean).join(' · ') || '—'}
      </span>
      {web && <span className={`${MONO} truncate text-[12px] text-enlace`}>{web}</span>}

      {tarea && (
        <span
          className={cn(
            'self-start truncate rounded-[3px] border px-1.5 py-px text-[11.5px]',
            TONO_TAREA[tarea.tono],
          )}
        >
          {tarea.texto}
        </span>
      )}
      {llamarEl && <span className="text-[12px] text-tenue-2">Si no contesta, a «Llamar» el {llamarEl}</span>}

      <span className={`${MONO} mt-0.5 flex items-center gap-1.5 text-[11.5px] text-apagado`}>
        <span title="Tiempo en esta columna" className="text-tenue-2">
          {f.guardando ? 'Guardando…' : diasDesde(desde, ahora)}
        </span>
        {f.ultimoEvento && !f.guardando && (
          <>
            <span aria-hidden className="text-fantasma">·</span>
            <span className="truncate" title={f.ultimoEvento.actor}>
              {etiquetaActor(f.ultimoEvento.actor)}
            </span>
          </>
        )}
      </span>
    </>
  )
}

/** «Mover a…»: la vía de teclado (y la de quien no quiera arrastrar). */
function MenuMover({ f, elegir }: { f: FilaVista; elegir: Elegir }) {
  const nombre = f.lead.title ?? f.leadKey
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-no-arrastre
        aria-label={`Mover «${nombre}»`}
        title="Mover a…"
        disabled={f.guardando}
        className="absolute top-1.5 right-1.5 flex size-8 cursor-pointer items-center justify-center rounded-[5px] text-apagado transition-[color,background-color] hover:bg-panel hover:text-tinta focus-visible:text-tinta focus-visible:outline-2 focus-visible:outline-enlace data-popup-open:bg-panel data-popup-open:text-tinta"
      >
        <ArrowRightLeftIcon aria-hidden className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Mover a</DropdownMenuLabel>
          {COLUMNAS.map((c) => {
            const actual = c.etapa === f.etapa
            return (
              <DropdownMenuItem key={c.etapa} disabled={actual} onClick={() => elegir(f, c.etapa)}>
                <span className="flex-1">{c.etiqueta}</span>
                {actual && <CheckIcon aria-label="Columna actual" className="size-3.5" />}
              </DropdownMenuItem>
            )
          })}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Cerrar (pide confirmación)</DropdownMenuLabel>
          {CIERRES_TABLERO.map((a) => (
            <DropdownMenuItem
              key={a}
              variant={CONFIRMAR[a]?.peligro ? 'destructive' : 'default'}
              onClick={() => elegir(f, a)}
            >
              {a === 'descartado' ? 'Descartar' : INFO_ETAPA[a].etiqueta}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Confirmación de un cierre soltado en la barra o elegido en el menú. */
function ConfirmarCierre({
  cierre,
  cerrar,
  mover,
}: {
  cierre: { fila: FilaVista; a: CierreTablero } | null
  cerrar: () => void
  mover: (f: FilaVista, a: Etapa, nota: string | null) => Promise<boolean>
}) {
  const [motivo, setMotivo] = useState('')
  const [guardando, setGuardando] = useState(false)
  // El texto se conserva al cerrarse (animación de salida); al abrir otro, se vacía.
  const [ultimo, setUltimo] = useState(cierre)
  if (cierre && cierre !== ultimo) {
    setUltimo(cierre)
    setMotivo('')
  }
  const visible = cierre ?? ultimo
  const c = visible ? CONFIRMAR[visible.a] : undefined

  async function confirmar() {
    if (!cierre) return
    setGuardando(true)
    const ok = await mover(cierre.fila, cierre.a, motivo.trim() || null)
    setGuardando(false)
    if (ok) cerrar()
  }

  return (
    <AlertDialog open={cierre !== null} onOpenChange={(v) => !v && !guardando && cerrar()}>
      <AlertDialogContent>
        {visible && c && (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>{c.titulo}</AlertDialogTitle>
              <AlertDialogDescription>
                <span className="font-medium text-tinta-2">{visible.fila.lead.title ?? visible.fila.leadKey}</span>
                {' · '}
                {c.texto}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <label className="flex flex-col gap-1.5 text-[13px] text-tenue">
              Motivo (opcional)
              <Textarea
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                maxLength={500}
                rows={2}
                placeholder={visible.a === 'cliente' ? 'Plan, fecha de arranque…' : 'Qué dijo o por qué se descarta'}
                className="text-base sm:text-sm"
              />
            </label>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={guardando}>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                variant={c.peligro ? 'destructive' : 'default'}
                onClick={confirmar}
                disabled={guardando}
              >
                {guardando ? 'Guardando…' : c.accion}
              </AlertDialogAction>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  )
}
