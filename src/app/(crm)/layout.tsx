import { salir } from '../login/acciones'
import { usuarioActual } from '@/lib/supabase/servidor'
import { MarcoApp } from '@/components/apps/marco'
import { Sidebar } from '@/components/v2/sidebar'

/** App «CRM» (las URL de siempre): barra lateral del CRM. */
export default async function LayoutCrm({ children }: { children: React.ReactNode }) {
  const usuario = await usuarioActual()
  if (!usuario) return children
  return <MarcoApp barra={<Sidebar usuario={usuario} salir={salir} />}>{children}</MarcoApp>
}
