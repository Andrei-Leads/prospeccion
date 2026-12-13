'use client'

/**
 * Barra lateral (rediseño v2, lienzo «Sidebar»): 232 px abierta, 56 px
 * contraída (se recuerda en este navegador). En el móvil, barra inferior
 * (lienzo «Hoy móvil»): Hoy · Llamar · Tickets · Números · Más.
 *
 * Los números se piden a `/api/menu` al cambiar de pantalla: el layout no se
 * vuelve a pintar al navegar.
 *
 * Desde el 13/12/2026 arriba va el selector de apps (CRM / Clientes) en lugar
 * de «Prospección», con el punto rojo de lo urgente de Clientes
 * (`/api/clientes/menu`), y la hoja «Más» del móvil empieza por las apps.
 */

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useTheme } from 'next-themes'
import { Ic, type NombreIcono } from './ic'
import { FilasApps, SelectorApps, useApp } from '@/components/apps/selector'
import { HojaMas } from '@/components/apps/hoja-mas'

type Menu = {
  hoy: number
  llamarSinWeb: number
  llamarConWeb: number
  ticketsSinWeb: number
  ticketsConWeb: number
  avisos: number
  websMejorar: number
}

type Clave = 'hoy' | 'lsin' | 'lcon' | 'tsin' | 'tcon' | 'cer' | 'num' | 'web'

function activa(ruta: string): Clave | null {
  if (ruta === '/') return 'hoy'
  if (ruta.startsWith('/llamar')) return 'lsin'
  if (ruta.startsWith('/con-web')) return 'lcon'
  if (ruta.startsWith('/tickets/sin-web')) return 'tsin'
  if (ruta.startsWith('/tickets/cerrados')) return 'cer'
  if (ruta === '/tickets') return 'tcon'
  if (ruta.startsWith('/numeros')) return 'num'
  if (ruta.startsWith('/webs-mejorables')) return 'web'
  return null
}

const miles = (n: number) => n.toLocaleString('es-ES')
const nada = () => () => {}
const CLAVE_CONTRAIDA = 'menu-contraido'

function leerContraida() {
  try {
    return localStorage.getItem(CLAVE_CONTRAIDA) === '1'
  } catch {
    return false
  }
}

