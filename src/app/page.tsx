/**
 * La portada de siempre: leads SIN web (el gancho de web gratis).
 *
 * Antes redirigía directamente al primer lead de la cola, que quitaba la única
 * decisión que hay que tomar al sentarse: qué oficio se trabaja hoy. Ahora esa
 * decisión es la pantalla. La otra sección, leads con web, está en `/con-web`.
 */

import { Portada } from '@/components/lista/portada'
import { hayUsuario } from '@/lib/supabase/servidor'
import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

export default async function PaginaSinWeb({
  searchParams,
}: {
  searchParams: Promise<{ nicho?: string; orden?: string }>
}) {
  if (!(await hayUsuario())) redirect('/login')
  const { nicho, orden } = await searchParams
  return <Portada seccion="sin_web" nicho={nicho} orden={orden} />
}
