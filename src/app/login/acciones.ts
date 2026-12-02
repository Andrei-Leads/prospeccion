'use server'

import { redirect } from 'next/navigation'
import { supabaseServidor } from '@/lib/supabase/servidor'

/** Solo rutas de esta app: nada de `//otro-sitio.com` ni URLs absolutas. */
function destinoSeguro(v: FormDataEntryValue | null): string {
  const s = typeof v === 'string' ? v : ''
  return s.startsWith('/') && !s.startsWith('//') && !s.startsWith('/\\') ? s : '/'
}

export async function entrar(_estado: { error: string | null }, datos: FormData): Promise<{ error: string | null }> {
  const email = String(datos.get('email') ?? '').trim()
  const password = String(datos.get('password') ?? '')
  if (!email || !password) return { error: 'Escribe email y contraseña.' }

  const supabase = await supabaseServidor()
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) return { error: 'Email o contraseña incorrectos.' }

  redirect(destinoSeguro(datos.get('siguiente')))
}

export async function salir() {
  const supabase = await supabaseServidor()
  await supabase.auth.signOut()
  redirect('/login')
}
