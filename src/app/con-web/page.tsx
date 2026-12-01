/**
 * Leads CON web: para rediseño y el pitch de «te he mejorado la web». Misma
 * pantalla que la portada (`/`), con la fuente y el orden de `lib/seccion.ts`.
 */

import { Portada } from '@/components/lista/portada'

export const dynamic = 'force-dynamic'

export default async function PaginaConWeb({
  searchParams,
}: {
  searchParams: Promise<{ nicho?: string; orden?: string }>
}) {
  const { nicho, orden } = await searchParams
  return <Portada seccion="con_web" nicho={nicho} orden={orden} />
}
