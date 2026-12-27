/**
 * GET /api/salud?parte=bd|cola|stripe|zoho → ¿funciona esa parte? Para el
 * vigilante (`health/README.md`). Sin login (ver `src/proxy.ts`): la protege
 * `SALUD_CLAVE`. Solo lee y solo da síes, noes y recuentos.
 */

import { consulta } from '@/lib/db'
import { modoStripe } from '@/lib/clientes/modo'
import { claveValida, salud } from '@/lib/salud'
import { fuenteCola } from '@/lib/seccion'
import { zohoAcepta } from '@/lib/zoho'

export const dynamic = 'force-dynamic'

export async function GET(peticion: Request) {
  const cabeceras = { 'Cache-Control': 'private, no-store' }
  if (!claveValida(peticion.headers.get('authorization'), process.env.SALUD_CLAVE)) {
    return Response.json({ ok: false, motivo: 'clave' }, { status: 401, headers: cabeceras })
  }
  const r = await salud(new URL(peticion.url).searchParams.get('parte'), {
    consulta,
    zohoAcepta,
    colas: [fuenteCola('sin_web'), fuenteCola('con_web')],
    stripe: { secreto: Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim()), modo: modoStripe() },
  })
  return Response.json(r.cuerpo, { status: r.status, headers: cabeceras })
}
