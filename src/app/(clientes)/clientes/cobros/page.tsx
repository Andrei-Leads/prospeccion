import type { Metadata } from 'next'
import { EnConstruccion } from '@/components/clientes/en-construccion'

export const metadata: Metadata = { title: 'Cobros · Clientes' }

export default function Pagina() {
  return <EnConstruccion titulo="Cobros" />
}
