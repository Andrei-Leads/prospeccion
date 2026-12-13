'use client'

/**
 * Barra lateral de la app «Clientes» (lienzo «Sidebar», rama Clientes, y
 * «SidebarClientes», 13/12/2026). Misma forma que la del CRM: 232 px abierta,
 * 56 px contraída (la preferencia es la misma para las dos apps). En el móvil,
 * barra inferior Resumen · Clientes · Cobros · Facturas · Más (lienzo Movil).
 *
 * Contadores: grises (`.n`) = cuántos hay; rojos (`.bd`) = piden acción. Se
 * piden a `/api/clientes/menu` al cambiar de pantalla. El punto rojo del
 * selector es lo vencido de «Hoy» en el CRM (`/api/menu`).
 */

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useTheme } from 'next-themes'
import { Ic, type NombreIcono } from '@/components/v2/ic'
import { FilasApps, SelectorApps, useApp } from '@/components/apps/selector'
import { HojaMas } from '@/components/apps/hoja-mas'

type Cuentas = { impagos: number; sinAsignar: number; webs: number; facturas: number; alerta: number; activos: number }

type Clave = 'res' | 'cli' | 'cob' | 'sin' | 'imp' | 'fpen' | 'femi' | 'webs' | 'aj'

function activa(ruta: string): Clave | null {
  if (ruta === '/clientes') return 'res'
  if (ruta.startsWith('/clientes/cobros')) return 'cob'
  if (ruta.startsWith('/clientes/sin-asignar')) return 'sin'
  if (ruta.startsWith('/clientes/impagos')) return 'imp'
  if (ruta.startsWith('/clientes/facturas/emitidas')) return 'femi'
  if (ruta.startsWith('/clientes/facturas')) return 'fpen'
  if (ruta.startsWith('/clientes/webs')) return 'webs'
  if (ruta.startsWith('/clientes/ajustes')) return 'aj'
  if (ruta.startsWith('/clientes/')) return 'cli' // lista y ficha
  return null
}

const nada = () => () => {}
const CLAVE_CONTRAIDA = 'menu-contraido'
const miles = (v: number) => v.toLocaleString('es-ES')
const plural = (v: number, uno: string, varios: string) => `${v} ${v === 1 ? uno : varios}`

