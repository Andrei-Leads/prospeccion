/**
 * Webhook de Stripe (13/12/2026, `docs/clientes.md`).
 *
 *   POST, sin sesión (el login no protege esta ruta: ver `src/proxy.ts`). La
 *   protege la firma `Stripe-Signature` con `STRIPE_WEBHOOK_SECRET`.
 *
 *   · 400: firma mala o caducada, o cuerpo que no es un evento. No se guarda
 *     nada.
 *   · 200 `ignorado`: evento de otro modo (`livemode` distinto de
 *     `STRIPE_MODO`). Un 400 haría que Stripe lo reintentara durante días y
 *     acabara desactivando el endpoint. Solo se avisa en el log: NO se guarda
 *     en `stripe_eventos`, porque la base es la misma para los dos modos y una
 *     fila `ignorado` con ese `evt_…` haría que el despliegue de su modo lo
 *     tomara por ya procesado.
 *   · 200: procesado, ignorado o repetido (idempotente por `evt_…`).
 *   · 500: fallo al procesarlo. El evento queda `error` y Stripe lo reintenta
 *     (hasta 3 días).
 *
 * Cuerpo CRUDO (`request.text()`): la firma se calcula sobre los bytes tal
 * cual; un JSON vuelto a serializar no coincidiría.
 */

// Rutas relativas con extensión: así las pruebas de node pueden importar la ruta.
import { livemodeVisible, modoStripe } from '../../../../lib/clientes/modo.ts'
import { verificarFirma } from '../../../../lib/clientes/stripe-firma.ts'
import { EventoInvalido, interpretar, procesarEvento } from '../../../../lib/clientes/stripe-eventos.ts'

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
    const motivo = `Evento ${livemode ? 'live' : 'test'} en un despliegue ${modoStripe()}.`
    console.warn('[stripe]', motivo, 'Revisa a qué URL apunta el endpoint en Stripe.')
    return json({ recibido: true, resultado: 'ignorado', motivo }, 200)
  }

  try {
    const r = await procesarEvento(payload)
    return json({ recibido: true, resultado: r.resultado }, 200)
  } catch (e) {
    console.error('[stripe] Error al procesar el evento:', e)
    return json({ error: 'Error al procesar el evento.' }, 500)
  }
}
