/**
 * Puerta de la app (01/12/2026): sin sesión de Supabase no se ve nada.
 *
 *   · Páginas → redirige a /login (y vuelve después a donde ibas).
 *   · /api/*  → 401 en JSON.
 *
 * Además renueva la sesión en cada petición (las cookies de Supabase caducan
 * y se refrescan aquí). Es la primera barrera; las páginas y la API comprueban
 * la sesión otra vez por su cuenta (`hayUsuario`).
 */

import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

/**
 * Rutas sin login. Comparación EXACTA: nada más bajo ellas queda abierto.
 *   · `/api/stripe/webhook` (13/12/2026): Stripe no tiene sesión de Supabase;
 *     la ruta se protege sola con la firma `Stripe-Signature`.
 *   · `/api/salud` (27/12/2026): la llama el vigilante (`health/README.md`); se
 *     protege sola con `SALUD_CLAVE` y solo responde síes, noes y recuentos.
 */
const RUTAS_SIN_LOGIN = new Set(['/api/stripe/webhook', '/api/salud'])

export async function proxy(peticion: NextRequest) {
  // Antes de tocar las cookies de Supabase: estas rutas no traen ninguna.
  if (RUTAS_SIN_LOGIN.has(peticion.nextUrl.pathname)) return NextResponse.next()

  let respuesta = NextResponse.next({ request: peticion })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => peticion.cookies.getAll(),
        setAll: (lista) => {
          for (const { name, value } of lista) peticion.cookies.set(name, value)
          respuesta = NextResponse.next({ request: peticion })
          for (const { name, value, options } of lista) respuesta.cookies.set(name, value, options)
        },
      },
    },
  )

  // Nada entre crear el cliente y getClaims(): es lo que refresca la sesión.
  const { data } = await supabase.auth.getClaims()
  const conSesion = Boolean(data?.claims?.sub)
  const ruta = peticion.nextUrl.pathname

  if (ruta === '/login') {
    if (conSesion) return NextResponse.redirect(new URL('/', peticion.url))
    return respuesta
  }

  if (!conSesion) {
    if (ruta.startsWith('/api/')) {
      return NextResponse.json({ error: 'Sin sesión. Vuelve a entrar.' }, { status: 401 })
    }
    const login = new URL('/login', peticion.url)
    login.searchParams.set('siguiente', ruta + peticion.nextUrl.search)
    return NextResponse.redirect(login)
  }

  return respuesta
}

export const config = {
  // Todo menos los estáticos de Next y el favicon.
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
