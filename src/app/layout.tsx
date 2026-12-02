import type { Metadata } from 'next'
import { Geist, Geist_Mono, IBM_Plex_Mono } from 'next/font/google'
import './globals.css'
import { salir } from './login/acciones'
import { usuarioActual } from '@/lib/supabase/servidor'
import { Toaster } from '@/components/ui/sonner'

// El diseño usa IBM Plex Mono para todo lo que es dato (teléfono, horas,
// identificadores) y una pila de palo seco del sistema para el texto.
const mono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-plex-mono',
})

// La ficha (rediseño de Claude Design, 22/10/2026) va en Geist y Geist Mono.
// La lista sigue con la pila de antes hasta que se rediseñe.
const geist = Geist({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-geist' })
const geistMono = Geist_Mono({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-geist-mono' })

export const metadata: Metadata = {
  title: 'Prospección · Andrei Leads',
  description: 'Ficha de negocio para llamar en frío.',
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const usuario = await usuarioActual()
  return (
    // `dark` fijo: esta herramienta no tiene conmutador de tema. El diseño es
    // oscuro y la paleta de globals.css declara los mismos valores en :root.
    <html lang="es" className={`dark ${mono.variable} ${geist.variable} ${geistMono.variable}`}>
      <body className="bg-lienzo text-foreground antialiased">
        {children}
        {/* Avisos de los tickets («Copiado: /analizar-web …»). Arriba en el
            centro: abajo a la derecha tapan el botón «Salir». */}
        <Toaster position="top-center" />
        {usuario && (
          // Discreto, abajo a la derecha: la app es de un solo usuario.
          <form action={salir} className="fixed right-2 bottom-2 z-50">
            <button
              type="submit"
              title={`Sesión: ${usuario}`}
              className="cursor-pointer rounded-[6px] border border-f-linea-2 bg-f-panel px-2 py-1 text-[11px] text-f-tenue opacity-60 hover:opacity-100"
            >
              Salir
            </button>
          </form>
        )}
      </body>
    </html>
  )
}
