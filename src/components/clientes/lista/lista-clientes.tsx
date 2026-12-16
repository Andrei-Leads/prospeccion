'use client'

/**
 * Clientes · lista (lienzos «ClientesLista» y «Movil · lista»). Filtro por
 * estado con cuentas, búsqueda por nombre o teléfono, cabeceras que ordenan
 * (por defecto, primero lo que necesita atención), menú «⋯» por fila, fila
 * que abre la ficha (clic, Enter; ↑ ↓ para moverse) y «Copiar teléfonos» del
 * filtro actual. En el móvil, tarjetas.
 */

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Ic } from '@/components/v2/ic'
import { euros, fechaCorta } from '@/lib/clientes/dinero'
import type { FilaLista } from '@/lib/clientes/ficha'
import {
  coincide,
  conCuota,
  enlaceCrm,
  enlaceStripe,
  enlaceWhatsApp,
  estadoChip,
  FILTROS,
  lineaMovil,
  ordenar,
  proximoTexto,
  telefonoParaCopiar,
  type Filtro,
  type Orden,
  type Sentido,
} from './formato'
import { copiar, EnlaceMenu, ItemMenu, MenuMas, NombreCortado, SepMenu } from './piezas'
import { AnadirCliente } from './anadir-cliente'

const COLUMNAS: { k: Orden | null; t: string; num?: boolean; w: string }[] = [
  { k: null, t: 'Estado', w: '13%' },
  { k: 'nombre', t: 'Negocio', w: '26%' },
  { k: null, t: 'Plan', w: '12%' },
  { k: 'cuota', t: 'Cuota', num: true, w: '8%' },
  { k: 'alta', t: 'Alta', num: true, w: '9%' },
  { k: 'proximo', t: 'Próximo cobro', num: true, w: '15%' },
  { k: 'total', t: 'Total cobrado', num: true, w: '10%' },
]

const TEXTO_ORDEN: Record<Orden, string> = {
  atencion: 'primero los que necesitan atención, luego por fecha de alta',
  nombre: 'por nombre',
  cuota: 'por cuota',
  alta: 'por fecha de alta',
  proximo: 'por próximo cobro',
  total: 'por total cobrado',
}