export function SidebarClientes({ usuario, salir }: { usuario: string; salir: () => Promise<void> }) {
  const ruta = usePathname()
  const a = activa(ruta)
  const [k, setK] = useState<Cuentas | null>(null)
  const [vencidosCrm, setVencidosCrm] = useState<number | null>(null)
  const [contraida, setContraida] = useState(false)
  const [masAbierto, setMasAbierto] = useState(false)
  const barra = useRef<HTMLElement>(null)
  useApp('clientes', barra)
  const { resolvedTheme, systemTheme, setTheme } = useTheme()
  const montado = useSyncExternalStore(nada, () => true, () => false)
  const oscuro = !montado || resolvedTheme !== 'light'
  const etiquetaTema = oscuro ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- preferencia guardada en este navegador
      setContraida(localStorage.getItem(CLAVE_CONTRAIDA) === '1')
    } catch {}
  }, [])

  // Tras una acción de la pantalla («Marcar despublicada»…), vuelve a contar.
  useEffect(() => {
    const recontar = () =>
      fetch('/api/clientes/menu', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((m: Cuentas | null) => m && setK(m))
        .catch(() => {})
    window.addEventListener('clientes-cambio', recontar)
    return () => window.removeEventListener('clientes-cambio', recontar)
  }, [])

  useEffect(() => {
    let vigente = true
    fetch('/api/clientes/menu', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((m: Cuentas | null) => vigente && m && setK(m))
      .catch(() => {})
    fetch('/api/menu', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((m: { vencidos?: number } | null) => vigente && m && setVencidosCrm(m.vencidos ?? 0))
      .catch(() => {})
    // eslint-disable-next-line react-hooks/set-state-in-effect -- cerrar «Más» al navegar
    setMasAbierto(false)
    return () => {
      vigente = false
    }
  }, [ruta])

  const alternar = useCallback(() => {
    setContraida((c) => {
      try {
        localStorage.setItem(CLAVE_CONTRAIDA, c ? '0' : '1')
      } catch {}
      return !c
    })
  }, [])
  const cerrarMas = useCallback(() => setMasAbierto(false), [])

  function cambiarTema() {
    const nuevo = oscuro ? 'light' : 'dark'
    setTheme(nuevo === systemTheme ? 'system' : nuevo)
  }
  const buscar = () => window.dispatchEvent(new Event('abrir-buscador'))
  const cls = (c: Clave) => (c === a ? 'nav on' : 'nav')
  const cur = (c: Clave) => (c === a ? ('page' as const) : undefined)

  const alerta = k?.alerta ?? 0
  const titulos = {
    res: k ? plural(alerta, 'cosa para hacer hoy', 'cosas para hacer hoy') : '',
    sin: k ? plural(k.sinAsignar, 'pago sin asignar', 'pagos sin asignar') : '',
    imp: k ? plural(k.impagos, 'impago', 'impagos') : '',
    webs: k ? plural(k.webs, 'web para despublicar', 'webs para despublicar') : '',
  }

  /** Ítem de la barra abierta. `gris`: contador normal; `rojo`: insignia de acción (solo si > 0). */
  const item = (c: Clave, href: string, icono: NombreIcono, texto: string, gris?: number, rojo?: number, tituloRojo?: string, movil = false) => (
    <Link key={c} href={href} className={cls(c)} aria-current={cur(c)} style={movil ? { height: 44, fontSize: 15 } : undefined}>
      <Ic n={icono} />
      {texto}
      {gris !== undefined && k && <span className="n">{miles(gris)}</span>}
      {rojo !== undefined && rojo > 0 && (
        <span className="bd" title={tituloRojo}>
          {miles(rojo)}
        </span>
      )}
    </Link>
  )

  /** Ítem de la barra contraída: solo el icono, con punto rojo si pide acción. */
  const icono = (c: Clave, href: string, ic: NombreIcono, titulo: string, punto?: boolean) => (
    <Link
      key={c}
      href={href}
      className={cls(c)}
      title={titulo}
      aria-label={titulo}
      aria-current={cur(c)}
      style={{ width: 40, height: 40, justifyContent: 'center', padding: 0, position: 'relative' }}
    >
      <Ic n={ic} />
      {punto && <span style={{ position: 'absolute', top: 7, right: 7, width: 7, height: 7, borderRadius: '50%', background: 'var(--f-no)' }} />}
    </Link>
  )
  const t = (base: string, v?: number, extra?: string) => (k && v !== undefined ? `${base} · ${extra ?? miles(v)}` : base)

  return (
    <>
      {/* ───────────── Ordenador ───────────── */}
      {!contraida ? (
        <nav
          ref={barra}
          aria-label="Clientes"
          className="sticky top-0 hidden h-dvh flex-none overflow-y-auto md:flex"
          style={{ width: 232, background: 'var(--f-barra)', borderRight: '1px solid var(--f-linea)', flexDirection: 'column', gap: 2, padding: '12px 10px 14px' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 10 }}>
            <SelectorApps app="clientes" aviso={vencidosCrm} />
            <button type="button" className="btn g ico sm" aria-label="Contraer menú" title="Contraer menú" style={{ width: 28 }} onClick={alternar}>
              <Ic n="panel" t="s" />
            </button>
          </div>
          {item('res', '/clientes', 'grid', 'Resumen', undefined, alerta, titulos.res)}
          {item('cli', '/clientes/lista', 'users', 'Clientes', k?.activos)}
          <div className="lbl" style={{ padding: '14px 10px 4px' }}>Cobros</div>
          {item('cob', '/clientes/cobros', 'card', 'Cobros')}
          {item('sin', '/clientes/sin-asignar', 'link', 'Sin asignar', undefined, k?.sinAsignar, titulos.sin)}
          {item('imp', '/clientes/impagos', 'alert', 'Impagos', undefined, k?.impagos, titulos.imp)}
          <div className="lbl" style={{ padding: '14px 10px 4px' }}>Facturas</div>
          {item('fpen', '/clientes/facturas', 'receipt', 'Pendientes', k?.facturas)}
          {item('femi', '/clientes/facturas/emitidas', 'file', 'Emitidas')}
          <div className="sep" style={{ margin: '10px 0' }} />
          {item('webs', '/clientes/webs', 'globe', 'Webs', undefined, k?.webs, titulos.webs)}
          {item('aj', '/clientes/ajustes', 'sliders', 'Ajustes')}
          <div style={{ flex: 1, minHeight: 24 }} />
          <button type="button" onClick={buscar} className="btn" style={{ justifyContent: 'flex-start', width: '100%', color: 'var(--f-tinta-2)', background: 'var(--f-campo)' }}>
            <Ic n="search" t="s" />
            Buscar teléfono
            <span className="kbd" style={{ marginLeft: 'auto' }}>/</span>
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 8 }}>
            <button type="button" className="btn g ico" aria-label={etiquetaTema} title={oscuro ? 'Tema claro' : 'Tema oscuro'} onClick={cambiarTema}>
              <Ic n={oscuro ? 'sun' : 'moon'} />
            </button>
            <form action={salir} style={{ flex: 1, display: 'flex' }}>
              <button type="submit" className="btn g" title={`Sesión: ${usuario}`} style={{ flex: 1, justifyContent: 'flex-start' }}>
                <Ic n="logout" t="s" />
                Salir
              </button>
            </form>
          </div>
        </nav>
      ) : (
        <nav
          ref={barra}
          aria-label="Clientes"
          className="sticky top-0 hidden h-dvh flex-none overflow-y-auto md:flex"
          style={{ width: 56, background: 'var(--f-barra)', borderRight: '1px solid var(--f-linea)', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '12px 8px 14px' }}
        >
          <SelectorApps app="clientes" contraida aviso={vencidosCrm} />
          <button type="button" className="btn g ico" aria-label="Expandir menú" title="Expandir menú" style={{ marginBottom: 6 }} onClick={alternar}>
            <Ic n="panel" />
          </button>
          {icono('res', '/clientes', 'grid', t('Resumen', alerta, `${miles(alerta)} para hacer`), alerta > 0)}
          {icono('cli', '/clientes/lista', 'users', t('Clientes', k?.activos))}
          <div className="sep" style={{ width: 24, margin: '6px 0' }} />
          {icono('cob', '/clientes/cobros', 'card', 'Cobros')}
          {icono('sin', '/clientes/sin-asignar', 'link', t('Sin asignar', k?.sinAsignar), (k?.sinAsignar ?? 0) > 0)}
          {icono('imp', '/clientes/impagos', 'alert', t('Impagos', k?.impagos), (k?.impagos ?? 0) > 0)}
          <div className="sep" style={{ width: 24, margin: '6px 0' }} />
          {icono('fpen', '/clientes/facturas', 'receipt', t('Facturas pendientes', k?.facturas))}
          {icono('femi', '/clientes/facturas/emitidas', 'file', 'Facturas emitidas')}
          <div className="sep" style={{ width: 24, margin: '6px 0' }} />
          {icono('webs', '/clientes/webs', 'globe', t('Webs', k?.webs, `${miles(k?.webs ?? 0)} para despublicar`), (k?.webs ?? 0) > 0)}
          {icono('aj', '/clientes/ajustes', 'sliders', 'Ajustes')}
          <div style={{ flex: 1, minHeight: 24 }} />
          <button type="button" onClick={buscar} className="btn ico" title="Buscar teléfono  /" aria-label="Buscar teléfono" style={{ width: 40, height: 40 }}>
            <Ic n="search" />
          </button>
          <button type="button" className="btn g ico" aria-label={etiquetaTema} title={oscuro ? 'Tema claro' : 'Tema oscuro'} style={{ width: 40, height: 40 }} onClick={cambiarTema}>
            <Ic n={oscuro ? 'sun' : 'moon'} />
          </button>
          <form action={salir}>
            <button type="submit" className="btn g ico" aria-label="Salir" title={`Sesión: ${usuario} · Salir`} style={{ width: 40, height: 40 }}>
              <Ic n="logout" />
            </button>
          </form>
        </nav>
      )}

      {/* ───────────── Móvil: barra inferior ───────────── */}
      <nav
        aria-label="Clientes"
        className="fixed inset-x-0 bottom-0 z-50 flex md:hidden"
        style={{ background: 'var(--f-barra)', borderTop: '1px solid var(--f-linea)', paddingBottom: 'max(8px, env(safe-area-inset-bottom))' }}
      >
        <Tab href="/clientes" on={a === 'res'} icono="grid" texto="Resumen" punto={alerta > 0} />
        <Tab href="/clientes/lista" on={a === 'cli'} icono="users" texto="Clientes" />
        <Tab href="/clientes/cobros" on={a === 'cob' || a === 'sin' || a === 'imp'} icono="card" texto="Cobros" punto={(k?.impagos ?? 0) + (k?.sinAsignar ?? 0) > 0} />
        <Tab href="/clientes/facturas" on={a === 'fpen' || a === 'femi'} icono="receipt" texto="Facturas" />
        <button
          type="button"
          className={masAbierto || a === 'webs' || a === 'aj' ? 'tab on' : 'tab'}
          onClick={() => setMasAbierto((v) => !v)}
          aria-expanded={masAbierto}
          aria-haspopup="dialog"
          aria-label={(vencidosCrm ?? 0) > 0 ? 'Más. El CRM tiene avisos' : 'Más'}
        >
          <Ic n="menu" t="l" />
          Más
          {(vencidosCrm ?? 0) > 0 && <span className="td" />}
        </button>
      </nav>
      <HojaMas abierta={masAbierto} cerrar={cerrarMas}>
        <FilasApps app="clientes" aviso={vencidosCrm} />
        {item('sin', '/clientes/sin-asignar', 'link', 'Sin asignar', undefined, k?.sinAsignar, titulos.sin, true)}
        {item('imp', '/clientes/impagos', 'alert', 'Impagos', undefined, k?.impagos, titulos.imp, true)}
        {item('webs', '/clientes/webs', 'globe', 'Webs', undefined, k?.webs, titulos.webs, true)}
        {item('aj', '/clientes/ajustes', 'sliders', 'Ajustes', undefined, undefined, undefined, true)}
        <button
          type="button"
          className="nav"
          onClick={() => {
            setMasAbierto(false)
            buscar()
          }}
          style={{ height: 44, fontSize: 15, background: 'none', border: 0, font: 'inherit', cursor: 'pointer' }}
        >
          <Ic n="search" />
          Buscar teléfono
        </button>
        <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
          <button type="button" className="btn" onClick={cambiarTema} style={{ height: 44, flex: 1 }}>
            <Ic n={oscuro ? 'sun' : 'moon'} t="s" />
            {oscuro ? 'Tema claro' : 'Tema oscuro'}
          </button>
          <form action={salir} style={{ flex: 1, display: 'flex' }}>
            <button type="submit" className="btn g" title={`Sesión: ${usuario}`} style={{ height: 44, flex: 1 }}>
              <Ic n="logout" t="s" />
              Salir
            </button>
          </form>
        </div>
      </HojaMas>
    </>
  )
}

function Tab({ href, on, icono, texto, punto }: { href: string; on: boolean; icono: NombreIcono; texto: string; punto?: boolean }) {
  return (
    <Link href={href} className={on ? 'tab on' : 'tab'} aria-current={on ? 'page' : undefined}>
      <Ic n={icono} t="l" />
      {texto}
      {punto && <span className="td" />}
    </Link>
  )
}
