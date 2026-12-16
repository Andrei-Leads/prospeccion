'use client'

/**
 * La cola de llamadas (rediseño v2, 12/12/2026: lienzos «Cola», «Cola
 * agotada» y «Cola sin oficio»). Elegir el oficio del día y ver a quién toca
 * llamar. Misma lógica que antes; cambia la piel.
 *
 * La búsqueda se hace en el cliente sobre la lista ya cargada: el oficio más
 * grande son unas 400 filas, así que no compensa ir al servidor por cada tecla.
 */

import { createContext, useContext, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { colorHorario, detalleCorto, etiquetaHorario } from '@/lib/horario'
import { escribirOrden, siguienteOrden, type Campo, type Orden } from '@/lib/orden'
import type { FilaLista, CitaPendiente, Tramos } from '@/lib/lista'
import { baseLista, seccionUrl, type Seccion } from '@/lib/seccion'
import { etiquetaResultado } from '@/lib/resultados'
import { diaCorto, fechaCorta } from '@/lib/sin-web'
import { Ic } from '@/components/v2/ic'

const SeccionCtx = createContext<Seccion>('sin_web')
const useSeccion = () => useContext(SeccionCtx)

const enlaceOficio = (seccion: Seccion, nicho: string) => `${baseLista(seccion)}?nicho=${encodeURIComponent(nicho)}`

/** Punto del semáforo «Ahora mismo». */
const PUNTO = { verde: 'dot si', ambar: 'dot ojo', naranja: 'dot na', rojo: 'dot no', gris: 'dot dash' } as const

const ESTILOS = `
.ni{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 8px;padding:7px 10px;border-radius:6px;color:var(--f-tinta-2)!important;text-decoration:none!important;font-size:13px}
.ni:hover{background:var(--f-alto)}.ni.on{background:var(--f-alto-2);color:var(--f-tinta)!important}
.ni .bar{grid-column:1/3;height:2px;background:var(--f-linea);border-radius:1px}.ni .bar i{display:block;height:2px;background:var(--f-si);border-radius:1px}
.tb td.mono{white-space:nowrap}
.sb{display:inline-flex;align-items:center;gap:4px;background:none;border:0;padding:0;font:inherit;color:inherit;letter-spacing:inherit;text-transform:inherit;cursor:pointer;text-decoration:none!important}
.sug{display:flex;flex-direction:column;gap:2px;padding:16px;border-radius:8px;border:1px solid var(--f-linea);background:var(--f-panel);color:var(--f-tinta)!important;text-decoration:none!important;min-width:180px;flex:1}
.sug:hover{background:var(--f-alto);border-color:var(--f-linea-2)}
.tb tbody tr{cursor:pointer}
`

const PILDORA_HOY = { fontSize: 11, fontWeight: 600, color: 'var(--f-lienzo)', background: 'var(--f-no)', padding: '3px 7px', borderRadius: 10 } as const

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
 * se apaga y vuelve el orden de la cola. Es un enlace: el orden viaja en la URL
 * porque las flechas ← → de la ficha recorren exactamente esta secuencia.
 */
function Cabecera({ campo, etiqueta, nicho, orden }: { campo: Campo; etiqueta: string; nicho: string; orden: Orden }) {
  const seccion = useSeccion()
  const activo = orden?.campo === campo
  const siguiente = siguienteOrden(orden, campo)
  const flecha = activo ? (orden.desc ? '↓' : '↑') : '↕'
  return (
    <Link
      href={url(seccion, nicho, escribirOrden(siguiente))}
      scroll={false}
      title={!activo ? `Ordenar por ${etiqueta.toLowerCase()}` : orden.desc ? 'Pulsa otra vez para invertirlo' : 'Pulsa otra vez para volver al orden de la cola'}
      className="sb"
      style={activo ? { color: 'var(--f-tinta)' } : undefined}
    >
      {etiqueta} <span aria-hidden="true">{flecha}</span>
    </Link>
  )
}

function Medidor({ n }: { n: number }) {
  const ALTOS = [14, 18, 22, 18, 14, 22, 18, 22, 14, 18, 22, 18]
  return (
    <div aria-label={`${n} toques hoy`} style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 22 }}>
      {ALTOS.map((h, i) => (
        <span key={i} style={{ width: 4, height: i < n ? h : 10, borderRadius: 1, background: i < n ? 'var(--f-si)' : 'var(--f-linea-2)' }} />
      ))}
    </div>
  )
}

