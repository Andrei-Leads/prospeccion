/**
 * Iconos del rediseño v2. El lienzo usa máscaras `ic-<nombre>`; aquí cada
 * nombre apunta a su icono de lucide-react (CLAUDE.md: iconos lucide).
 */

import {
  AlertTriangle, Archive, ArrowRight, Ban, Building2, Camera, BarChart3, Check, Clock, Copy,
  ChevronDown, ExternalLink, FileText, Globe, LayoutGrid, History, Sun as SunIcon, CalendarCheck,
  Columns3, Keyboard, ChevronLeft, Link, LogOut, Mail, Menu, Mic, Smartphone, Moon, MoreHorizontal,
  MessageSquare, PanelLeft, Pause, Pencil, Phone, MapPin, Plus, Activity, ChevronRight, Search,
  Send, Sparkles, Star, User, Video, MessageCircle, Wrench, X, CreditCard, Euro, GlobeOff,
  OctagonAlert, Plug, Receipt, RotateCw, SlidersHorizontal, ChevronsUpDown, Users, type LucideIcon,
} from 'lucide-react'

const ICONOS = {
  alert: AlertTriangle, archive: Archive, arrow: ArrowRight, ban: Ban, building: Building2,
  camera: Camera, chart: BarChart3, check: Check, clock: Clock, copy: Copy, down: ChevronDown,
  ext: ExternalLink, file: FileText, globe: Globe, grid: LayoutGrid, history: History,
  hoy: CalendarCheck, kanban: Columns3, keys: Keyboard, left: ChevronLeft, link: Link,
  logout: LogOut, mail: Mail, menu: Menu, mic: Mic, mobile: Smartphone, moon: Moon,
  more: MoreHorizontal, msg: MessageSquare, panel: PanelLeft, pause: Pause, pencil: Pencil,
  phone: Phone, pin: MapPin, plus: Plus, pulse: Activity, right: ChevronRight, search: Search,
  send: Send, spark: Sparkles, star: Star, sun: SunIcon, user: User, video: Video,
  wa: MessageCircle, wrench: Wrench, x: X,
  // App «Clientes» y selector de apps (13/12/2026, NOTAS del lienzo).
  card: CreditCard, euro: Euro, globeoff: GlobeOff, octagon: OctagonAlert, plug: Plug,
  receipt: Receipt, retry: RotateCw, sliders: SlidersHorizontal, updown: ChevronsUpDown, users: Users,
} satisfies Record<string, LucideIcon>

export type NombreIcono = keyof typeof ICONOS

const TAM = { s: 14, m: 16, l: 20 } as const

export function Ic({
  n,
  t = 'm',
  className,
  style,
}: {
  n: NombreIcono
  t?: 's' | 'm' | 'l'
  className?: string
  style?: React.CSSProperties
}) {
  const Icono = ICONOS[n]
  return (
    <Icono
      aria-hidden
      size={TAM[t]}
      strokeWidth={t === 'l' ? 1.75 : 2}
      className={`ic ${t === 's' ? 's' : t === 'l' ? 'l' : ''} ${className ?? ''}`}
      style={style}
    />
  )
}
