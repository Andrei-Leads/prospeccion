import type { Metadata } from 'next'
import { EnConstruccion } from '@/components/clientes/en-construccion'

export const metadata: Metadata = { title: 'Clientes · Clientes' }

export default function Pagina() {
  return <EnConstruccion titulo="Clientes" />
}
