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
import { PanelFotos, PanelHorario, PanelResenas } from './paneles'
import { PanelWeb } from './panel-web'
import type { MetricasWeb } from '@/lib/metricas-web'
import type { Tono } from './web-mejorable'
import { PanelLlamada } from '@/components/v2/panel-llamada'
import { BriefLead } from '@/components/v2/brief'
import { Timeline } from '@/components/v2/timeline'
import { Ic, type NombreIcono } from '@/components/v2/ic'
import type { Brief, Evento, Quedaste, TicketLead } from '@/lib/ficha-v2'
import { esEnlace } from '@/lib/investigacion'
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
import { tipoTelefono } from '@/lib/toques'
import type { WebMejorable } from '@/lib/web-mejorable'
import { baseLista, leerSeccion } from '@/lib/seccion'
import type { Ticket } from '@/lib/tickets'
import { BotonTicket } from '@/components/tickets/boton-ticket'
import { ChipCliente, EnlacePago } from './pago-cliente'
import type { ClienteDeLead } from '@/lib/clientes/crm'

const numero = new Intl.NumberFormat('es-ES')
const conUnDecimal = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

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

type TonoVeredicto = 'si' | 'ojo' | 'no' | 'neutro'

type Veredicto = { tono: TonoVeredicto; icono: string; titulo: string; sub: string; enlace: string | null }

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

type Pestana = 'investigacion' | 'web' | 'fotos' | 'resenas' | 'horario'
type Aviso = { texto: string; tono: Tono; id: number } | null

const sinEsquema = (u: string) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')

/** Una fila de la rejilla `dl.rg` del lienzo. */
function Fila({ icono, rotulo, children, ultima, ojo }: { icono: NombreIcono; rotulo: string; children: React.ReactNode; ultima?: boolean; ojo?: boolean }) {
  return (
    <div className="rg" style={ultima ? { borderBottom: 0 } : undefined}>
      <dt style={ojo ? { color: 'var(--f-ojo)' } : undefined}>
        <Ic n={icono} t="s" />
        {rotulo}
      </dt>
      <dd className={ojo ? 'co' : undefined}>{children}</dd>
    </div>
  )
}

