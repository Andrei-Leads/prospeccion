/**
 * Clientes · lista (lienzo «ClientesLista», 13/12/2026). Los «Sin asignar»
 * no salen aquí: viven en su propia página. `?anadir=1` abre «Añadir
 * cliente» (lo usa el Resumen); `?filtro=activos|cancelan|impago|unico|bajas`.
 */

import type { Metadata } from 'next'
import '@/app/clientes-ficha.css'
import { filasLista } from '@/lib/clientes/ficha'
import { livemodeVisible } from '@/lib/clientes/modo'
import { ListaClientes } from '@/components/clientes/lista/lista-clientes'
import { esFiltro } from '@/components/clientes/lista/formato'

export const metadata: Metadata = { title: 'Clientes · Clientes' }
export const dynamic = 'force-dynamic'

export default async function PaginaLista({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const filas = await filasLista()
  const filtro = esFiltro(sp.filtro) ? sp.filtro : 'todos'
  return <ListaClientes filas={filas} livemode={livemodeVisible()} filtroInicial={filtro} anadirInicial={sp.anadir === '1'} />
}
