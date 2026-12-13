import type { Metadata } from 'next'
import { EnConstruccion } from '@/components/clientes/en-construccion'

export const metadata: Metadata = { title: 'Impagos · Clientes' }

export default function Pagina() {
  return <EnConstruccion titulo="Impagos" />
}