export function Ficha({
  negocio,
  investigacion,
  webMejorable,
  metricas,
  ticket,
  ticketLead,
  brief,
  eventos,
  quedaste,
  puesto: puestoDelServidor,
  estadoInicial,
  relojInicial,
  cliente = null,
}: {
  negocio: Negocio
  /** Ya no se pinta aparte: va en la línea de tiempo. Se acepta por compatibilidad. */
  historico?: Toque[]
  investigacion: Investigacion | null
  webMejorable: WebMejorable | null
  metricas: MetricasWeb | null
  /** Kanban Con web: para «Nuevo ticket» cuando aún no hay. */
  ticket: { ticket: Ticket | null; puedeCrear: boolean }
  /** El ticket del lead en cualquier embudo (v2). */
  ticketLead: TicketLead | null
  brief: Brief | null
  eventos: Evento[]
  quedaste: Quedaste | null
  puesto: PuestoEnCola
  estadoInicial: EstadoHorario
  relojInicial: { dia: Dia; hora: string }
  /** Su cliente en «Clientes», si lo tiene (chip junto al nombre). */
  cliente?: ClienteDeLead | null
}) {
  const router = useRouter()
  // El puesto se congela con la carga inicial: guardar saca al lead de la cola
  // y, si se refrescara, desaparecerían las flechas justo al colgar.
  const [puesto] = useState(puestoDelServidor)
  const [pestana, setPestana] = useState<Pestana>('investigacion')
  const [crudos, setCrudos] = useState(false)
  const [hoja, setHoja] = useState(false)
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

  const [aviso, setAviso] = useState<Aviso>(null)
  const avisar = useCallback((texto: string, tono: Tono) => setAviso({ texto, tono, id: Date.now() }), [])
  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), 2600)
    return () => clearTimeout(t)
  }, [aviso])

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
  const tonoV = v.tono === 'neutro' ? 'ojo' : v.tono
  const tonoH = TONO_HORARIO[colorHorario(estado)]
  const { etiqueta: etiquetaEstado } = etiquetaHorario(estado)

  const inv = investigacion
  const dueno = inv?.dueno
  const confianza = dueno?.nombre && dueno.confianza ? CONFIANZA[dueno.confianza] : null
  const noLlamar = cuandoNoLlamar(negocio.horario)
  const telefono = tipoTelefono(negocio.telefonoE164)
  const nota = negocio.nota != null && negocio.nResenas > 0 ? conUnDecimal.format(negocio.nota) : null
  const conWebLead = negocio.tieneWeb && Boolean(negocio.web?.trim())

  const anterior = puesto.anterior ? enlaceLead(puesto.anterior, puesto.nicho, puesto.orden, puesto.seccion) : null
  const siguiente = puesto.siguiente ? enlaceLead(puesto.siguiente, puesto.nicho, puesto.orden, puesto.seccion) : null
  const lista = enlaceLista(puesto.nicho, puesto.orden, puesto.seccion)

  // Próximo paso del brief: el del ticket o, sin ticket, el de la cola.
  const proximo =
    ticketLead?.proximo ??
    (negocio.crm.proxima
      ? {
          texto: `${(negocio.crm.proximaAccion ?? 'llamar').toLowerCase()} ${negocio.crm.proxima}${negocio.crm.vencido ? ' (vencido)' : ''}`,
          tono: negocio.crm.vencido ? ('no' as const) : ('ojo' as const),
        }
      : null)

  const tieneWebInv = negocio.tieneWeb || inv?.web.tiene === 'si' || metricas !== null
  const pestanas: { id: Pestana; icono: NombreIcono; etiqueta: string; cuenta?: string }[] = [
    { id: 'investigacion', icono: 'search', etiqueta: 'Investigación' },
    ...(tieneWebInv ? [{ id: 'web' as const, icono: 'globe' as const, etiqueta: 'Web' }] : []),
    { id: 'fotos', icono: 'camera', etiqueta: 'Fotos', cuenta: String(negocio.fotos.nPropias) },
    { id: 'resenas', icono: 'star', etiqueta: 'Reseñas', cuenta: String(negocio.resenas.lista.length) },
    { id: 'horario', icono: 'clock', etiqueta: 'Horario' },
  ]

  const chipTicket = ticketLead ? (
    <Link href={`/tickets/${ticketLead.id}`} className="chip solid plain" style={{ height: 26, color: 'var(--f-tinta)' }}>
      Ticket · {ticketLead.etiqueta} →
    </Link>
  ) : conWebLead ? (
    <BotonTicket leadKey={negocio.leadKey} ticket={ticket.ticket} puedeCrear={ticket.puedeCrear} />
  ) : null

  return (
    <main style={{ minWidth: 0 }}>
      {/* ------------------------------------------- Barra de la cola */}
      <div
        className="max-md:hidden!"
        style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px 16px', padding: '10px 24px', borderBottom: '1px solid var(--f-linea)', background: 'var(--f-barra)' }}
      >
        <Link href={lista} className="btn g sm">
          <Ic n="left" t="s" />
          Lista
        </Link>
        <span className="mono" style={{ fontSize: 12 }}>
          {puesto.indice > 0 ? `Ficha ${numero.format(puesto.indice)} de ${numero.format(puesto.total)}` : 'Fuera de la cola'}
        </span>
        {puesto.contexto && <span className="mono tn" style={{ fontSize: 12 }}>cola: {puesto.contexto}</span>}
        {chipTicket}
        <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
          {puesto.indice > 0 && <span className="tn" style={{ fontSize: 12 }}>← → para moverte por la cola</span>}
          {anterior ? (
            <Link href={anterior} className="btn ico sm" aria-label="Lead anterior" style={{ width: 28 }}>
              <Ic n="left" t="s" />
            </Link>
          ) : (
            <button type="button" className="btn ico sm" aria-label="Lead anterior" disabled style={{ width: 28 }}>
              <Ic n="left" t="s" />
            </button>
          )}
          {siguiente ? (
            <Link href={siguiente} className="btn ico sm" aria-label="Lead siguiente" style={{ width: 28 }}>
              <Ic n="right" t="s" />
            </Link>
          ) : (
            <button type="button" className="btn ico sm" aria-label="Lead siguiente" disabled style={{ width: 28 }}>
              <Ic n="right" t="s" />
            </button>
          )}
          <button type="button" className="btn g sm" title="1 Buzón · 5 No contesta · 6 Filtro · 7 Contactado · 8 Lo pensará · 3 Interesado · 4 No interesado (dos veces) · ⌘↵ Guardar y → · ← → cola · Esc cancelar">
            <Ic n="keys" t="s" />
            Atajos
          </button>
        </span>
      </div>

      {/* Cabecera móvil (lienzo «Ficha móvil») */}
      <header
        className="md:hidden!"
        style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderBottom: '1px solid var(--f-linea)', background: 'var(--f-barra)' }}
      >
        <Link href={lista} className="btn g ico" aria-label="Volver" style={{ width: 40, height: 40 }}>
          <Ic n="left" />
        </Link>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="mono tn" style={{ fontSize: 11 }}>
            {puesto.indice > 0 ? `Ficha ${numero.format(puesto.indice)} de ${numero.format(puesto.total)}` : 'Fuera de la cola'}
          </div>
          {ticketLead && (
            <Link href={`/tickets/${ticketLead.id}`} className="ell" style={{ display: 'block', fontSize: 12 }}>
              Ticket · {ticketLead.etiqueta} →
            </Link>
          )}
        </div>
        {anterior && (
          <Link href={anterior} className="btn ico" aria-label="Lead anterior" style={{ width: 40, height: 40 }}>
            <Ic n="left" />
          </Link>
        )}
        {siguiente && (
          <Link href={siguiente} className="btn ico" aria-label="Lead siguiente" style={{ width: 40, height: 40 }}>
            <Ic n="right" />
          </Link>
        )}
      </header>

      <div className="max-md:!p-3 max-md:!pb-24" style={{ maxWidth: 1280, margin: '0 auto', padding: '20px 24px 40px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Móvil: el número en el flujo, como en el lienzo */}
        {negocio.telefonoE164 && negocio.robinson.estado !== 'en_robinson' && (
          <a
            href={`tel:+${negocio.telefonoE164}`}
            className="btn md:hidden!"
            style={{ height: 'auto', padding: '14px 16px', flexDirection: 'column', alignItems: 'flex-start', gap: 4, background: 'var(--f-llamada)' }}
          >
            <span className="mono" style={{ fontSize: 28, fontWeight: 500 }}>{negocio.telefono ?? `+${negocio.telefonoE164}`}</span>
            <span className="t3" style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Ic n="phone" t="s" />
              Llamar · Enlace tel:
            </span>
          </a>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
          <div style={{ flex: '999 1 520px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Veredicto web (+ horario en móvil) */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '12px 16px',
                borderRadius: 8,
                border: `1px solid var(--f-${tonoV}-linea)`,
                background: `var(--f-${tonoV}-fondo)`,
              }}
            >
              <span
                style={{ width: 28, height: 28, borderRadius: '50%', background: `var(--f-${tonoV})`, color: 'var(--f-lienzo)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}
              >
                <Ic n={v.tono === 'si' ? 'check' : v.tono === 'no' ? 'x' : 'alert'} t="s" />
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, color: `var(--f-${tonoV})` }}>{v.titulo}</div>
                <div className="t2" style={{ fontSize: 13 }}>{v.sub}</div>
              </div>
              {v.enlace && (
                <a href={v.enlace} target="_blank" rel="noopener noreferrer" className="mono max-md:hidden!" style={{ marginLeft: 'auto', fontSize: 13, whiteSpace: 'nowrap' }}>
                  {sinEsquema(v.enlace)} ↗
                </a>
              )}
              <span className="mono md:hidden!" style={{ marginLeft: 'auto', textAlign: 'right', fontSize: 12 }}>
                <span style={{ color: `var(--f-${tonoH === 'neutro' ? 'tenue' : tonoH})` }}>●</span> {etiquetaEstado}
                <br />
                <span className="tn" style={{ fontSize: 11 }}>{detalleCorto(estado)}</span>
              </span>
            </div>

            {/* Identidad */}
            <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 12px' }}>
                <h1 style={{ fontSize: 26, fontWeight: 600, letterSpacing: '-0.01em' }}>{negocio.nombre}</h1>
                <ChipCliente cliente={cliente} />
              </div>
              <div className="t2" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px', fontSize: 13 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Ic n="pin" t="s" className="tn" />
                  {[negocio.ciudad, negocio.codigoPostal].filter(Boolean).join(', ') || '—'}
                </span>
                {nota ? (
                  <button type="button" className="ce" onClick={() => setPestana('resenas')} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'none', border: 0, padding: 0, font: 'inherit', cursor: 'pointer' }}>
                    <span className="cst">★</span> <span className="mono">{nota}</span> · {numero.format(negocio.nResenas)} reseñas
                  </button>
                ) : (
                  <span className="tn">Sin reseñas</span>
                )}
                <button type="button" onClick={() => setPestana('fotos')} className={negocio.fotos.nPropias ? '' : 'co'} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'none', border: 0, padding: 0, font: 'inherit', color: negocio.fotos.nPropias ? 'inherit' : undefined, cursor: 'pointer' }}>
                  <Ic n="camera" t="s" className="tn" />
                  {negocio.fotos.nPropias
                    ? `${negocio.fotos.nPropias} ${negocio.fotos.nPropias === 1 ? 'foto propia' : 'fotos propias'}`
                    : 'Sin fotos propias, solo Street View'}
                </button>
                <span>{[negocio.categoria, negocio.nicho].filter(Boolean).join(' · ') || '—'}</span>
                {negocio.resenas.respondeResenas && <span className="ce">✦ responde a sus reseñas</span>}
              </div>
              <div style={{ display: 'flex', gap: 12, fontSize: 13 }}>
                {negocio.mapaUrl && (
                  <a href={negocio.mapaUrl} target="_blank" rel="noopener noreferrer">Google Maps ↗</a>
                )}
                {negocio.fichaGoogle && (
                  <a href={negocio.fichaGoogle} target="_blank" rel="noopener noreferrer">Ficha de Google ↗</a>
                )}
              </div>
            </div>

            {/* La llamada */}
            <dl className="card" style={{ margin: 0, overflow: 'clip' }}>
              <Fila icono="user" rotulo="Pregunta por">
                {dueno?.nombre ? (
                  <>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 22, fontWeight: 600 }}>{dueno.nombre}</span>
                      {dueno.cargo && <span className="t3" style={{ fontSize: 13 }}>{dueno.cargo}</span>}
                    </div>
                    {confianza && (
                      <div className="mono" style={{ fontSize: 12, marginTop: 2 }}>
                        <span className="cs">{'●'.repeat(confianza.puntos)}</span>
                        <span className="tn">{'○'.repeat(3 - confianza.puntos)}</span> <span className="t2">{confianza.texto}</span>{' '}
                        <span className="tn">· {confianza.porque}</span>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <span style={{ fontSize: 22, fontWeight: 600 }} className="t2">el encargado</span>
                    <div className="tn" style={{ fontSize: 13, marginTop: 2 }}>
                      {inv ? 'La investigación no encontró ningún nombre.' : 'Sin investigar: no hay nombre de dueño.'}
                    </div>
                  </>
                )}
                {telefono && (
                  <div className="t2" style={{ fontSize: 13, marginTop: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Ic n={telefono === 'movil' ? 'mobile' : 'phone'} t="s" className="tn" />
                    {telefono === 'movil' ? 'Es un móvil: seguramente lo coge el dueño.' : 'Es un fijo: puede cogerlo cualquiera del negocio.'}
                  </div>
                )}
              </Fila>
              {inv?.notaLlamada && (
                <Fila icono="msg" rotulo="Para abrir">
                  {inv.notaLlamada}
                </Fila>
              )}
              {inv && inv.seDedicaA.length > 0 && (
                <Fila icono="wrench" rotulo="Hace">
                  <span className="t2">{inv.seDedicaA.join(' · ')}</span>
                </Fila>
              )}
              <Fila icono="pulse" rotulo="Su web">
                <span className="t2">
                  {inv?.evaluacionWeb && (inv.evaluacionWeb.problemas.length > 0 || inv.evaluacionWeb.anio)
                    ? [inv.evaluacionWeb.anio ? `de ${inv.evaluacionWeb.anio}` : null, ...inv.evaluacionWeb.problemas].filter(Boolean).join(' · ')
                    : negocio.web
                      ? sinEsquema(negocio.web)
                      : inv?.web.tiene === 'solo_redes'
                        ? `No tiene. ${inv.web.urls.map(sinEsquema).join(' · ')}`
                        : 'No tiene.'}
                </span>
              </Fila>
              <Fila icono="mail" rotulo="Email">
                {metricas && metricas.emails.length > 0 ? (
                  <span className="mono t2">{metricas.emails.slice(0, 2).join(' · ')}</span>
                ) : (
                  <span className="tn">—</span>
                )}
              </Fila>
              <Fila icono="clock" rotulo="Cuándo" ultima={!(inv && inv.avisos.length > 0)}>
                <span className={noLlamar ? 't2' : 'tn'}>{noLlamar ?? 'Google no da horario: llama y averígualo.'}</span>
              </Fila>
              {inv && inv.avisos.length > 0 && (
                <Fila icono="alert" rotulo="Ojo" ultima ojo>
                  {inv.avisos.map((a) => (
                    <div key={a}>{a}</div>
                  ))}
                </Fila>
              )}
            </dl>

            <Timeline eventos={eventos} quedaste={quedaste} />

            {/* Pestañas */}
            <div className="card" style={{ overflow: 'clip' }}>
              <div role="tablist" style={{ display: 'flex', gap: 2, padding: '0 8px', borderBottom: '1px solid var(--f-linea)', overflowX: 'auto' }}>
                {pestanas.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="tab"
                    aria-selected={pestana === p.id}
                    className={pestana === p.id ? 'ptab on' : 'ptab'}
                    onClick={() => setPestana(p.id)}
                  >
                    <Ic n={p.icono} t="s" />
                    {p.etiqueta}
                    {p.cuenta && <span className="mono tn">{p.cuenta}</span>}
                  </button>
                ))}
              </div>
              {pestana === 'investigacion' &&
                (inv ? (
                  <dl style={{ margin: 0 }}>
                    {inv.otrosNombres.length > 0 && (
                      <Fila icono="user" rotulo="Si no está">
                        <span className="t2">{inv.otrosNombres.map((n) => (n.contexto ? `${n.nombre} (${n.contexto})` : n.nombre)).join('. ')}</span>
                      </Fila>
                    )}
                    {(inv.formaJuridica || inv.cif) && (
                      <Fila icono="building" rotulo="Empresa">
                        <span className="t2">{[inv.formaJuridica, inv.cif ? `CIF ${inv.cif}` : null].filter(Boolean).join(' · ')}</span>
                      </Fila>
                    )}
                    <Fila icono="globe" rotulo="Web">
                      <span className="t2">
                        {inv.web.urls.length > 0
                          ? inv.web.urls.map((u, i) => (
                              <span key={u}>
                                {i > 0 && ' · '}
                                <a href={u} target="_blank" rel="noopener noreferrer">{sinEsquema(u)} ↗</a>
                              </span>
                            ))
                          : inv.web.tiene === 'no'
                            ? 'Ninguna con dominio propio.'
                            : 'Sin comprobar.'}
                      </span>
                    </Fila>
                    {inv.template && (
                      <Fila icono="grid" rotulo="Template">
                        <span className="t2">{inv.template}</span>
                      </Fila>
                    )}
                    {inv.notas && (
                      <Fila icono="file" rotulo="Notas">
                        <span className="t2">{inv.notas}</span>
                      </Fila>
                    )}
                    {inv.fuentes.length > 0 && (
                      <Fila icono="link" rotulo="Fuentes">
                        {inv.fuentes.map((f, i) => (
                          <span key={f}>
                            {i > 0 && ' · '}
                            {esEnlace(f) ? (
                              <a href={f} target="_blank" rel="noopener noreferrer">{sinEsquema(f).split('/')[0]} ↗</a>
                            ) : (
                              <span className="t2">{f}</span>
                            )}
                          </span>
                        ))}
                      </Fila>
                    )}
                    {inv.fecha && (
                      <Fila icono="hoy" rotulo="Investigado">
                        <span className="mono t2" style={{ fontSize: 13 }}>{inv.fecha}</span>
                      </Fila>
                    )}
                    <Datoscrudos negocio={negocio} abiertos={crudos} alternar={() => setCrudos((c) => !c)} />
                  </dl>
                ) : (
                  <dl style={{ margin: 0 }}>
                    <Fila icono="search" rotulo="Investigación">
                      <span className="tn">Sin investigar: ni dueño, ni web comprobada, ni servicios.</span>
                    </Fila>
                    <Datoscrudos negocio={negocio} abiertos={crudos} alternar={() => setCrudos((c) => !c)} />
                  </dl>
                ))}
              {pestana !== 'investigacion' && (
                <div style={{ padding: 16 }}>
                  {pestana === 'web' && <PanelWeb metricas={metricas} leadKey={negocio.leadKey} />}
                  {pestana === 'fotos' && (
                    <PanelFotos fotos={negocio.fotos} leadKey={negocio.leadKey} fichaGoogle={negocio.fichaGoogle} appLocal={negocio.appLocal} />
                  )}
                  {pestana === 'resenas' && <PanelResenas resenas={negocio.resenas} nota={nota} nResenas={negocio.nResenas} />}
                  {pestana === 'horario' && <PanelHorario horario={negocio.horario} atributos={negocio.atributos} diaActual={reloj.dia} />}
                </div>
              )}
            </div>
          </div>

          {/* Columna derecha: en móvil es la hoja «Resultado» */}
          <div
            className={
              hoja
                ? 'max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-40 max-md:max-h-[92dvh] max-md:overflow-auto max-md:rounded-t-[14px] max-md:bg-f-panel max-md:p-3 max-md:pb-7'
                : 'max-md:hidden!'
            }
            style={{ flex: '1 1 400px', maxWidth: 440, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            {hoja && (
              <div className="md:hidden!" style={{ display: 'flex', alignItems: 'center' }}>
                <h2 style={{ fontSize: 17, fontWeight: 600 }}>Resultado</h2>
                <button type="button" className="btn g ico" aria-label="Cerrar" onClick={() => setHoja(false)} style={{ marginLeft: 'auto', width: 40, height: 40 }}>
                  <Ic n="x" />
                </button>
              </div>
            )}
            <EnlacePago leadKey={negocio.leadKey} nombre={negocio.nombre} />
            <div className="card max-md:hidden!" style={{ padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 12 }}>
              <span className={tonoH === 'neutro' ? 'dot' : `dot ${tonoH}`} style={{ width: 10, height: 10 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 18, fontWeight: 600, color: tonoH === 'neutro' ? 'var(--f-tinta-2)' : `var(--f-${tonoH})` }}>{etiquetaEstado}</div>
                <div className="mono tn ell" style={{ fontSize: 12 }}>{detalleCorto(estado)}</div>
              </div>
              <div className="mono tn" style={{ fontSize: 12, textAlign: 'right' }}>
                ahora
                <br />
                {reloj.dia.slice(0, 3)} {reloj.hora}
              </div>
            </div>
            {/* `key`: un panel nuevo por lead, para que las notas no viajen al siguiente. */}
            <PanelLlamada
              key={negocio.leadKey}
              negocio={negocio}
              avisar={avisar}
              webMejorable={webMejorable}
              webSugerida={negocio.web ?? inv?.web.urls[0] ?? null}
              enlaceSiguiente={siguiente}
            />
          </div>
        </div>

        {/* El resumen va al final (16/12/2026, ysst): arriba estorbaba para guardar sin bajar. */}
        <BriefLead
          leadKey={negocio.leadKey}
          nombre={negocio.nombre}
          ciudad={negocio.ciudad}
          conWeb={conWebLead}
          ticket={ticketLead}
          brief={brief}
          proximo={proximo}
        />
      </div>

      {hoja && <div className="scrim md:hidden!" style={{ position: 'fixed', inset: 0, zIndex: 39 }} onClick={() => setHoja(false)} />}

      {/* Barra inferior móvil */}
      {!hoja && (
        <div
          className="md:hidden!"
          style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(72px + env(safe-area-inset-bottom))', zIndex: 30, padding: '10px 12px', background: 'var(--f-barra)', borderTop: '1px solid var(--f-linea)', display: 'flex', gap: 8 }}
        >
          <button type="button" className="btn p lg" style={{ flex: 1, height: 48 }} onClick={() => setHoja(true)}>
            Resultado
          </button>
        </div>
      )}

      {aviso && (
        <div
          key={aviso.id}
          role="status"
          className="float"
          style={{ position: 'fixed', top: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 60, display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', fontSize: 13 }}
        >
          <Ic n={aviso.tono === 'rojo' ? 'x' : 'check'} t="s" className={aviso.tono === 'rojo' ? 'cn' : 'cs'} />
          {aviso.texto}
        </div>
      )}
    </main>
  )
}

function Datoscrudos({ negocio, abiertos, alternar }: { negocio: Negocio; abiertos: boolean; alternar: () => void }) {
  return (
    <div className="rg" style={{ borderBottom: 0 }}>
      <dt>
        <Ic n="archive" t="s" />
        Datos crudos
      </dt>
      <dd>
        <button type="button" className="btn g sm" aria-expanded={abiertos} onClick={alternar} style={{ padding: '0 6px' }}>
          {abiertos ? 'Ocultar ▾' : 'Mostrar ▸'}
        </button>
        {abiertos && (
          <div className="mono" style={{ marginTop: 10, display: 'grid', gridTemplateColumns: 'max-content minmax(0, 1fr)', gap: '4px 18px', fontSize: 12, lineHeight: 1.6 }}>
            {negocio.crudos.map((r) => (
              <div key={r.k} style={{ display: 'contents' }}>
                <span className="tn">{r.k}</span>
                <span className="t2" style={{ overflowWrap: 'anywhere' }}>{r.v}</span>
              </div>
            ))}
          </div>
        )}
      </dd>
    </div>
  )
}
