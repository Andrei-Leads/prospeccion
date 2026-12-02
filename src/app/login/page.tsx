import { FormularioLogin } from './formulario'

export const metadata = { title: 'Entrar · Prospección' }

export default async function PaginaLogin({ searchParams }: { searchParams: Promise<{ siguiente?: string }> }) {
  const { siguiente } = await searchParams
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <FormularioLogin siguiente={typeof siguiente === 'string' ? siguiente : '/'} />
    </main>
  )
}
