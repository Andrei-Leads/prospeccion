'use client'

/**
 * Clientes · ficha de un cliente (lienzos «Cliente» y «Movil · ficha»):
 * cabecera con estado y origen, «Suscripción» con su aviso, «Cobros»,
 * «Historial» (con nota), y al lado «Contacto», «Web», «Lead» y «Notas».
 * En el móvil, una columna en el orden del lienzo.
 */

import Link from 'next/link'
import { useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Ic } from '@/components/v2/ic'
import { ENLACE_PORTAL } from '@/lib/clientes/planes'
import { ENLACES_DE_PAGO, enlaceDePago } from '@/lib/clientes/enlace-lead'
import type { ClienteDetalle } from '@/lib/clientes/consultas'
import { enlaceCrm, enlaceStripe, enlaceWhatsApp, estadoChip, telefonoParaCopiar, telefonoVisible } from '../lista/formato'
import { copiar, EnlaceMenu, ItemMenu, MenuMas, NombreCortado, SepMenu } from '../lista/piezas'
import { banner, filaHistorial, filasCobros, subtitulo, suscripcion, webChip, type AccionBanner } from './formato'
import { accionAnotarNota, accionGuardarNotas, accionMarcarDespublicada, accionPasarASinAsignar } from '@/app/(clientes)/clientes/[id]/acciones'
import { useRouter } from 'next/navigation'
import { DialogoBaja, DialogoCobro, EditarWeb } from './dialogos'

function copiarPortal() {
  if (!ENLACE_PORTAL) toast.error('Falta configurar el portal de clientes de Stripe')
  else void copiar(ENLACE_PORTAL, 'Enlace para cambiar la tarjeta copiado')
}

/** Pago único → plan mensual: el enlace estándar, identificado con su lead si lo tiene. */
function copiarPlanMensual(leadKey: string | null) {
  const url = leadKey ? enlaceDePago('estandar', leadKey) : ENLACES_DE_PAGO[0].base
  void copiar(url, 'Enlace del plan mensual copiado')
}

const lblTinta: React.CSSProperties = { color: 'var(--f-tinta)' }