export function ListaClientes({
  filas,
  livemode,
  filtroInicial,
  anadirInicial,
}: {
  filas: FilaLista[]
  livemode: boolean
  filtroInicial: Filtro
  anadirInicial: boolean
}) {
  const router = useRouter()
  const [filtro, setFiltro] = useState<Filtro>(filtroInicial)
  const [buscar, setBuscar] = useState('')
  const [orden, setOrden] = useState<Orden>('atencion')
  const [sentido, setSentido] = useState<Sentido>('desc')
  const [anadir, setAnadir] = useState(anadirInicial)
  const [menuDe, setMenuDe] = useState<number | null>(null)
  const filasRef = useRef<(HTMLTableRowElement | null)[]>([])

  const vigentes = filas.filter((f) => f.estado === 'activo' || f.estado === 'cancela' || f.estado === 'impago')
  const mrr = vigentes.reduce((s, f) => s + (f.cuota ?? 0) * 100, 0) / 100

  const buscadas = useMemo(() => filas.filter((f) => coincide(f, buscar)), [filas, buscar])
  const cuentas = useMemo(() => {
    const c = {} as Record<Filtro, number>
    for (const f of FILTROS) c[f.k] = f.estado ? buscadas.filter((x) => x.estado === f.estado).length : buscadas.length
    return c
  }, [buscadas])
  const estadoFiltro = FILTROS.find((f) => f.k === filtro)!.estado
  const visibles = useMemo(
    () => ordenar(estadoFiltro ? buscadas.filter((f) => f.estado === estadoFiltro) : buscadas, orden, sentido),
    [buscadas, estadoFiltro, orden, sentido],
  )

  function cambiarFiltro(f: Filtro) {
    setFiltro(f)
    const url = new URL(window.location.href)
    if (f === 'todos') url.searchParams.delete('filtro')
    else url.searchParams.set('filtro', f)
    url.searchParams.delete('anadir')
    window.history.replaceState(window.history.state, '', url)
  }

  function pulsarCabecera(k: Orden) {
    if (k === 'alta' && orden === 'atencion') {
      setOrden('alta')
      setSentido('asc')
    } else if (k === orden) {
      if (sentido === 'desc') setSentido('asc')
      else if (k === 'alta' || k === 'nombre' || k === 'cuota' || k === 'proximo' || k === 'total') {
        // Tercer clic: vuelve al orden por defecto.
        setOrden('atencion')
        setSentido('desc')
      }
    } else {
      setOrden(k)
      setSentido(k === 'nombre' || k === 'proximo' ? 'asc' : 'desc')
    }
  }

  function cerrarAnadir() {
    setAnadir(false)
    const url = new URL(window.location.href)
    if (url.searchParams.has('anadir')) {
      url.searchParams.delete('anadir')
      window.history.replaceState(window.history.state, '', url)
    }
  }

  const telefonos = [...new Set(visibles.map((f) => f.telefono).filter((t): t is string => Boolean(t)).map(telefonoParaCopiar))]
  function copiarTelefonos() {
    if (!telefonos.length) {
      toast.error('Ningún cliente de este filtro tiene teléfono')
      return
    }
    void copiar(telefonos.join('\n'), telefonos.length === 1 ? '1 teléfono copiado' : `${telefonos.length} teléfonos copiados`)
  }

  function abrir(f: FilaLista, e?: React.MouseEvent) {
    const href = `/clientes/${f.id}`
    if (e && (e.metaKey || e.ctrlKey || e.button === 1)) window.open(href, '_blank', 'noopener')
    else router.push(href)
  }

  function teclaFila(e: React.KeyboardEvent<HTMLTableRowElement>, i: number, f: FilaLista) {
    if (e.target !== e.currentTarget) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const j = Math.min(visibles.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))
      filasRef.current[j]?.focus()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      abrir(f)
    }
  }

  const total = filas.length
  const nombreFiltro = FILTROS.find((f) => f.k === filtro)!.t
  const pie =
    filtro === 'todos' && !buscar.trim()
      ? `${total} ${total === 1 ? 'cliente' : 'clientes'} · ${TEXTO_ORDEN[orden]}`
      : `${visibles.length} de ${total} ${total === 1 ? 'cliente' : 'clientes'}${filtro !== 'todos' ? ` · filtro «${nombreFiltro}»` : ''}${buscar.trim() ? ` · «${buscar.trim()}»` : ''}`

  const vacio = total === 0
  const sinCoincidencias = !vacio && visibles.length === 0

  return (
    <main className="px-4 pt-1.5 pb-[18px] md:px-7 md:pt-[22px] md:pb-12">
      <div style={{ maxWidth: 1160, margin: '0 auto', display: 'flex', flexDirection: 'column' }} className="gap-3.5 md:gap-[18px]">
        {/* Cabecera */}
        <div className="flex items-baseline justify-between md:flex-wrap md:items-center md:justify-start" style={{ gap: '10px 14px' }}>
          <h1 className="text-[24px] md:text-[22px]" style={{ fontWeight: 600 }}>Clientes</h1>
          <span className="mono tn text-[12px] md:text-[13px]">
            {euros(mrr)}/mes<span className="max-md:hidden"> · {vigentes.length} {vigentes.length === 1 ? 'paga' : 'pagan'}</span>
          </span>
          <div className="max-md:hidden!" style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
            {!vacio && (
              <button type="button" className="btn" onClick={copiarTelefonos} disabled={!telefonos.length} title={telefonos.length ? `Copia ${telefonos.length} ${telefonos.length === 1 ? 'teléfono' : 'teléfonos'} de la lista` : undefined}>
                <Ic n="copy" t="s" />
                Copiar teléfonos
              </button>
            )}
            <button type="button" className="btn" onClick={() => setAnadir(true)}>
              <Ic n="plus" t="s" />
              Añadir cliente
            </button>
          </div>
        </div>

        {/* Filtro y búsqueda (en el móvil, la búsqueda arriba) */}
        {!vacio && (
          <div className="flex flex-col-reverse gap-3.5 md:flex-row md:flex-wrap md:items-center md:gap-2.5">
            <div className="seg cl-seg" role="tablist" aria-label="Filtrar por estado" style={{ alignSelf: 'flex-start' }}>
              {FILTROS.map((f) => (
                <button
                  key={f.k}
                  type="button"
                  role="tab"
                  aria-selected={filtro === f.k}
                  className={filtro === f.k ? 'on' : ''}
                  onClick={() => cambiarFiltro(f.k)}
                >
                  {f.t}
                  <span className="mono" style={{ color: 'var(--f-tenue)', marginLeft: 3 }}>{cuentas[f.k]}</span>
                </button>
              ))}
            </div>
            <div className="cl-buscar md:ml-auto md:flex-[0_1_300px]" style={{ position: 'relative' }}>
              <Ic n="search" t="s" className="tn" style={{ position: 'absolute', left: 10, top: 10, pointerEvents: 'none' }} />
              <input
                className="inp"
                type="search"
                aria-label="Buscar por nombre o teléfono"
                placeholder="Buscar por nombre o teléfono"
                value={buscar}
                onChange={(e) => setBuscar(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && buscar) {
                    e.preventDefault()
                    setBuscar('')
                  } else if (e.key === 'ArrowDown' && visibles.length) {
                    e.preventDefault()
                    filasRef.current[0]?.focus()
                  }
                }}
                style={{ paddingLeft: 32 }}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          </div>
        )}

        {/* Tabla (ordenador) */}
        <section className="card max-md:hidden!" style={{ overflow: 'visible' }}>
          <table className="tb cl-tb" style={{ tableLayout: 'fixed' }}>
            {!vacio && (
              <caption className="tn" style={{ captionSide: 'bottom', textAlign: 'left', fontSize: 12, padding: '10px 12px' }}>
                {pie}
              </caption>
            )}
            <thead>
              <tr>
                {COLUMNAS.map((c) => {
                  const activa = c.k != null && (orden === c.k || (orden === 'atencion' && c.k === 'alta'))
                  const flecha = activa ? (orden === 'atencion' || sentido === 'desc' ? '↓' : '↑') : ''
                  return (
                    <th
                      key={c.t}
                      scope="col"
                      className={c.num ? 'num' : undefined}
                      style={{ width: c.w }}
                      aria-sort={activa && orden !== 'atencion' ? (sentido === 'asc' ? 'ascending' : 'descending') : undefined}
                    >
                      {c.k ? (
                        <button type="button" className="cl-th" aria-pressed={activa} onClick={() => pulsarCabecera(c.k!)} disabled={vacio}>
                          {c.t}
                          {flecha && <span className="fl" aria-hidden>{flecha}</span>}
                        </button>
                      ) : (
                        c.t
                      )}
                    </th>
                  )
                })}
                <th scope="col" style={{ width: '5%' }}>
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {vacio && (
                <tr className="vacia">
                  <td colSpan={8} style={{ padding: '36px 16px', textAlign: 'center' }}>
                    <p style={{ fontSize: 14, fontWeight: 600 }}>Todavía no hay clientes</p>
                    <p className="tn" style={{ fontSize: 13, marginTop: 4 }}>Los de Stripe aparecen solos al pagar. Los que pagan fuera de Stripe, añádelos a mano.</p>
                    <button type="button" className="btn" style={{ marginTop: 14 }} onClick={() => setAnadir(true)}>
                      <Ic n="plus" t="s" />
                      Añadir cliente
                    </button>
                  </td>
                </tr>
              )}
              {sinCoincidencias && (
                <tr className="vacia">
                  <td colSpan={8} style={{ padding: '28px 16px', textAlign: 'center' }}>
                    <span className="tn" style={{ fontSize: 13 }}>
                      {buscar.trim() ? `Ningún cliente coincide con «${buscar.trim()}»` : `No hay clientes en «${nombreFiltro}»`}
                    </span>{' '}
                    <button type="button" className="btn sm" style={{ marginLeft: 8 }} onClick={() => { setBuscar(''); cambiarFiltro('todos') }}>
                      Ver todos
                    </button>
                  </td>
                </tr>
              )}
              {visibles.map((f, i) => {
                const est = estadoChip(f)
                const prox = proximoTexto(f)
                const sub = [f.leadCiudad, f.leadNicho].filter(Boolean).join(' · ') || f.email || (f.leadKey ? '' : 'Sin lead')
                return (
                  <tr
                    key={f.id}
                    ref={(el) => {
                      filasRef.current[i] = el
                    }}
                    tabIndex={0}
                    className={menuDe === f.id ? 'sel' : undefined}
                    aria-label={`${f.nombre}, ${est.t}`}
                    onClick={(e) => abrir(f, e)}
                    onAuxClick={(e) => e.button === 1 && abrir(f, e)}
                    onKeyDown={(e) => teclaFila(e, i, f)}
                  >
                    <td>
                      <span className={`est ${est.c}`}>{est.t}</span>
                    </td>
                    <td>
                      <NombreCortado texto={f.nombre} href={`/clientes/${f.id}`} />
                      <div className="mono tn ell" style={{ fontSize: 11, marginTop: 2 }}>
                        {sub}
                        {f.origen === 'manual' && <span className="src" style={{ marginLeft: sub ? 4 : 0 }}>Sin Stripe</span>}
                      </div>
                    </td>
                    <td className="ell t2" title={f.planNombre ?? undefined}>{f.planNombre ?? '—'}</td>
                    <td className="num" style={conCuota(f) ? undefined : { color: 'var(--f-tenue)' }}>{conCuota(f) ? euros(f.cuota!) : '—'}</td>
                    <td className="num t2">{fechaCorta(f.altaAt)}</td>
                    <td className="num ell" style={{ color: prox.color }}>{prox.t}</td>
                    <td className="num">{euros(f.totalCobrado)}</td>
                    <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                      <MenuFila f={f} livemode={livemode} onOpenChange={(a) => setMenuDe(a ? f.id : null)} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>
        {!vacio && visibles.length > 1 && (
          <p className="mono tn max-md:hidden" style={{ fontSize: 11 }}>
            <span className="kbd">↑</span> <span className="kbd">↓</span> para moverte · <span className="kbd">Enter</span> abre la ficha
          </p>
        )}

        {/* Tarjetas (móvil) */}
        <div className="md:hidden!">
          {vacio ? (
            <div className="card" style={{ padding: '24px 16px', textAlign: 'center' }}>
              <p style={{ fontSize: 15, fontWeight: 600 }}>Todavía no hay clientes</p>
              <p className="tn" style={{ fontSize: 13, marginTop: 4 }}>Los de Stripe aparecen solos al pagar.</p>
              <button type="button" className="btn" style={{ marginTop: 14, height: 44, width: '100%' }} onClick={() => setAnadir(true)}>
                <Ic n="plus" t="s" />
                Añadir cliente
              </button>
            </div>
          ) : sinCoincidencias ? (
            <div className="card" style={{ padding: '20px 16px', display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
              <span className="tn" style={{ fontSize: 14, textAlign: 'center' }}>
                {buscar.trim() ? `Ningún cliente coincide con «${buscar.trim()}»` : `No hay clientes en «${nombreFiltro}»`}
              </span>
              <button type="button" className="btn" style={{ height: 40 }} onClick={() => { setBuscar(''); cambiarFiltro('todos') }}>Ver todos</button>
            </div>
          ) : (
            <ul className="cl-cards">
              {visibles.map((f) => {
                const est = estadoChip(f)
                return (
                  <li key={f.id}>
                    <Link href={`/clientes/${f.id}`} className="card cl-card plain">
                      <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <b className="ell" style={{ fontWeight: 600, flex: 1, minWidth: 0 }}>{f.nombre}</b>
                        <span className={`est ${est.c}`}>{est.t}</span>
                      </span>
                      <span className="mono tn ell" style={{ fontSize: 12 }}>{lineaMovil(f)}</span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>

      <AnadirCliente abierto={anadir} onCerrar={cerrarAnadir} />
    </main>
  )
}

function MenuFila({ f, livemode, onOpenChange }: { f: FilaLista; livemode: boolean; onOpenChange: (a: boolean) => void }) {
  const stripe = enlaceStripe(f.stripeCustomerId, livemode)
  const crm = enlaceCrm(f.leadKey)
  const wa = enlaceWhatsApp(f.telefono)
  return (
    <MenuMas etiqueta={`Acciones de ${f.nombre}`} style={{ width: 28 }} onOpenChange={onOpenChange}>
      <EnlaceMenu icono="right" href={`/clientes/${f.id}`}>Abrir</EnlaceMenu>
      {stripe && <EnlaceMenu icono="ext" href={stripe}>Ver en Stripe ↗</EnlaceMenu>}
      {crm && <EnlaceMenu icono="user" href={crm}>Ver en el CRM</EnlaceMenu>}
      {(f.telefono || wa) && <SepMenu />}
      {f.telefono && (
        <ItemMenu icono="copy" onClick={() => void copiar(telefonoParaCopiar(f.telefono!), 'Teléfono copiado')}>
          Copiar teléfono
        </ItemMenu>
      )}
      {wa && <EnlaceMenu icono="wa" href={wa}>WhatsApp</EnlaceMenu>}
    </MenuMas>
  )
}
