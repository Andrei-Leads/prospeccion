/**
 * Webhook de Stripe (13/12/2026, `docs/clientes.md`).
 *
 *   POST, sin sesión (el login no protege esta ruta: ver `src/proxy.ts`). La
 *   protege la firma `Stripe-Signature` con `STRIPE_WEBHOOK_SECRET`.
 *
 *   · 400: firma mala o caducada, cuerpo que no es un evento, o evento de
 *     otro modo (`livemode` distinto de `STRIPE_MODO`). No se guarda nada.
 *   · 200: procesado, ignorado o repetido (idempotente por `evt_…`).
 *   · 500: fallo al procesarlo. El evento queda `error` y Stripe lo reintenta
 *     (hasta 3 días).
 *
 * Cuerpo CRUDO (`request.text()`): la firma se calcula sobre los bytes tal
 * cual; un JSON vuelto a serializar no coincidiría.
 */

import { livemodeVisible, modoStripe } from '@/lib/clientes/modo'
import { verificarFirma } from '@/lib/clientes/stripe-firma'
import { EventoInvalido, interpretar, procesarEvento } from '@/lib/clientes/stripe-eventos'

// `node:crypto` y `pg`: runtime de Node, nunca Edge.
export const runtime = 'nodejs'

const json = (cuerpo: unknown, status: number) => Response.json(cuerpo, { status })

export async function POST(peticion: Request) {
  const cuerpo = await peticion.text()
  const firma = verificarFirma(cuerpo, peticion.headers.get('stripe-signature'), process.env.STRIPE_WEBHOOK_SECRET)
  if (!firma.ok) {
    if (firma.motivo === 'sin_secreto') console.error('[stripe] Falta STRIPE_WEBHOOK_SECRET.')
    return json({ error: `Firma inválida (${firma.motivo}).` }, 400)
  }

  let payload: unknown
  try {
    payload = JSON.parse(cuerpo)
  } catch {
    return json({ error: 'Cuerpo ilegible.' }, 400)
  }

  let livemode: boolean
  try {
    livemode = interpretar(payload).livemode
  } catch (e) {
    if (e instanceof EventoInvalido) return json({ error: e.message }, 400)
    throw e
  }
  if (livemode !== livemodeVisible()) {
    return json({ error: `Evento ${livemode ? 'live' : 'test'} en un despliegue ${modoStripe()}.` }, 400)
  }

  try {
    const r = await procesarEvento(payload)
    return json({ recibido: true, resultado: r.resultado }, 200)
  } catch (e) {
    console.error('[stripe] Error al procesar el evento:', e)
    return json({ error: 'Error al procesar el evento.' }, 500)
  }
}
