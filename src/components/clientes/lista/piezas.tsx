'use client'

/**
 * Piezas comunes de la lista y la ficha de un cliente (fase 2): menú «⋯»
 * (base-ui Menu con las clases `.float` + `.mi` del lienzo), diálogo (base-ui
 * Dialog), nombre que se corta con su tooltip y copiar al portapapeles.
 *
 * Lo que va en un portal lleva `app` para heredar letra y colores de la app.
 */

import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import { Menu } from '@base-ui/react/menu'
import { Dialog } from '@base-ui/react/dialog'
import { toast } from 'sonner'
import { Ic, type NombreIcono } from '@/components/v2/ic'
import { retardoTip, tipAbierto, tipCerrado } from '../tip'

export async function copiar(texto: string, aviso: string) {
  try {
    await navigator.clipboard.writeText(texto)
    toast.success(aviso)
  } catch {
    toast.error('No se ha podido copiar. Prueba otra vez.')
  }
}

// ───────── Menú ─────────

export function MenuMas({
  etiqueta,
  className = 'btn g ico sm',
  style,
  children,
  onOpenChange,
}: {
  etiqueta: string
  className?: string
  style?: React.CSSProperties
  children: React.ReactNode
  onOpenChange?: (abierto: boolean) => void
}) {
  return (
    <Menu.Root onOpenChange={(a) => onOpenChange?.(a)}>
      <Menu.Trigger
        className={className}
        aria-label={etiqueta}
        style={style}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <Ic n="more" t="s" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={6} className="z-[55]">
          <Menu.Popup className="app float cl-menu" onClick={(e) => e.stopPropagation()}>
            {children}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

export function ItemMenu({
  icono,
  children,
  onClick,
  disabled,
}: {
  icono: NombreIcono
  children: React.ReactNode
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <Menu.Item className="mi" onClick={onClick} disabled={disabled}>
      <Ic n={icono} t="s" />
      {children}
    </Menu.Item>
  )
}

/** Enlace del menú: interno con `next/link`; externo (`https://`) en otra pestaña. */
export function EnlaceMenu({ icono, href, children }: { icono: NombreIcono; href: string; children: React.ReactNode }) {
  const externo = /^https?:\/\//.test(href)
  return externo ? (
    <Menu.LinkItem className="mi plain" href={href} target="_blank" rel="noopener noreferrer">
      <Ic n={icono} t="s" />
      {children}
    </Menu.LinkItem>
  ) : (
    <Menu.LinkItem className="mi plain" render={<Link href={href} />}>
      <Ic n={icono} t="s" />
      {children}
    </Menu.LinkItem>
  )
}

export function SepMenu() {
  return <div className="sep" role="separator" style={{ margin: '4px 0' }} />
}

// ───────── Diálogo ─────────

/**
 * Último elemento enfocado fuera de un diálogo o menú. Los diálogos de estas
 * pantallas se abren en modo controlado (desde un menú «⋯», una URL o una
 * fila), sin `Dialog.Trigger`: al cerrarlos, el foco vuelve aquí y no se pierde
 * en el `<body>`. Al abrir desde un menú, es el botón «⋯» que lo abrió.
 */
let ultimoFoco: HTMLElement | null = null
if (typeof document !== 'undefined') {
  document.addEventListener('focusin', (e) => {
    const el = e.target as HTMLElement
    if (!el.closest('[role="dialog"],[role="alertdialog"],[role="menu"]')) ultimoFoco = el
  })
}
export function focoAlCerrar(): HTMLElement | null {
  return ultimoFoco?.isConnected ? ultimoFoco : null
}

export function Dialogo({
  abierto,
  onCerrar,
  titulo,
  etiqueta,
  descripcion,
  children,
  ancho,
}: {
  abierto: boolean
  onCerrar: () => void
  titulo: string
  etiqueta?: React.ReactNode
  descripcion?: React.ReactNode
  children: React.ReactNode
  ancho?: number
}) {
  return (
    <Dialog.Root open={abierto} onOpenChange={(a) => !a && onCerrar()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="app scrim cl-scrim" />
        <Dialog.Popup finalFocus={focoAlCerrar} className="app float cl-dlg" style={ancho ? { width: `min(${ancho}px, calc(100vw - 24px))` } : undefined}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
            <Dialog.Title style={{ fontSize: 18, fontWeight: 600, margin: 0 }}>{titulo}</Dialog.Title>
            {etiqueta}
          </div>
          {descripcion && (
            <Dialog.Description className="t3" style={{ fontSize: 13, marginTop: -6 }}>
              {descripcion}
            </Dialog.Description>
          )}
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

// ───────── Nombre con tooltip ─────────

/**
 * Nombre en una línea; si no cabe, se corta con «…» y enseña el nombre entero
 * en un `.tip` (400 ms el primero, los vecinos al momento). También con el foco.
 */
export function NombreCortado({
  texto,
  href,
  className = 'cl-nombre ell',
  style,
}: {
  texto: string
  href?: string
  className?: string
  style?: React.CSSProperties
}) {
  const ref = useRef<HTMLElement>(null)
  const [ver, setVer] = useState(false)
  const t = useRef<number | undefined>(undefined)
  const id = useId()
  useEffect(() => () => window.clearTimeout(t.current), [])
  const abrir = (ya: boolean) => {
    const el = ref.current
    if (!el || el.scrollWidth <= el.clientWidth + 1) return
    window.clearTimeout(t.current)
    const r = ya ? 0 : retardoTip()
    const mostrar = () =>
      setVer((v) => {
        if (!v) tipAbierto()
        return true
      })
    if (r === 0) mostrar()
    else t.current = window.setTimeout(mostrar, r)
  }
  const cerrar = () => {
    window.clearTimeout(t.current)
    setVer((v) => {
      if (v) tipCerrado()
      return false
    })
  }
  const props = {
    className,
    style,
    onPointerEnter: () => abrir(false),
    onPointerLeave: cerrar,
    onFocus: () => abrir(true),
    onBlur: cerrar,
    'aria-describedby': ver ? id : undefined,
  }
  return (
    <span style={{ position: 'relative', display: 'block', minWidth: 0 }}>
      {href ? (
        <Link href={href} ref={ref as React.Ref<HTMLAnchorElement>} {...props} tabIndex={-1}>
          {texto}
        </Link>
      ) : (
        <span ref={ref} {...props}>
          {texto}
        </span>
      )}
      {ver && (
        <span id={id} role="tooltip" className="tip" style={{ left: 0, bottom: 'calc(100% + 6px)', width: 'max-content', maxWidth: 'min(640px, 80vw)', whiteSpace: 'normal' }}>
          {texto}
        </span>
      )}
    </span>
  )
}
