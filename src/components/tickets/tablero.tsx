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
import { CheckIcon } from 'lucide-react'
import { Ic } from '@/components/v2/ic'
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
import { avisarError, CONFIRMAR, diaConSemana, diasDesde, dominio, postApi } from './comun'
import { cn } from '@/lib/utils'


const ESTILOS = `
.col{flex:none;width:264px;display:flex;flex-direction:column;gap:8px;padding:8px;border-radius:8px;background:var(--f-barra);border:1px solid transparent;scroll-snap-align:start}
.col.tg{border:1px dashed var(--f-linea-2)}.col.hv{border:1px dashed var(--f-tinta-3);background:var(--f-alto)}
.tc{position:relative;display:flex;flex-direction:column;gap:6px;padding:10px 10px 8px 12px;border-radius:8px;background:var(--f-tarjeta);border:1px solid var(--f-linea);cursor:grab;transition:border-color .15s;text-decoration:none!important;color:inherit;user-select:none;-webkit-touch-callout:none}
.tc:hover{border-color:var(--f-linea-2)}.tc.stuck{box-shadow:inset 3px 0 0 var(--f-no)}.tc.nu{border-color:var(--naranja)}
.tc.ph{border:1px dashed var(--f-linea-2);background:transparent}.tc.ph>*{visibility:hidden}
.dz{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;height:56px;border-radius:8px;border:1px dashed var(--f-linea-2);font-weight:500;transition:background-color .15s}
.dz.hv{background:var(--f-alto)}
@media (max-width:640px){.col{width:calc(100vw - 40px);max-width:320px}}
`

