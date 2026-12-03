/**
 * `/buscar?tel=635489012`: abre la ficha del lead con ese teléfono (3/12/2026).
 *
 * Para atajos del móvil o enlaces: con un solo lead redirige a su ficha en la
 * misma petición; con varios (94 números son de más de un lead: cadenas,
 * sedes), los lista; sin ninguno, lo dice.
 */

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { hayUsuario } from '@/lib/supabase/servidor'
import { buscarTelefonoEnBase } from '@/lib/telefonos-db'
import { urlFicha } from '@/lib/telefono'

export const dynamic = 'force-dynamic'

export default async function PaginaBuscar({ searchParams }: { searchParams: Promise<{ tel?: string }> }) {
  if (!(await hayUsuario())) redirect('/login')
  const { tel = '' } = await searchParams
  const filas = await buscarTelefonoEnBase(tel)
  if (filas.length === 1) redirect(urlFicha(filas[0][1]))

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-4 px-4 pt-10 text-tinta">
      <h1 className="text-lg font-semibold">
        {filas.length ? `${filas.length} leads con el ${tel}` : tel ? `Ningún lead con el ${tel}` : 'Falta el teléfono'}
      </h1>
      <ul className="flex flex-col gap-2">
        {filas.map(([, leadKey, nombre, ciudad, etapa]) => (
          <li key={leadKey}>
            <Link
              href={urlFicha(leadKey)}
              className="flex flex-col rounded-[8px] border border-f-linea-2 bg-f-panel px-3 py-2.5 no-underline"
            >
              <span className="font-medium text-f-tinta">{nombre || '(sin nombre)'}</span>
              <span className="text-[13px] text-f-tenue">
                {[ciudad, etapa.replaceAll('_', ' ')].filter(Boolean).join(' · ')}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/" className="text-[13px] text-f-enlace">
        ← Volver a la lista
      </Link>
    </main>
  )
}
