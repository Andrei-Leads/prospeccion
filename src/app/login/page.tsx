import { FormularioLogin } from './formulario'

export const metadata = { title: 'Entrar · Prospección' }

export default async function PaginaLogin({ searchParams }: { searchParams: Promise<{ siguiente?: string }> }) {
  const { siguiente } = await searchParams
  return (
    <main className="app" style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <FormularioLogin siguiente={typeof siguiente === 'string' ? siguiente : '/'} />
    </main>
  )
}