export function FichaCliente({ c }: { c: ClienteDetalle }) {
  const [dlg, setDlg] = useState<'cobro' | 'baja' | null>(null)
  const vincular = useVincular()
  const est = estadoChip(c)
  const crm = enlaceCrm(c.leadKey)
  const stripe = enlaceStripe(c.stripe.customerId, c.livemode)
  const telefono = c.telefono ?? c.lead?.telefono ?? null
  const wa = enlaceWhatsApp(telefono)
  // «Llamar» abre el lead en el CRM (allí está el marcado); sin lead, `tel:`.
  const llamar = crm ?? (telefono ? `tel:${telefono.replace(/[^\d+]/g, '')}` : null)
  const manual = c.origen === 'manual'
  const s = suscripcion(c)
  const b = banner(c, wa, llamar)
  const cobros = filasCobros(c)
  const ciudad = c.lead?.ciudad

  const menu = (clase: string, estilo?: React.CSSProperties) => (
    <MenuMas etiqueta="Más acciones" className={clase} style={estilo}>
      {manual && c.estado !== 'baja' && (
        <ItemMenu icono="plus" onClick={() => setDlg('cobro')}>Registrar cobro</ItemMenu>
      )}
      {!manual && c.estado !== 'baja' && c.estado !== 'pago_unico' && (
        <ItemMenu icono="copy" onClick={copiarPortal}>Copiar enlace para cambiar tarjeta</ItemMenu>
      )}
      {telefono && <ItemMenu icono="copy" onClick={() => void copiar(telefonoParaCopiar(telefono), 'Teléfono copiado')}>Copiar teléfono</ItemMenu>}
      {c.email && <ItemMenu icono="copy" onClick={() => void copiar(c.email!, 'Email copiado')}>Copiar email</ItemMenu>}
      {!c.leadKey && <ItemMenu icono="link" onClick={() => vincular(c.id)}>Vincular a un lead</ItemMenu>}
      {stripe && <EnlaceMenu icono="ext" href={stripe}>Ver en Stripe ↗</EnlaceMenu>}
      {manual && c.estado !== 'baja' && (
        <>
          <SepMenu />
          <ItemMenu icono="archive" onClick={() => setDlg('baja')}>Dar de baja a mano</ItemMenu>
        </>
      )}
    </MenuMas>
  )

  return (
    <main className="px-4 pt-1.5 pb-[18px] md:px-7 md:pt-[22px] md:pb-12">
      <div style={{ maxWidth: 1160, margin: '0 auto', display: 'flex', flexDirection: 'column' }} className="gap-3.5 md:gap-[18px]">
        {/* Cabecera */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Link href="/clientes/lista" className="btn g sm plain max-md:h-10!" style={{ alignSelf: 'flex-start', marginLeft: -8 }}>
            <Ic n="left" t="s" />
            Clientes
          </Link>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px 14px', minWidth: 0 }}>
            <h1 className="text-[24px] md:text-[26px] md:max-w-full md:overflow-hidden md:text-ellipsis md:whitespace-nowrap" style={{ fontWeight: 600, minWidth: 0, overflowWrap: 'anywhere' }} title={c.nombre}>
              {c.nombre}
            </h1>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className={`est ${est.c}`}>{est.t}</span>
              <span className="src">{manual ? 'Manual' : 'Stripe'}</span>
              {ciudad && <span className="mono tn md:hidden!" style={{ fontSize: 12 }}>{ciudad}</span>}
            </span>
            <div className="max-md:hidden!" style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
              {crm && (
                <Link href={crm} className="btn plain">
                  <Ic n="user" t="s" />
                  Ver en el CRM
                </Link>
              )}
              {stripe && (
                <a href={stripe} className="btn plain" target="_blank" rel="noopener noreferrer">
                  <Ic n="ext" t="s" />
                  Ver en Stripe ↗
                </a>
              )}
              {menu('btn ico')}
            </div>
          </div>
          <div className="mono tn max-md:hidden" style={{ fontSize: 12 }}>{subtitulo(c)}</div>
          {/* Móvil: Llamar | WhatsApp | ⋯ */}
          <div className="md:hidden!" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 48px', gap: 8, marginTop: 6 }}>
            {llamar ? (
              llamar.startsWith('tel:') ? (
                <a href={llamar} className="btn plain" style={{ height: 44 }}><Ic n="phone" t="s" />Llamar</a>
              ) : (
                <Link href={llamar} className="btn plain" style={{ height: 44 }}><Ic n="phone" t="s" />Llamar</Link>
              )
            ) : (
              <button type="button" className="btn" style={{ height: 44 }} disabled><Ic n="phone" t="s" />Llamar</button>
            )}
            {wa ? (
              <a href={wa} className="btn plain" style={{ height: 44 }} target="_blank" rel="noopener noreferrer"><Ic n="wa" t="s" />WhatsApp</a>
            ) : (
              <button type="button" className="btn" style={{ height: 44 }} disabled><Ic n="wa" t="s" />WhatsApp</button>
            )}
            {menu('btn ico', { height: 44, width: 48 })}
          </div>
        </div>

        <div className="cf-cols">
          <div className="cf-main">
            {/* Suscripción */}
            <section className="card cf-o1" aria-labelledby="sus" style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, minWidth: 0 }}>
                <h2 id="sus" className="lbl" style={lblTinta}>Suscripción</h2>
                <span className="t2 ell max-md:hidden" style={{ fontSize: 13 }}>{c.planNombre ?? (c.cuota != null ? 'Cuota mensual' : 'Pago único')}</span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '6px 24px' }}>
                <span className="mono text-[26px] md:text-[30px]" style={{ fontWeight: 500, letterSpacing: '-.02em', color: s.color }}>{s.precio}</span>
                {s.datos.map((d) => (
                  <span key={d.k} className="cf-kv cf-kv-tira">
                    <span className="tn" style={{ fontSize: 11 }}>{d.k}</span>
                    <span className="mono" style={{ fontSize: 14, color: d.color ?? 'var(--f-tinta)' }}>{d.v}</span>
                  </span>
                ))}
              </div>
              <dl className="kv md:hidden!" style={{ margin: 0, gridTemplateColumns: '120px minmax(0, 1fr)' }}>
                <dt>Plan</dt>
                <dd>{c.planNombre ?? '—'}</dd>
                {s.datos.map((d) => (
                  <Par key={d.k} k={d.k} v={d.v} color={d.color} />
                ))}
              </dl>
              {b && (
                <div className={`banner ${b.clase}`} role="status">
                  <Ic n={b.icono} style={{ color: b.color, marginTop: 2 }} />
                  <span style={{ flex: '1 1 300px' }}>{b.texto}</span>
                  {b.acciones.length > 0 && (
                    <span style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {b.acciones.map((a, i) => (
                        <BotonBanner key={a.tipo} a={a} primario={i === 0 && (a.tipo === 'portal' || a.tipo === 'despublicar')} clienteId={c.id} nombre={c.nombre} leadKey={c.leadKey} />
                      ))}
                    </span>
                  )}
                </div>
              )}
            </section>

            {/* Cobros */}
            <section className="card cf-o2" aria-labelledby="cob" style={{ overflow: 'clip' }}>
              <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--f-linea)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <h2 id="cob" style={{ fontSize: 14, fontWeight: 600 }}>Cobros</h2>
                <span className="mono tn" style={{ fontSize: 12 }}>{cobros.length}</span>
                {manual && c.estado !== 'baja' && (
                  <button type="button" className="btn sm" style={{ marginLeft: 'auto' }} onClick={() => setDlg('cobro')}>
                    <Ic n="plus" t="s" />
                    Registrar cobro
                  </button>
                )}
              </div>
              {cobros.length === 0 ? (
                <p className="tn" style={{ fontSize: 13, padding: '20px 16px', textAlign: 'center' }}>
                  {manual ? 'Todavía no hay cobros. Apunta aquí los que te pague.' : 'Todavía no hay cobros.'}
                </p>
              ) : (
                <>
                  <table className="tb max-md:hidden!" style={{ tableLayout: 'fixed' }}>
                    <thead>
                      <tr>
                        <th scope="col" style={{ width: '16%' }}>Fecha</th>
                        <th scope="col" style={{ width: '34%' }}>Concepto</th>
                        <th scope="col" className="num" style={{ width: '16%' }}>Importe</th>
                        <th scope="col" style={{ width: '16%' }}>Estado</th>
                        <th scope="col" style={{ width: '18%' }}>Factura</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cobros.map((f) => (
                        <tr key={f.clave}>
                          <td className="mono t2">{f.fecha}</td>
                          <td className="ell" title={f.concepto}>{f.concepto}</td>
                          <td className="num">{f.importe}</td>
                          <td><span className={`est ${f.estado.c}`}>{f.estado.t}</span></td>
                          <td>
                            {f.factura.tipo === 'codigo' ? (
                              <span className="mono">{f.factura.t}</span>
                            ) : f.factura.tipo === 'pendiente' ? (
                              <Link href={`/clientes/facturas?cobro=${f.factura.cobroId}`} className="chip ojo plain" style={{ textDecoration: 'none' }} title="Emitir la factura de este cobro">
                                Pendiente
                              </Link>
                            ) : (
                              <span className="tn">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <ul className="md:hidden!" style={{ listStyle: 'none', margin: 0, padding: '10px 14px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {cobros.map((f) => (
                      <li key={f.clave} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <div style={{ minWidth: 0 }}>
                            <div className="ell">{f.concepto}</div>
                            <div className="mono tn" style={{ fontSize: 12 }}>
                              {f.fecha} · <span className={f.estado.c === 'si' ? 'cs' : f.estado.c === 'no' ? 'cn' : 'co'}>{f.estado.t}</span>
                              {f.factura.tipo === 'codigo' && ` · ${f.factura.t}`}
                            </div>
                          </div>
                          <span className="num">{f.importe}</span>
                        </div>
                        {f.factura.tipo === 'pendiente' && (
                          <Link href={`/clientes/facturas?cobro=${f.factura.cobroId}`} className="btn plain" style={{ height: 40, color: 'var(--f-ojo)' }}>
                            <Ic n="receipt" t="s" />
                            Factura pendiente · Emitir
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>

            <Historial c={c} />
          </div>

          <aside className="cf-aside" aria-label="Datos del cliente">
            <Contacto c={c} telefono={telefono} llamar={llamar} wa={wa} />
            <TarjetaWeb c={c} />
            <section className="card cf-o7" aria-labelledby="lea" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <h2 id="lea" className="lbl" style={lblTinta}>Lead</h2>
              {c.lead ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, minWidth: 0 }}>
                  <span style={{ minWidth: 0, flex: '0 1 auto' }}>
                    <NombreCortado texto={c.lead.titulo ?? c.lead.leadKey} className="ell" style={{ fontWeight: 600 }} />
                  </span>
                  {c.lead.ticketId && <span className="mono tn" style={{ fontSize: 12 }}>#{c.lead.ticketId}</span>}
                  <Link href={crm!} style={{ marginLeft: 'auto', fontSize: 13, whiteSpace: 'nowrap' }}>Ver en el CRM</Link>
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                  <span className="tn">Sin lead del CRM</span>
                  <BotonVincular clienteId={c.id} />
                </div>
              )}
            </section>
            <Notas c={c} />
          </aside>

          {crm && (
            <Link href={crm} className="btn plain md:hidden! cf-o8" style={{ height: 44 }}>
              <Ic n="user" t="s" />
              Ver en el CRM
            </Link>
          )}
        </div>
      </div>

      {manual && (
        <>
          <DialogoCobro abierto={dlg === 'cobro'} onCerrar={() => setDlg(null)} c={c} />
          <DialogoBaja abierto={dlg === 'baja'} onCerrar={() => setDlg(null)} c={c} />
        </>
      )}
    </main>
  )
}

function Par({ k, v, color, clase }: { k: string; v: string; color?: string; clase?: string }) {
  return (
    <>
      <dt>{k}</dt>
      <dd className={clase ?? 'mono'} style={color ? { color } : undefined}>{v}</dd>
    </>
  )
}

function BotonBanner({ a, primario, clienteId, nombre, leadKey }: { a: AccionBanner; primario: boolean; clienteId: number; nombre: string; leadKey: string | null }) {
  const [pendiente, empezar] = useTransition()
  const clase = `btn${primario ? ' p' : ''}`
  switch (a.tipo) {
    case 'portal':
      return <button type="button" className={clase} onClick={copiarPortal}><Ic n="copy" t="s" />Copiar enlace para cambiar tarjeta</button>
    case 'whatsapp':
      return <a href={a.href} className={`${clase} plain`} target="_blank" rel="noopener noreferrer"><Ic n="wa" t="s" />WhatsApp</a>
    case 'llamar':
      return a.href.startsWith('tel:') ? (
        <a href={a.href} className={`${clase} plain`}><Ic n="phone" t="s" />Llamar</a>
      ) : (
        <Link href={a.href} className={`${clase} plain`}><Ic n="phone" t="s" />Llamar</Link>
      )
    case 'plan-mensual':
      return <button type="button" className={clase} onClick={() => copiarPlanMensual(leadKey)}><Ic n="copy" t="s" />Copiar enlace del plan mensual</button>
    case 'despublicar':
      return (
        <button
          type="button"
          className={clase}
          disabled={pendiente}
          aria-busy={pendiente || undefined}
          onClick={() =>
            empezar(async () => {
              const r = await accionMarcarDespublicada(clienteId)
              if (r.ok) {
                toast.success(`Web de ${nombre} marcada como despublicada`)
                window.dispatchEvent(new Event('clientes-cambio'))
              } else toast.error(r.error)
            })
          }
        >
          <Ic n="globeoff" t="s" />
          Marcar despublicada
        </button>
      )
  }
}

// ───────── Historial ─────────

const MAX_HISTORIAL = 12

function Historial({ c }: { c: ClienteDetalle }) {
  const [nota, setNota] = useState('')
  const [todo, setTodo] = useState(false)
  const [pendiente, empezar] = useTransition()
  const filas = c.eventos.map(filaHistorial)
  const vistas = todo ? filas : filas.slice(0, MAX_HISTORIAL)

  function anadir(e: React.FormEvent) {
    e.preventDefault()
    const t = nota.trim()
    if (!t || pendiente) return
    empezar(async () => {
      const r = await accionAnotarNota(c.id, t)
      if (r.ok) {
        setNota('')
        toast.success('Nota añadida al historial')
      } else toast.error(r.error)
    })
  }

  return (
    <section className="card cf-o5" aria-labelledby="his" style={{ overflow: 'clip' }}>
      <div className="max-md:border-b-0! max-md:pb-0!" style={{ padding: '12px 16px', borderBottom: '1px solid var(--f-linea)' }}>
        <h2 id="his" className="max-md:hidden" style={{ fontSize: 14, fontWeight: 600 }}>Historial</h2>
        <h2 className="lbl md:hidden" style={lblTinta}>Historial</h2>
      </div>
      {filas.length === 0 ? (
        <p className="tn" style={{ fontSize: 13, padding: '16px' }}>Todavía no hay nada en el historial.</p>
      ) : (
        <ol className="cf-his" style={{ listStyle: 'none', margin: 0, padding: '6px 0 10px' }}>
          {vistas.map((h) => (
            <li key={h.id}>
              <span className={`dot ${h.dot}`} style={{ marginTop: 5 }} aria-hidden />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{h.texto}</div>
                <div className="mono tn" style={{ fontSize: 11, marginTop: 2 }}>
                  {h.cuando}
                  <span className="md:hidden!"> · {h.fuente}</span>
                </div>
              </div>
              <span className="src">{h.fuente}</span>
            </li>
          ))}
        </ol>
      )}
      {filas.length > MAX_HISTORIAL && (
        <div style={{ padding: '0 16px 10px' }}>
          <button type="button" className="btn g sm" onClick={() => setTodo((v) => !v)} aria-expanded={todo}>
            {todo ? 'Ver menos' : `Ver todo (${filas.length})`}
          </button>
        </div>
      )}
      <form className="max-md:hidden!" onSubmit={anadir} style={{ display: 'flex', gap: 6, padding: '0 16px 14px' }}>
        <input
          className="inp"
          placeholder="Añadir una nota al historial…"
          aria-label="Añadir una nota al historial"
          value={nota}
          maxLength={2000}
          onChange={(e) => setNota(e.target.value)}
        />
        <button type="submit" className="btn" disabled={!nota.trim() || pendiente} aria-busy={pendiente || undefined}>
          Añadir
        </button>
      </form>
    </section>
  )
}

// ───────── Contacto ─────────

function Contacto({ c, telefono, llamar, wa }: { c: ClienteDetalle; telefono: string | null; llamar: string | null; wa: string | null }) {
  const filas: { k: string; v: string | null; copiar?: string; mono?: boolean; falta?: string }[] = [
    { k: 'Nombre', v: c.contactoNombre },
    { k: 'Teléfono', v: telefonoVisible(telefono), copiar: telefono ? telefonoParaCopiar(telefono) : undefined, mono: true },
    { k: 'Email', v: c.email, copiar: c.email ?? undefined, mono: true },
    { k: 'Dirección', v: c.direccion },
    { k: 'NIF', v: c.nif, copiar: c.nif ?? undefined, mono: true, falta: 'NIF no indicado' },
  ]
  return (
    <section className="card cf-o3" aria-labelledby="con" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2 id="con" className="lbl" style={lblTinta}>Contacto</h2>
      <dl className="kv" style={{ margin: 0, gridTemplateColumns: '76px minmax(0, 1fr) auto' }}>
        {filas.map((f) => (
          <ParContacto key={f.k} f={f} />
        ))}
      </dl>
      <div className="max-md:hidden!" style={{ display: 'flex', gap: 6 }}>
        {llamar ? (
          llamar.startsWith('tel:') ? (
            <a href={llamar} className="btn plain" style={{ flex: 1 }}><Ic n="phone" t="s" />Llamar</a>
          ) : (
            <Link href={llamar} className="btn plain" style={{ flex: 1 }} title="Abre el lead en el CRM para llamar"><Ic n="phone" t="s" />Llamar</Link>
          )
        ) : (
          <button type="button" className="btn" style={{ flex: 1 }} disabled><Ic n="phone" t="s" />Llamar</button>
        )}
        {wa ? (
          <a href={wa} className="btn plain" style={{ flex: 1 }} target="_blank" rel="noopener noreferrer"><Ic n="wa" t="s" />WhatsApp</a>
        ) : (
          <button type="button" className="btn" style={{ flex: 1 }} disabled><Ic n="wa" t="s" />WhatsApp</button>
        )}
      </div>
    </section>
  )
}

function ParContacto({ f }: { f: { k: string; v: string | null; copiar?: string; mono?: boolean; falta?: string } }) {
  const vacio = !f.v
  return (
    <>
      <dt>{f.k}</dt>
      <dd className={!vacio && f.mono ? 'mono' : undefined} style={{ color: vacio ? (f.falta ? 'var(--f-ojo)' : 'var(--f-tenue)') : 'var(--f-tinta)', overflowWrap: 'anywhere' }}>
        {f.v ?? f.falta ?? '—'}
      </dd>
      {f.copiar ? (
        <button
          type="button"
          className="btn g ico sm max-md:h-10! max-md:w-10!"
          aria-label={`Copiar ${f.k.toLowerCase()}`}
          style={{ width: 26 }}
          onClick={() => void copiar(f.copiar!, `${f.k} copiado`)}
        >
          <Ic n="copy" t="s" />
        </button>
      ) : (
        <span aria-hidden />
      )}
    </>
  )
}

// ───────── Web ─────────

function TarjetaWeb({ c }: { c: ClienteDetalle }) {
  const [editar, setEditar] = useState(false)
  const [pendiente, empezar] = useTransition()
  const chip = webChip(c.webEstado, c.webDespublicarDesde)
  const url = c.webUrl ?? (c.webDominio ? `https://${c.webDominio}` : null)
  const nada = !c.webDominio && !c.webRepo && !c.webUrl
  return (
    <section className="card cf-o4" aria-labelledby="web" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <h2 id="web" className="lbl" style={lblTinta}>Web</h2>
        <span className={`est ${chip.c}`} style={{ marginLeft: 'auto' }}>{chip.t}</span>
      </div>
      {editar ? (
        <EditarWeb c={c} onCerrar={() => setEditar(false)} />
      ) : (
        <>
          {nada ? (
            <p className="tn" style={{ fontSize: 13 }}>Sin datos de la web todavía.</p>
          ) : (
            <dl className="kv" style={{ margin: 0, gridTemplateColumns: '96px minmax(0, 1fr)' }}>
              <dt>Dominio</dt>
              <dd className="mono ell">
                {c.webDominio && url ? (
                  <a href={url} className="plain" target="_blank" rel="noopener noreferrer" title={url} style={{ color: 'var(--f-tinta)' }}>{c.webDominio}</a>
                ) : (
                  c.webDominio ?? <span className="tn">—</span>
                )}
              </dd>
              {c.webUrl && c.webUrl !== `https://${c.webDominio}` && (
                <>
                  <dt>URL</dt>
                  <dd className="mono ell"><a href={c.webUrl} target="_blank" rel="noopener noreferrer" title={c.webUrl}>{c.webUrl.replace(/^https?:\/\//, '')}</a></dd>
                </>
              )}
              <dt>Repositorio</dt>
              <dd className="mono ell" title={c.webRepo ?? undefined}>{c.webRepo ?? <span className="tn">—</span>}</dd>
              <dt>Dominio pagado por el cliente</dt>
              <dd>{c.dominioDelCliente ? 'Sí · el dominio es suyo' : 'No'}</dd>
            </dl>
          )}
          {c.webEstado === 'despublicar' && (
            <button
              type="button"
              className="btn p"
              disabled={pendiente}
              aria-busy={pendiente || undefined}
              onClick={() =>
                empezar(async () => {
                  const r = await accionMarcarDespublicada(c.id)
                  if (r.ok) {
                    toast.success(`Web de ${c.nombre} marcada como despublicada`)
                    window.dispatchEvent(new Event('clientes-cambio'))
                  } else toast.error(r.error)
                })
              }
            >
              <Ic n="globeoff" t="s" />
              Marcar despublicada
            </button>
          )}
          <button type="button" className="btn g sm" style={{ alignSelf: 'flex-start', marginLeft: -8 }} onClick={() => setEditar(true)}>
            <Ic n="pencil" t="s" />
            {nada ? 'Añadir datos de la web' : 'Editar'}
          </button>
        </>
      )}
    </section>
  )
}

// ───────── Notas ─────────

function Notas({ c }: { c: ClienteDetalle }) {
  const [texto, setTexto] = useState(c.notas ?? '')
  const [estado, setEstado] = useState<'nada' | 'guardando' | 'guardado' | 'error'>('nada')
  const guardado = useRef(c.notas ?? '')

  async function guardar() {
    if (texto.trim() === guardado.current.trim()) return
    setEstado('guardando')
    const r = await accionGuardarNotas(c.id, texto)
    if (r.ok) {
      guardado.current = texto
      setEstado('guardado')
    } else {
      setEstado('error')
      toast.error(r.error)
    }
  }

  return (
    <section className="card cf-o6" aria-labelledby="not" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'baseline' }}>
        <h2 id="not" className="lbl" style={lblTinta}>Notas</h2>
        <span className={`mono ${estado === 'error' ? 'cn' : estado === 'guardado' ? 'cs' : 'tn'}`} style={{ fontSize: 11, marginLeft: 'auto' }} role="status" aria-live="polite">
          {estado === 'guardando' ? 'Guardando…' : estado === 'guardado' ? 'Guardado' : estado === 'error' ? 'Sin guardar' : ''}
        </span>
      </div>
      <textarea
        className="inp"
        rows={3}
        aria-label="Notas"
        placeholder="Se guardan solas al salir del campo"
        style={{ fontSize: 13 }}
        value={texto}
        maxLength={10_000}
        onChange={(e) => {
          setTexto(e.target.value)
          if (estado !== 'guardando') setEstado('nada')
        }}
        onBlur={() => void guardar()}
      />
    </section>
  )
}

/** Cliente sin lead → «Sin asignar», donde se elige el lead. */
function useVincular() {
  const router = useRouter()
  return (clienteId: number) => {
    void accionPasarASinAsignar(clienteId).then((r) => {
      if (r.ok) router.push('/clientes/sin-asignar')
      else toast.error(r.error)
    })
  }
}

function BotonVincular({ clienteId }: { clienteId: number }) {
  const router = useRouter()
  const [pendiente, empezar] = useTransition()
  return (
    <button
      type="button"
      className="btn sm plain"
      style={{ marginLeft: 'auto' }}
      disabled={pendiente}
      onClick={() =>
        empezar(async () => {
          const r = await accionPasarASinAsignar(clienteId)
          if (r.ok) router.push('/clientes/sin-asignar')
          else toast.error(r.error)
        })
      }
    >
      <Ic n="link" t="s" />
      Vincular
    </button>
  )
}
