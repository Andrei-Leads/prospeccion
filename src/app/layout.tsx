import type { Metadata } from 'next'
import { Geist, Geist_Mono, IBM_Plex_Mono } from 'next/font/google'
import './globals.css'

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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // `dark` fijo: esta herramienta no tiene conmutador de tema. El diseño es
    // oscuro y la paleta de globals.css declara los mismos valores en :root.
    <html lang="es" className={`dark ${mono.variable} ${geist.variable} ${geistMono.variable}`}>
      <body className="bg-lienzo text-foreground antialiased">
        {children}
      </body>
    </html>
  )
}