export function Sidebar({ usuario, salir }: { usuario: string; salir: () => Promise<void> }) {
  const ruta = usePathname()
  const a = activa(ruta)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [contraida, setContraida] = useState(false)
  const [masAbierto, setMasAbierto] = useState(false)
  const [avisoClientes, setAvisoClientes] = useState<number | null>(null)
  const barra = useRef<HTMLElement>(null)
  useApp('crm', barra)
  const { resolvedTheme, systemTheme, setTheme } = useTheme()
  const montado = useSyncExternalStore(nada, () => true, () => false)
  const oscuro = !montado || resolvedTheme !== 'light'
  const etiquetaTema = oscuro ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- preferencia guardada en este navegador
    setContraida(leerContraida())
  }, [])

  useEffect(() => {
    let vigente = true
    fetch('/api/menu', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((m: Menu | null) => vigente && m && setMenu(m))
      .catch(() => {})
    fetch('/api/clientes/menu', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((m: { alerta: number } | null) => vigente && m && setAvisoClientes(m.alerta))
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

  function cambiarTema() {
    const nuevo = oscuro ? 'light' : 'dark'
    setTheme(nuevo === systemTheme ? 'system' : nuevo)
  }
  const buscar = () => window.dispatchEvent(new Event('abrir-buscador'))
  const cls = (k: Clave) => (k === a ? 'nav on' : 'nav')
  const n = (v: number | undefined) => (menu ? miles(v ?? 0) : '')

  const enlace = (k: Clave, href: string, icono: NombreIcono, texto: string, cuenta?: number, extra?: React.ReactNode) => (
    <Link href={href} className={cls(k)} aria-current={k === a ? 'page' : undefined}>
      <Ic n={icono} />
      {texto}
      {cuenta !== undefined && <span className="n">{n(cuenta)}</span>}
      {extra}
    </Link>
  )

  const icono = (k: Clave, href: string, icono: NombreIcono, titulo: string, etiqueta: string, letra?: string, punto?: string) => (
    <Link
      href={href}
      className={cls(k)}
      title={titulo}
      aria-label={etiqueta}
      aria-current={k === a ? 'page' : undefined}
      style={{ width: 40, height: 40, justifyContent: 'center', padding: 0, gap: 1, position: 'relative' }}
    >
      <Ic n={icono} />
      {letra && <span className="mono" style={{ fontSize: 9 }}>{letra}</span>}
      {punto && <span style={{ position: 'absolute', top: 7, right: 7, width: 6, height: 6, borderRadius: '50%', background: punto }} />}
    </Link>
  )

  const avisos = menu?.avisos ?? 0
  const cerrarMas = useCallback(() => setMasAbierto(false), [])
  const masEnlace = (k: Clave, href: string, icono: NombreIcono, texto: string, cuenta?: number) => (
    <Link href={href} className={cls(k)} aria-current={k === a ? 'page' : undefined} style={{ height: 44, fontSize: 15 }}>
      <Ic n={icono} />
      {texto}
      {cuenta !== undefined && <span className="n">{n(cuenta)}</span>}
    </Link>
  )

  return (
    <>
      {/* ───────────── Ordenador ───────────── */}
      {!contraida ? (
        <nav
          ref={barra}
          aria-label="CRM"
          className="sticky top-0 hidden h-dvh flex-none overflow-y-auto md:flex"
          style={{ width: 232, background: 'var(--f-barra)', borderRight: '1px solid var(--f-linea)', flexDirection: 'column', gap: 2, padding: '12px 10px 14px' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 10 }}>
            <SelectorApps app="crm" aviso={avisoClientes} />
            <button type="button" className="btn g ico sm" aria-label="Contraer menú" title="Contraer menú" style={{ width: 28 }} onClick={alternar}>
              <Ic n="panel" t="s" />
            </button>
          </div>
          <Link href="/" className={cls('hoy')} aria-current={a === 'hoy' ? 'page' : undefined}>
            <Ic n="hoy" />
            Hoy
            <span className="n" style={{ color: menu && menu.hoy > 0 ? 'var(--f-no)' : undefined }}>{n(menu?.hoy)}</span>
          </Link>
          <div className="lbl" style={{ padding: '14px 10px 4px' }}>Llamar</div>
          {enlace('lsin', '/llamar', 'phone', 'Sin web', menu?.llamarSinWeb)}
          {enlace('lcon', '/con-web', 'globe', 'Con web', menu?.llamarConWeb)}
          <div className="lbl" style={{ padding: '14px 10px 4px' }}>Tickets</div>
          {enlace('tsin', '/tickets/sin-web', 'kanban', 'Sin web', menu?.ticketsSinWeb)}
          {enlace(
            'tcon',
            '/tickets',
            'kanban',
            'Con web',
            menu?.ticketsConWeb,
            avisos > 0 ? (
              <span
                className="mono"
                title={`${avisos} ${avisos === 1 ? 'aviso nuevo' : 'avisos nuevos'} en «Llamar»`}
                style={{ fontSize: 10, fontWeight: 600, color: 'var(--f-lienzo)', background: 'var(--naranja)', borderRadius: 9, padding: '1px 6px' }}
              >
                ●{avisos}
              </span>
            ) : null,
          )}
          {enlace('cer', '/tickets/cerrados', 'archive', 'Cerrados')}
          <div className="sep" style={{ margin: '10px 0' }} />
          {enlace('num', '/numeros', 'chart', 'Números')}
          {enlace('web', '/webs-mejorables', 'wrench', 'Webs a mejorar', menu?.websMejorar)}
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
          aria-label="CRM"
          className="sticky top-0 hidden h-dvh flex-none overflow-y-auto md:flex"
          style={{ width: 56, background: 'var(--f-barra)', borderRight: '1px solid var(--f-linea)', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '12px 8px 14px' }}
        >
          <SelectorApps app="crm" contraida aviso={avisoClientes} />
          <button type="button" className="btn g ico" aria-label="Expandir menú" title="Expandir menú" style={{ marginBottom: 6 }} onClick={alternar}>
            <Ic n="panel" />
          </button>
          {icono('hoy', '/', 'hoy', `Hoy · ${n(menu?.hoy)}`, `Hoy, ${n(menu?.hoy)} pendientes`, undefined, menu && menu.hoy > 0 ? 'var(--f-no)' : undefined)}
          <div className="sep" style={{ width: 24, margin: '6px 0' }} />
          {icono('lsin', '/llamar', 'phone', `Llamar · Sin web · ${n(menu?.llamarSinWeb)}`, 'Llamar sin web', 'S')}
          {icono('lcon', '/con-web', 'phone', `Llamar · Con web · ${n(menu?.llamarConWeb)}`, 'Llamar con web', 'C')}
          <div className="sep" style={{ width: 24, margin: '6px 0' }} />
          {icono('tsin', '/tickets/sin-web', 'kanban', `Tickets · Sin web · ${n(menu?.ticketsSinWeb)}`, 'Tickets sin web', 'S')}
          {icono(
            'tcon',
            '/tickets',
            'kanban',
            `Tickets · Con web · ${n(menu?.ticketsConWeb)}${avisos ? ` · ${avisos} avisos` : ''}`,
            avisos ? `Tickets con web, ${avisos} avisos` : 'Tickets con web',
            'C',
            avisos ? 'var(--naranja)' : undefined,
          )}
          {icono('cer', '/tickets/cerrados', 'archive', 'Cerrados', 'Cerrados')}
          <div className="sep" style={{ width: 24, margin: '6px 0' }} />
          {icono('num', '/numeros', 'chart', 'Números', 'Números')}
          {icono('web', '/webs-mejorables', 'wrench', `Webs a mejorar · ${n(menu?.websMejorar)}`, 'Webs a mejorar')}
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
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 z-50 flex md:hidden"
        style={{ background: 'var(--f-barra)', borderTop: '1px solid var(--f-linea)', paddingBottom: 'max(8px, env(safe-area-inset-bottom))' }}
      >
        <TabMovil href="/" on={a === 'hoy'} icono="hoy" texto="Hoy" punto={menu && menu.hoy > 0 ? 'var(--f-no)' : undefined} />
        <TabMovil href="/llamar" on={a === 'lsin' || a === 'lcon'} icono="phone" texto="Llamar" />
        <TabMovil href="/tickets/sin-web" on={a === 'tsin' || a === 'tcon' || a === 'cer'} icono="kanban" texto="Tickets" punto={avisos ? 'var(--naranja)' : undefined} />
        <TabMovil href="/numeros" on={a === 'num'} icono="chart" texto="Números" />
        <button type="button" className="tab" onClick={() => setMasAbierto((v) => !v)} aria-expanded={masAbierto} style={{ background: 'none', border: 0, font: 'inherit', fontSize: 11, cursor: 'pointer' }}>
          <Ic n="menu" t="l" />
          Más
        </button>
      </nav>
      <HojaMas abierta={masAbierto} cerrar={cerrarMas}>
        <FilasApps app="crm" aviso={avisoClientes} />
        {masEnlace('lcon', '/con-web', 'globe', 'Llamar · Con web', menu?.llamarConWeb)}
        {masEnlace('tcon', '/tickets', 'kanban', 'Tickets · Con web', menu?.ticketsConWeb)}
        {masEnlace('cer', '/tickets/cerrados', 'archive', 'Cerrados')}
        {masEnlace('web', '/webs-mejorables', 'wrench', 'Webs a mejorar', menu?.websMejorar)}
        <button type="button" className="nav" onClick={() => { setMasAbierto(false); buscar() }} style={{ height: 44, fontSize: 15, background: 'none', border: 0, font: 'inherit', cursor: 'pointer' }}>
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

function TabMovil({ href, on, icono, texto, punto }: { href: string; on: boolean; icono: NombreIcono; texto: string; punto?: string }) {
  return (
    <Link href={href} className={on ? 'tab on' : 'tab'} aria-current={on ? 'page' : undefined}>
      <Ic n={icono} t="l" />
      {texto}
      {punto && <span style={{ position: 'absolute', top: 8, left: '54%', width: 6, height: 6, borderRadius: '50%', background: punto }} />}
    </Link>
  )
}