/** Estancado: lleva demasiado en la columna (3 días con el email sin enviar; 7 en el resto). */
function estancado(f: FilaVista, ahora: string): boolean {
  const dias = (Date.parse(ahora) - Date.parse(f.ultimoEvento?.fecha ?? f.actualizadoAt)) / 86_400_000
  return dias >= (f.etapa === 'web_analizada' ? 3 : 7)
}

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
  const [busca, setBusca] = useState('')
  const [soloEstancados, setSoloEstancados] = useState(false)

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
  const q = busca.trim().toLocaleLowerCase('es')
  for (const t of filas) {
    if (q && !(t.lead.title ?? t.leadKey).toLocaleLowerCase('es').includes(q)) continue
    if (soloEstancados && !estancado(t, ahora)) continue
    porEtapa.get(t.etapa as EtapaAbierta)?.push(t)
  }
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
      <main style={{ minWidth: 0, position: 'relative', display: 'flex', flexDirection: 'column', minHeight: '100dvh', overflow: 'hidden' }}>
        <style>{ESTILOS}</style>
        <div style={{ padding: '20px 24px 12px', display: 'flex', flexDirection: 'column', gap: 12, borderBottom: '1px solid var(--f-linea)' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px 16px' }}>
            <h1 style={{ fontSize: 22, fontWeight: 600 }}>Tickets · Con web</h1>
            <span className="mono tn" style={{ fontSize: 13 }}>
              {filas.length} abiertos
            </span>
            <div className="seg" role="tablist">
              <button type="button" className="on" role="tab" aria-selected="true">
                Tablero
              </button>
              <Link href="/tickets/cerrados" role="tab" className="btn g sm" style={{ height: 26, border: 0 }}>
                Cerrados
              </Link>
            </div>
            <label style={{ position: 'relative', width: 240, marginLeft: 'auto' }}>
              <span className="tn" style={{ position: 'absolute', left: 10, top: 9 }}>
                <Ic n="search" t="s" />
              </span>
              <input
                className="inp"
                placeholder="Buscar negocio…"
                aria-label="Buscar negocio"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                style={{ paddingLeft: 32 }}
              />
            </label>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                type="button"
                className={soloEstancados ? 'pill on' : 'pill'}
                aria-pressed={soloEstancados}
                onClick={() => setSoloEstancados((v) => !v)}
              >
                <span style={{ width: 3, height: 12, background: 'var(--f-no)', borderRadius: 1 }} />
                Estancados
              </button>
            </div>
          </div>

          {sinVer.length > 0 && (
            <div
              role="status"
              style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 14px', padding: '10px 14px', borderRadius: 8, border: '1px solid var(--naranja)', background: 'var(--f-ojo-fondo)' }}
            >
              <Ic n="phone" className="cna" />
              <b style={{ fontWeight: 600 }} className="cna">
                {sinVer.length === 1 ? '1 ticket pasó a «Llamar»' : `${sinVer.length} tickets pasaron a «Llamar»`}
                {movidos > 0 && ` · ${movidos} ahora mismo`}
              </b>
              <span className="t2" style={{ fontSize: 13 }}>
                El email lleva {DIAS_LABORABLES_ESPERA} días laborables sin respuesta. Toca llamar:{' '}
                {sinVer.map((t, i) => (
                  <span key={t.id}>
                    {i > 0 && ', '}
                    <Link href={`/negocio/${encodeURIComponent(t.leadKey)}`}>{t.lead.title ?? t.leadKey}</Link>
                  </span>
                ))}
              </span>
              <button type="button" className="btn sm" style={{ marginLeft: 'auto' }} onClick={entendido} disabled={cerrandoAviso}>
                {cerrandoAviso ? 'Guardando…' : 'Entendido'}
              </button>
            </div>
          )}

          {/* Salto a cada columna, con su recuento. Arrastrando, cada pastilla acepta la tarjeta. */}
          <nav aria-label="Etapas" style={{ display: 'flex', gap: 6, overflowX: 'auto', scrollbarWidth: 'none' }}>
            {COLUMNAS.map((c) => {
              const n = porEtapa.get(c.etapa)!.length
              const encima = arrastre !== null && destino === c.etapa && origen !== c.etapa
              return (
                <button
                  key={c.etapa}
                  type="button"
                  onClick={() => irAColumna(c.etapa)}
                  data-soltar={c.etapa}
                  className={encima ? 'pill on' : 'pill'}
                  style={{ height: 26, flex: 'none', borderStyle: arrastre && origen !== c.etapa && !encima ? 'dashed' : undefined }}
                >
                  {c.etiqueta} <span className="mono tn">{n}</span>
                </button>
              )
            })}
          </nav>
        </div>

          <motion.div
            ref={scrollRef}
            layoutScroll
            // Arrastrando, sin imán: si no, el desplazamiento automático se queda pegado.
            style={{ flex: 1, display: 'flex', gap: 10, padding: arrastre ? '14px 24px 112px' : '14px 24px 24px', overflowX: 'auto', alignItems: 'flex-start', scrollSnapType: arrastre ? 'none' : 'x mandatory', scrollPaddingInline: 24 }}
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
            <p className="t3" style={{ margin: '0 auto', maxWidth: 440, padding: '0 20px 40px', textAlign: 'center', fontSize: 13.5 }}>
              Ningún ticket abierto. Se crean con «Nuevo ticket» en la ficha de un lead con web.{' '}
              <Link href="/con-web">Ir a la lista con web</Link>
            </p>
          )}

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
              <div className="tc" style={{ boxShadow: 'var(--sombra)' }}>
                <CuerpoTarjeta f={arrastre.fila} ahora={ahora} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Cierres: solo aparecen arrastrando y piden confirmación al soltar. */}
        <AnimatePresence>
          {arrastre && (
            <motion.div
              className="fixed inset-x-0 bottom-0 z-50 flex justify-center px-6 pb-[max(16px,env(safe-area-inset-bottom))]"
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 24, opacity: 0, transition: { duration: 0.12 } }}
              transition={{ type: 'spring', duration: 0.3, bounce: 0 }}
            >
              <div className="float" style={{ width: '100%', maxWidth: 720, padding: 12, borderRadius: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="tn" style={{ fontSize: 12 }}>
                  Suelta aquí para cerrar el ticket (pide confirmación) · <span className="kbd">Esc</span> cancela
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {CIERRES_TABLERO.map((a) => {
                    const encima = destino === a
                    const peligro = CONFIRMAR[a]?.peligro
                    return (
                      <div
                        key={a}
                        data-soltar={a}
                        className={cn('dz', encima && 'hv', a === 'cliente' ? 'cs' : peligro ? 'cn' : 't2')}
                        style={{ borderColor: a === 'cliente' ? 'var(--f-si-linea)' : peligro ? 'var(--f-no-linea)' : undefined, borderStyle: encima ? 'solid' : undefined }}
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
      className="chip na solid"
      style={{ height: 18 }}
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
      className={encima ? 'col hv' : aceptaSoltar ? 'col tg' : 'col'}
    >
      <header style={{ padding: '2px 4px 4px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <h2 id={`tit-${etapa}`} style={{ fontSize: 13, fontWeight: 600 }}>
            {info.etiqueta}
          </h2>
          <span className="mono tn" style={{ fontSize: 12 }}>
            {filas.length}
          </span>
          {avisos > 0 && <Insignia n={avisos} />}
        </div>
        <p className="tn" style={{ fontSize: 12, lineHeight: 1.35, marginTop: 2 }}>
          {info.ayuda}
        </p>
      </header>

      <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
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
          <li className="tn" style={{ padding: '18px 0', textAlign: 'center', fontSize: 12, border: '1px dashed var(--f-linea)', borderRadius: 6 }}>
            {aceptaSoltar ? 'Suelta aquí' : 'Vacía'}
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
  error: 'chip no',
  trabajo: 'chip en',
  espera: 'chip',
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
        className={cn('tc plain', estancado(f, ahora) && 'stuck', nuevoAviso && 'nu', cogida && 'ph')}
        style={{ opacity: f.guardando ? 0.6 : undefined }}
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
      <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start', paddingRight: 24 }}>
        <span className="clamp2" style={{ flex: 1, color: 'var(--f-tinta)', fontWeight: 600, fontSize: 13, lineHeight: 1.3 }}>
          {f.lead.title ?? f.leadKey}
        </span>
      </div>
      <div className="mono tn ell" style={{ fontSize: 11 }}>
        {[f.lead.ciudad, f.lead.nicho].filter(Boolean).join(' · ') || '—'}
      </div>
      {web && (
        <div className="mono ce ell" style={{ fontSize: 11 }}>
          {web}
        </div>
      )}
      {(tarea || nuevoAviso) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {tarea && <span className={TONO_TAREA[tarea.tono]}>{tarea.texto}</span>}
          {nuevoAviso && <span className="chip na solid">Nuevo</span>}
        </div>
      )}
      {llamarEl && (
        <div className="t3" style={{ fontSize: 12 }}>
          Si no contesta, a «Llamar» el {llamarEl}
        </div>
      )}
      <div className="mono tn" style={{ fontSize: 11, display: 'flex', justifyContent: 'space-between', gap: 8, borderTop: '1px solid var(--f-linea)', paddingTop: 6 }}>
        <span title="Tiempo en esta columna" style={{ color: estancado(f, ahora) ? 'var(--f-no)' : 'var(--f-tenue)' }}>
          {f.guardando ? 'Guardando…' : diasDesde(desde, ahora)}
        </span>
        {f.ultimoEvento && !f.guardando && (
          <span className="ell" title={f.ultimoEvento.actor}>
            {etiquetaActor(f.ultimoEvento.actor)}
          </span>
        )}
      </div>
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
        className="btn g ico sm"
        style={{ position: 'absolute', top: 7, right: 6, width: 24, height: 24 }}
      >
        <Ic n="more" t="s" />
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
