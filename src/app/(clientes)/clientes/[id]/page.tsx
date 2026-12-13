import type { Metadata } from 'next'
import { EnConstruccion } from '@/components/clientes/en-construccion'

export const metadata: Metadata = { title: 'Cliente · Clientes' }

export default async function PaginaCliente({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <EnConstruccion titulo={`Cliente ${id}`} />
}
