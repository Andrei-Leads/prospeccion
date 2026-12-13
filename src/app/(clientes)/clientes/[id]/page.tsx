/**
 * Clientes · ficha de un cliente (lienzo «Cliente», 13/12/2026). Un id que no
 * existe (o que es del otro modo de Stripe) da 404.
 */

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import '@/app/clientes-ficha.css'
import { cliente } from '@/lib/clientes/consultas'
import { FichaCliente } from '@/components/clientes/ficha/ficha-cliente'

export const dynamic = 'force-dynamic'

function leerId(t: string): number | null {
  if (!/^\d{1,15}$/.test(t)) return null
  const n = Number(t)
  return Number.isSafeInteger(n) && n > 0 ? n : null
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = leerId((await params).id)
  const c = id ? await cliente(id) : null
  return { title: c ? `${c.nombre} · Clientes` : 'Cliente · Clientes' }
}

export default async function PaginaCliente({ params }: { params: Promise<{ id: string }> }) {
  const id = leerId((await params).id)
  if (!id) notFound()
  const c = await cliente(id)
  if (!c) notFound()
  return <FichaCliente key={c.id} c={c} />
}
