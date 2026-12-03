'use client'

// Tema claro/oscuro (3/12/2026, decisión de Ysst): sigue al sistema del
// dispositivo y el botón de la esquina lo sobrescribe; se recuerda en ese
// navegador (localStorage, clave `tema`). next-themes pone `.light` o `.dark`
// en <html> antes de pintar, así que no hay parpadeo.

import { ThemeProvider } from 'next-themes'

export function ProveedorTema({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem storageKey="tema" disableTransitionOnChange>
      {children}
    </ThemeProvider>
  )
}
