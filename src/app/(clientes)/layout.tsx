import { salir } from '../login/acciones'
import { usuarioActual } from '@/lib/supabase/servidor'
import { MarcoApp } from '@/components/apps/marco'
import { SidebarClientes } from '@/components/clientes/sidebar-clientes'

/** App «Clientes» (`/clientes/…`, 13/12/2026): su propia barra lateral. */
export default async function LayoutClientes({ children }: { children: React.ReactNode }) {
  const usuario = await usuarioActual()
  if (!usuario) return children
  return <MarcoApp barra={<SidebarClientes usuario={usuario} salir={salir} />}>{children}</MarcoApp>
}
