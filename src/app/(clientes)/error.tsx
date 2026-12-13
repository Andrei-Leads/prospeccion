'use client'

import { ErrorApp } from '@/components/apps/error-app'

/** Si algo de la app falla, sale esto y la otra app sigue funcionando. */
export default function ErrorGrupo({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <ErrorApp app="clientes" error={error} retry={retry} />
}
