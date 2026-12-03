import type { Metadata } from 'next'
import { Geist, Geist_Mono, IBM_Plex_Mono } from 'next/font/google'
import './globals.css'
import { salir } from './login/acciones'
import { usuarioActual } from '@/lib/supabase/servidor'
import { Toaster } from '@/components/ui/sonner'
import { ProveedorTema } from '@/components/tema/proveedor'
import { BotonTema } from '@/components/tema/boton-tema'
import { Buscador } from '@/components/buscar/buscador'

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
    // Sin clase de tema fija: next-themes pone `.light` o `.dark` antes de
    // pintar (de ahí `suppressHydrationWarning`). Paletas en globals.css.
    <html lang="es" suppressHydrationWarning className={`${mono.variable} ${geist.variable} ${geistMono.variable}`}>
      <body className="bg-lienzo text-foreground antialiased">
        <ProveedorTema>
          {children}
          {/* Avisos de los tickets («Copiado: /analizar-web …»). Arriba en el
              centro: abajo a la derecha tapan el botón «Salir». */}
          <Toaster position="top-center" />
          {/* Buscar un lead por el teléfono que te llama (3/12/2026). */}
          {usuario && <Buscador />}
          {/* Discreto, abajo a la derecha: la app es de un solo usuario. El
              botón de tema sale también en el login. */}
          <div className="fixed right-2 bottom-2 z-50 flex items-center gap-1.5">
            <BotonTema />
            {usuario && (
              <form action={salir}>
                <button
                  type="submit"
                  title={`Sesión: ${usuario}`}
                  className="h-[26px] cursor-pointer rounded-[6px] border border-f-linea-2 bg-f-panel px-2 text-[11px] text-f-tenue opacity-60 hover:opacity-100"
                >
                  Salir
                </button>
              </form>
            )}
          </div>
        </ProveedorTema>
      </body>
    </html>
  )
}