export function ListaLlamadas(props: Parameters<typeof Pantalla>[0] & { seccion: Seccion }) {
  return (
    <SeccionCtx.Provider value={props.seccion}>
      <style>{ESTILOS}</style>
      <Pantalla {...props} />
    </SeccionCtx.Provider>
  )
}

function Pantalla({
  tramos,
  nicho,
  filas,
  agenda,
  orden,
  ordenUrl,
  toquesHoy,
}: {
  totales: Record<Seccion, number>
  tramos: Tramos
  /** null = todavía no se ha elegido oficio. */
  nicho: string | null
  filas: FilaLista[]
  agenda: CitaPendiente[]
  orden: Orden
  ordenUrl: string | null
  toquesHoy: number
  ahora: string
}) {
  const seccion = useSeccion()
  const conWeb = seccion === 'con_web'
  const [busqueda, setBusqueda] = useState('')
  const [soloEmail, setSoloEmail] = useState(false)

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    const base = soloEmail ? filas.filter((f) => f.metricas?.email) : filas
    if (!q) return base
    // Con tres dígitos o más se busca por teléfono.
    const digitos = q.replace(/\D/g, '')
    const aguja = digitos.length >= 3 ? digitos : q
    return base.filter((f) => f.buscable.includes(aguja))
  }, [filas, busqueda, soloEmail])

  const buscando = busqueda.trim().length > 0 || soloEmail
  const agotado = nicho !== null && filas.length === 0
  const sinResultados = buscando && visibles.length === 0 && filas.length > 0
  const nOficios = tramos.tanda.length + tramos.corta.length + tramos.residuales.length

  const explicacion = orden
    ? orden.campo === 'resenas'
      ? orden.desc
        ? 'mejor valorados primero · sin reseñas al final'
        : 'peor valorados primero · sin reseñas al final'
      : orden.desc
        ? 'abiertos primero · sin horario al final'
        : 'cerrados primero · sin horario al final'
    : conWeb
      ? 'compromisos, luego web mejorable, luego por nota'
      : 'ordenados por compromiso y luego por nota'

  return (
    <main style={{ display: 'flex', flexDirection: 'column', minHeight: '100dvh' }}>
      {/* ───────────── La barra ───────────── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 24, padding: '14px 24px', borderBottom: '1px solid var(--f-linea)', background: 'var(--f-barra)' }}>
        <div>
          <div className="lbl">Llamar · {conWeb ? 'Con web' : 'Sin web'}</div>
          <div className="mono" style={{ fontSize: 15, marginTop: 2 }}>
            {tramos.totalPendientes.toLocaleString('es-ES')} <span className="tn">pendientes</span>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginLeft: 'auto' }}>
          <Medidor n={toquesHoy} />
          <div className="mono" style={{ fontSize: 30, fontWeight: 500, lineHeight: 1 }}>{toquesHoy}</div>
          <div>
            <div className="lbl" style={{ color: 'var(--f-tinta-2)' }}>Toques hoy</div>
            <div className="tn" style={{ fontSize: 12 }}>{toquesHoy > 0 ? 'sigue la tanda' : 'tanda sin empezar'}</div>
          </div>
        </div>
        <Link href={conWeb ? '/webs-mejorables?desde=con-web' : '/webs-mejorables'} className="btn g sm">
          <Ic n="globe" t="s" />
          Webs a mejorar
        </Link>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', flex: 1 }}>
        {/* ───────────── Los oficios ───────────── */}
        <aside
          aria-label="Oficio de hoy"
          className="lista-oficios"
          style={{ flex: '1 1 248px', maxWidth: 280, borderRight: '1px solid var(--f-linea)', padding: '18px 12px', display: 'flex', flexDirection: 'column', gap: 4, background: 'var(--f-panel)' }}
        >
          <div style={{ padding: '0 10px 10px' }}>
            <div className="lbl" style={{ color: 'var(--f-tinta)' }}>Oficio de hoy</div>
            <div className="tn" style={{ fontSize: 12, marginTop: 2 }}>{nOficios} oficios · lo demás depende de esto</div>
          </div>
          {tramos.tanda.length > 0 && (
            <>
              <div className="lbl" style={{ padding: '8px 10px 4px', fontSize: 10 }}>Para una tanda entera</div>
              {tramos.tanda.map((o) => (
                <Link key={o.nicho} href={enlaceOficio(seccion, o.nicho)} className={o.nicho === nicho ? 'ni on' : 'ni'} aria-current={o.nicho === nicho ? 'true' : undefined}>
                  <span>{o.nicho}</span>
                  <span className="mono">{o.total}</span>
                  <span className="bar">
                    <i style={{ width: `${Math.max(2, Math.round((o.total / Math.max(1, tramos.mayor)) * 100))}%` }} />
                  </span>
                </Link>
              ))}
            </>
          )}
          {tramos.corta.length > 0 && (
            <>
              <div className="lbl" style={{ padding: '14px 10px 4px', fontSize: 10 }}>Cola corta · un rato</div>
              {tramos.corta.map((o) => (
                <Link key={o.nicho} href={enlaceOficio(seccion, o.nicho)} className={o.nicho === nicho ? 'ni on' : 'ni'} aria-current={o.nicho === nicho ? 'true' : undefined}>
                  <span>{o.nicho}</span>
                  <span className="mono">{o.total}</span>
                </Link>
              ))}
            </>
          )}
          {/* Un oficio agotado no sale en los tramos: se añade para que se vea dónde estás. */}
          {agotado && !tramos.residuales.some((o) => o.nicho === nicho) && (
            <Link href={enlaceOficio(seccion, nicho)} className="ni on" aria-current="true">
              <span>{nicho}</span>
              <span className="mono">0</span>
            </Link>
          )}
          {tramos.residuales.length > 0 && (
            <>
              <div className="lbl" style={{ padding: '14px 10px 6px', fontSize: 10 }}>Residuales · {tramos.totalResiduales} leads</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '0 10px' }}>
                {tramos.residuales.map((o) => (
                  <Link key={o.nicho} href={enlaceOficio(seccion, o.nicho)} className={o.nicho === nicho ? 'chip solid' : 'chip'} style={{ height: 26, textDecoration: 'none' }}>
                    {o.nicho} {o.total}
                  </Link>
                ))}
              </div>
              <p className="tn" style={{ fontSize: 12, padding: '8px 10px 0' }}>Menos de 4 leads: no dan para una tanda, se llaman de propina.</p>
            </>
          )}
        </aside>

        {/* ───────────── El contenido ───────────── */}
        <section style={{ flex: '999 1 640px', minWidth: 0, padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: agotado ? 16 : 14 }}>
          {nicho === null ? (
            <SinElegir tramos={tramos} />
          ) : (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: '12px 20px' }}>
                <div>
                  <h1 style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-0.01em' }}>{nicho}</h1>
                  <div className="mono tn" style={{ fontSize: 12, marginTop: 2 }}>
                    {filas.length} {filas.length === 1 ? 'pendiente' : 'pendientes'} · {explicacion}
                    {buscando && ` · ${visibles.length} de ${filas.length}`}
                  </div>
                </div>
                {conWeb && (
                  <button type="button" className={soloEmail ? 'pill on' : 'pill'} aria-pressed={soloEmail} style={{ marginLeft: 'auto' }} onClick={() => setSoloEmail((v) => !v)}>
                    <Ic n="mail" t="s" />
                    Solo con email
                  </button>
                )}
                <label style={{ marginLeft: conWeb ? undefined : 'auto', position: 'relative', width: conWeb ? 260 : 280 }}>
                  <span style={{ position: 'absolute', left: 10, top: 9 }} className="tn">
                    <Ic n="search" t="s" />
                  </span>
                  <input
                    className="inp"
                    placeholder="Nombre, teléfono o dueño…"
                    aria-label="Buscar en la lista"
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    style={{ paddingLeft: 32 }}
                  />
                </label>
              </div>

              {agotado ? (
                <Agotado agenda={agenda} tramos={tramos} nicho={nicho} />
              ) : (
                <>
                  {!sinResultados && (
                    <div className="card" style={{ overflow: 'auto', position: 'relative', maxHeight: 'calc(100dvh - 180px)', minHeight: 320 }}>
                      {/* La lista se desplaza dentro de la tarjeta (alto = pantalla menos cabecera y título) y la fila de títulos se queda arriba (sticky). */}
                      {/* Ancho fijo: las columnas respetan su % y el texto largo de Negocio se parte en líneas en vez de ensanchar la tabla. */}
                      <table className="tb" style={{ tableLayout: 'fixed', minWidth: conWeb ? 1040 : 900 }}>
                        <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
                          <tr>
                            <th scope="col" style={{ width: conWeb ? '22%' : '28%' }}>Negocio</th>
                            {conWeb && <th scope="col" style={{ width: '12%' }}>Web</th>}
                            <th scope="col" style={{ width: '10%' }}>Teléfono</th>
                            <th scope="col" style={{ width: '9%' }}>
                              <Cabecera campo="resenas" etiqueta="Reseñas" nicho={nicho} orden={orden} />
                            </th>
                            <th scope="col" style={{ width: '12%' }}>
                              <Cabecera campo="abierto" etiqueta="Ahora mismo" nicho={nicho} orden={orden} />
                            </th>
                            <th scope="col" style={{ width: '16%' }}>Señales</th>
                            <th scope="col" style={{ width: '12%' }}>Etapa</th>
                            <th scope="col" style={{ width: '10%' }}>Próximo paso</th>
                            <th scope="col" style={{ width: 36 }}>
                              <span className="sr-only">Abrir</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {visibles.map((f) => (
                            <Fila key={f.leadKey} f={f} nicho={nicho} ordenUrl={ordenUrl} />
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* El cierre solo tiene sentido sobre la lista entera. */}
                  {!buscando && filas.length > 0 && filas.length <= 3 && (
                    <div className="card" style={{ padding: '18px 20px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
                      <span className="lbl" style={{ color: 'var(--f-tinta)' }}>Fin de la lista</span>
                      <span className="tn" style={{ fontSize: 13 }}>
                        {filas.length === 1
                          ? `Es el único de ${nicho} pendiente: cuélalo entre llamadas de otro oficio.`
                          : `Son los ${filas.length} únicos de ${nicho} pendientes: cuélalos entre llamadas de otro oficio.`}
                      </span>
                      <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                        <OtrosOficios tramos={tramos} excluye={nicho} pequeno />
                      </span>
                    </div>
                  )}

                  {sinResultados && (
                    <div className="card" style={{ padding: '18px 20px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
                      <span>
                        {busqueda.trim()
                          ? `Ningún negocio de este oficio con «${busqueda.trim()}»${soloEmail ? ' y con email' : ''}`
                          : 'Ningún negocio de este oficio con email (todavía)'}
                      </span>
                      <button
                        type="button"
                        className="btn sm"
                        style={{ marginLeft: 'auto' }}
                        onClick={() => {
                          setBusqueda('')
                          setSoloEmail(false)
                        }}
                      >
                        Borrar búsqueda
                      </button>
                    </div>
                  )}

                  <p className="tn" style={{ fontSize: 12 }}>
                    <span className="mono" style={{ ...PILDORA_HOY, padding: '2px 6px' }}>HOY</span> si toca hoy o está vencido; si no, su fecha en ámbar. Filas sin dato al ordenar: siempre al final.
                  </p>
                </>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  )
}

function Fila({ f, nicho, ordenUrl }: { f: FilaLista; nicho: string; ordenUrl: string | null }) {
  const seccion = useSeccion()
  const router = useRouter()
  const href = url(seccion, nicho, ordenUrl, f.leadKey)
  const color = colorHorario(f.horario)
  const { etiqueta } = etiquetaHorario(f.horario)
  const detalle = detalleCorto(f.horario)
  const inv = f.investigacion
  const antiguo = f.nIntentos > 0 && f.ultimoResultado === 'contactado'
  const dominio = f.web ? f.web.replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '') : null

  return (
    <tr className={f.urge ? 'urg' : undefined} onClick={(e) => !(e.target as HTMLElement).closest('a') && router.push(href)}>
      <td>
        <Link href={href} className="plain" style={{ display: 'block', color: 'var(--f-tinta)', fontWeight: 600, overflowWrap: 'anywhere' }}>
          {f.nombre}
        </Link>
        <div className="mono tn" style={{ fontSize: 11, marginTop: 2, lineHeight: 1.45, overflowWrap: 'anywhere' }}>
          {f.ciudad ?? '—'}
          {inv?.dueno && (
            <>
              {' · '}
              <Ic n="user" t="s" style={{ width: 11, height: 11 }} /> {inv.dueno}
            </>
          )}
          {inv && inv.seDedicaA.length > 0 && <> · {inv.seDedicaA.slice(0, 2).join(', ')}</>}
        </div>
      </td>
      {seccion === 'con_web' && (
        <td className="mono ce ell" style={{ fontSize: 12, maxWidth: 0 }} title={f.web ?? undefined}>
          {dominio ?? '—'}
        </td>
      )}
      <td className="mono" style={{ whiteSpace: 'nowrap' }}>{f.telefono ?? '—'}</td>
      <td className="mono">
        {f.nota !== null ? (
          <>
            <span className="cst">★</span> {f.nota.toFixed(1).replace('.', ',')} <span className="tn">({f.nResenas})</span>
          </>
        ) : (
          /* 🔴 Nunca «★ 0,0»: sin reseñas no es una nota de cero. */
          <span className="chip dash">sin reseñas</span>
        )}
      </td>
      <td>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span className={PUNTO[color]} />
          {etiqueta}
        </div>
        {detalle && f.horario.estado !== 'abierto_24h' && (
          <div className="mono tn" style={{ fontSize: 11, paddingLeft: 14 }}>{detalle}</div>
        )}
      </td>
      <td>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {f.nFotos === 0 ? <span className="chip na">sin fotos propias</span> : <span className="chip">{f.nFotos} fotos</span>}
          {f.respondeResenas && <span className="chip en">✦ responde</span>}
          {inv?.tieneWeb === 'si' && <span className="chip no">⚠ tiene web</span>}
          {inv?.calidadWeb && <span className={inv.calidadWeb === 'buena' ? 'chip' : inv.calidadWeb === 'mejorable' ? 'chip na' : 'chip si'}>web {inv.calidadWeb}</span>}
          {f.metricas?.carga === false && <span className="chip si">no carga</span>}
          {f.metricas?.nota != null && (
            <span title="Nota de rendimiento de PageSpeed (móvil)" className={f.metricas.nota >= 90 ? 'chip' : f.metricas.nota >= 50 ? 'chip na' : 'chip no'}>
              PSI {f.metricas.nota}
            </span>
          )}
          {f.metricas?.email && (
            <span title={f.metricas.email} className="chip">
              ✉ email
            </span>
          )}
          {f.webMejorable && <span className="chip en">web mejorable</span>}
        </div>
      </td>
      <td>
        {antiguo ? (
          <span className="chip dash t2" title="Resultado que ya no existe. Al llamar, elige Filtro, Contactado o Lo pensará.">
            Contactado (antiguo)
          </span>
        ) : (
          <span className="chip solid">{etiquetaResultado(f.ultimoResultado, f.nIntentos)}</span>
        )}
        {f.nIntentos > 0 && <span className="mono tn" style={{ fontSize: 11 }}> ·{f.nIntentos}</span>}
      </td>
      <td className={f.urge || f.compromiso ? undefined : 'mono tn'}>
        {f.urge ? <span className="mono" style={PILDORA_HOY}>HOY</span> : f.compromiso ? <span className="mono co" style={{ fontSize: 12 }}>{f.compromiso}</span> : '—'}
      </td>
      <td className="tn">
        <Ic n="right" t="s" />
      </td>
    </tr>
  )
}

function OtrosOficios({ tramos, excluye, pequeno }: { tramos: Tramos; excluye: string; pequeno?: boolean }) {
  const seccion = useSeccion()
  const otros = [...tramos.tanda, ...tramos.corta].filter((o) => o.nicho !== excluye).slice(0, 3)
  return (
    <>
      {otros.map((o) => (
        <Link key={o.nicho} href={enlaceOficio(seccion, o.nicho)} className={pequeno ? 'btn sm' : 'btn'}>
          {o.nicho} {!pequeno && <span className="mono tn">{o.total}</span>}
        </Link>
      ))}
    </>
  )
}

function SinElegir({ tramos }: { tramos: Tramos }) {
  const seccion = useSeccion()
  const sugeridos = [...tramos.tanda, ...tramos.corta].slice(0, 3)
  const nOficios = tramos.tanda.length + tramos.corta.length + tramos.residuales.length
  return (
    <div style={{ maxWidth: 760, margin: '60px auto 0', display: 'flex', flexDirection: 'column', gap: 18, width: '100%' }}>
      <h1 style={{ fontSize: 26, fontWeight: 600 }}>
        ¿Qué oficio trabajas hoy?{' '}
        {seccion === 'con_web' && (
          <span className="ce" style={{ fontSize: 18, fontWeight: 500 }}>
            · <Ic n="globe" /> con web
          </span>
        )}
      </h1>
      <p className="t3">Elige uno a la izquierda y aparece su lista. Es la única decisión de esta pantalla.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        {sugeridos.map((o) => (
          <Link key={o.nicho} href={enlaceOficio(seccion, o.nicho)} className="sug">
            <span className="mono cs" style={{ fontSize: 32, fontWeight: 500 }}>{o.total}</span>
            <span style={{ fontWeight: 600 }}>{o.nicho}</span>
            <span className="lbl">Pendientes</span>
          </Link>
        ))}
      </div>
      <p className="mono tn" style={{ fontSize: 12 }}>
        {tramos.totalPendientes.toLocaleString('es-ES')} pendientes repartidos en {nOficios} oficios
      </p>
    </div>
  )
}

function Agotado({ agenda, tramos, nicho }: { agenda: CitaPendiente[]; tramos: Tramos; nicho: string }) {
  return (
    <div className="card" style={{ padding: 28, display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div className="lbl" style={{ fontSize: 12, color: 'var(--f-tinta)' }}>Oficio agotado · nada que hacer aquí hoy</div>
      {agenda.length > 0 ? (
        <div>
          <div className="lbl" style={{ marginBottom: 8 }}>Vuelven a la cola</div>
          <table className="tb" style={{ maxWidth: 640, border: '1px solid var(--f-linea)', borderRadius: 6 }}>
            <thead>
              <tr>
                <th scope="col" style={{ width: '18%' }}>Fecha</th>
                <th scope="col" style={{ width: '52%' }}>Negocio</th>
                <th scope="col" style={{ width: '30%' }}>Etapa</th>
              </tr>
            </thead>
            <tbody>
              {agenda.map((a) => (
                <tr key={`${a.dia}-${a.nombre}`} style={{ cursor: 'default' }}>
                  <td className="mono co">{diasHasta(a.dia) < 7 ? diaCorto(a.dia) : fechaCorta(a.dia)}</td>
                  <td>{a.nombre}</td>
                  <td>
                    <span className="chip solid">{etiquetaResultado(a.resultado, 1)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="t3">Ni pendientes ni citas futuras en {nicho}: elige otro oficio.</p>
      )}
      <div>
        <div className="lbl" style={{ marginBottom: 8 }}>Sigue por aquí</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <OtrosOficios tramos={tramos} excluye={nicho} />
        </div>
      </div>
    </div>
  )
}

function diasHasta(dia: string) {
  return Math.round((Date.parse(dia + 'T12:00:00Z') - Date.now()) / 86_400_000)
}
