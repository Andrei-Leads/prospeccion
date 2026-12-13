/**
 * Acciones de un ticket Sin web (rediseño v2, 12/12/2026). Una ruta, una
 * acción por petición; cada una llama a SU función de la base
 * (`20261212000000_crm_v2.sql`), que comprueba versión y etapa.
 */

import { NextResponse } from 'next/server'
import { consulta } from '@/lib/db'
import { esVersion, exigirSesion, idDeRuta, leerCuerpo, malaPeticion, responderError } from '@/lib/tickets-api'
import { esCierreSw, esEtapaSw, esMotivoNo } from '@/lib/sin-web'
import { briefDeLead, lineaDeTiempo, ticketDeLead } from '@/lib/ficha-v2'
import { clienteAlCerrarComoCliente } from '@/lib/clientes/crm'
import { traducirErrorClientes } from '@/lib/clientes/consultas'

/** Panel lateral del tablero: brief, ticket y últimos movimientos del lead. */
export async function GET(_p: Request, { params }: { params: Promise<{ id: string }> }) {
  const sin = await exigirSesion()
  if (sin) return sin
  const id = await idDeRuta(params)
  if (!id) return malaPeticion('Ticket inválido.')
  const [f] = await consulta<{ lead_key: string }>('SELECT lead_key FROM tickets WHERE id = $1', [id])
  if (!f) return NextResponse.json({ error: 'El ticket no existe.' }, { status: 404 })
  const [ticket, brief, tiempo] = await Promise.all([ticketDeLead(f.lead_key), briefDeLead(f.lead_key), lineaDeTiempo(f.lead_key)])
  return NextResponse.json({ ticket, brief, eventos: tiempo.eventos.slice(0, 3), quedaste: tiempo.quedaste })
}

const PLATAFORMAS = new Set(['meet', 'zoom', 'whatsapp'])
const esFechaHora = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v))
const esDia = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const texto = (v: unknown, max = 2000): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const importe = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v.replace(',', '.')) : NaN
  return Number.isFinite(n) && n >= 0 && n < 100000 ? n : null
}

export async function POST(peticion: Request, { params }: { params: Promise<{ id: string }> }) {
  const sin = await exigirSesion()
  if (sin) return sin
  const id = await idDeRuta(params)
  if (!id) return malaPeticion('Ticket inválido.')
  const c = await leerCuerpo(peticion)
  if (!c) return malaPeticion('Cuerpo ilegible.')
  const { accion, version } = c

  try {
    let sql: string
    let valores: unknown[]
    switch (accion) {
      case 'agendar':
        if (!esVersion(version) || !esFechaHora(c.at) || !PLATAFORMAS.has(String(c.plataforma)))
          return malaPeticion('Revisa la fecha, la hora y la plataforma.')
        sql = 'SELECT * FROM agendar_videollamada($1, $2, $3::timestamptz, $4, $5, $6)'
        valores = [id, version, c.at, c.plataforma, texto(c.enlace, 500), 'ysst']
        break
      case 'casilla':
        if (c.casilla !== 'confirmado' && c.casilla !== 'recordatorio') return malaPeticion('Casilla desconocida.')
        sql = 'SELECT * FROM marcar_casilla_videollamada($1, $2, $3)'
        valores = [id, c.casilla, Boolean(c.valor)]
        break
      case 'no_vino':
        if (!esVersion(version) || !esFechaHora(c.at)) return malaPeticion('Falta la fecha nueva.')
        sql = 'SELECT * FROM marcar_no_vino($1, $2, $3::timestamptz, $4)'
        valores = [id, version, c.at, 'ysst']
        break
      case 'mover':
        if (!esVersion(version) || !esEtapaSw(c.a)) return malaPeticion('Etapa desconocida.')
        sql = 'SELECT * FROM mover_ticket_sin_web($1, $2, $3, $4, $5)'
        valores = [id, version, c.a, 'ysst', texto(c.nota)]
        break
      case 'oferta': {
        const alta = importe(c.alta)
        const cuota = importe(c.cuota)
        if (!esVersion(version) || alta == null || cuota == null || (c.canal !== 'whatsapp' && c.canal !== 'email'))
          return malaPeticion('Revisa el alta, la cuota y el canal.')
        sql = 'SELECT * FROM enviar_oferta($1, $2, $3, $4, $5, $6, $7)'
        valores = [id, version, alta, cuota, texto(c.notas), c.canal, 'ysst']
        break
      }
      case 'seguimiento':
        if (!esVersion(version)) return malaPeticion('Falta la versión.')
        sql = 'SELECT * FROM registrar_seguimiento($1, $2, $3, $4)'
        valores = [id, version, c.canal === 'email' || c.canal === 'llamada' ? c.canal : 'whatsapp', 'ysst']
        break
      case 'cerrar':
        if (!esVersion(version) || !esCierreSw(c.a)) return malaPeticion('Cierre desconocido.')
        if (c.a === 'perdido' && !esMotivoNo(c.motivo)) return malaPeticion('Falta por qué dice que no.')
        if (c.a === 'en_pausa' && !esDia(c.pausaHasta)) return malaPeticion('Falta la fecha para volver a contactar.')
        sql = 'SELECT * FROM cerrar_ticket_sin_web($1, $2, $3, $4, $5, $6::date, $7, $8, $9::date, $10)'
        valores = [
          id,
          version,
          c.a,
          c.a === 'perdido' ? c.motivo : null,
          texto(c.nota),
          c.a === 'en_pausa' ? c.pausaHasta : null,
          c.a === 'cliente' ? importe(c.alta) : null,
          c.a === 'cliente' ? importe(c.cuota) : null,
          c.a === 'cliente' && esDia(c.inicio) ? c.inicio : null,
          'ysst',
        ]
        break
      default:
        return malaPeticion('Acción desconocida.')
    }
    let [t] = await consulta<{ id: number; etapa: string; version: number }>(sql, valores)
    // El primer seguimiento pasa la oferta a la columna «Seguimiento».
    if (accion === 'seguimiento' && t?.etapa === 'oferta_enviada') {
      ;[t] = await consulta<{ id: number; etapa: string; version: number }>(
        'SELECT * FROM mover_ticket_sin_web($1, $2, $3, $4, $5)',
        [id, t.version, 'seguimiento', 'ysst', null],
      )
    }
    // Cerrado como «Cliente»: su ficha en «Clientes» («Sin Stripe») si aún no
    // tiene una. Si falla, el cierre ya está hecho: se avisa y nada más.
    let aviso: string | undefined
    if (accion === 'cerrar' && c.a === 'cliente' && t?.etapa === 'cliente') {
      try {
        await clienteAlCerrarComoCliente(id, {
          alta: importe(c.alta),
          cuota: importe(c.cuota),
          inicio: esDia(c.inicio) ? c.inicio : null,
          nota: texto(c.nota),
        })
      } catch (e) {
        console.error('[sin-web] cliente al cerrar como cliente:', e)
        aviso = `No se ha creado en «Clientes»: ${traducirErrorClientes(e)?.error ?? 'error inesperado.'} Añádelo a mano desde «Clientes».`
      }
    }
    return NextResponse.json({ ok: true, etapa: t?.etapa, version: t?.version, aviso })
  } catch (e) {
    return responderError(e, `sin-web ${String(accion)}`)
  }
}
