/**
 * El ÚNICO camino de escritura de esta aplicación: un INSERT en
 * `interacciones`. Sobre `leads` no se escribe nunca (ver `db.ts`).
 *
 * Tres guardas que no se ven en pantalla y que evitan tres fallos reales:
 *
 * 1. CONCURRENCIA OPTIMISTA. Con la ficha abierta en dos pestañas, dos clics
 *    registraban dos toques por la misma llamada. A los 6 intentos el lead se
 *    autodescarta, así que tres llamadas de verdad podían matar un lead bueno.
 *    El cliente manda los intentos que estaba viendo; si no cuadran, se rechaza.
 *
 * 2. «NO LLAMAR» y demás descartes: basta la doble pulsación (decisión de
 *    Ysst, 27/11/2026). Las notas son opcionales.
 *
 * 3. FECHAS PASADAS. Una próxima fecha anterior a hoy deja el lead vencido
 *    desde el primer segundo y lo cuela arriba de la cola para siempre.
 */

import { NextResponse } from 'next/server'
import { consulta } from '@/lib/db'
import { POR_CODIGO, proximaFechaPorDefecto } from '@/lib/resultados'
import { hayUsuario } from '@/lib/supabase/servidor'
import { esMotivoNo } from '@/lib/sin-web'
import { traducirErrorTicket } from '@/lib/tickets'

const CANALES = new Set(['llamada', 'whatsapp', 'videollamada', 'email'])

const hoyISO = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())

export async function POST(peticion: Request) {
  if (!(await hayUsuario())) return Response.json({ error: 'Sin sesión. Vuelve a entrar.' }, { status: 401 })
  let cuerpo: {
    leadKey?: string
    resultado?: string
    notas?: string
    proximaFecha?: string | null
    nIntentosVisto?: number
    /** v2 (12/12/2026): canal, hora opcional del próximo paso, qué harás y motivo del «no». */
    canal?: string
    proximaHora?: string | null
    accion?: string | null
    motivo?: string | null
  }

  try {
    cuerpo = await peticion.json()
  } catch {
    return NextResponse.json({ error: 'Cuerpo ilegible.' }, { status: 400 })
  }

  const { leadKey, resultado, nIntentosVisto } = cuerpo
  const notas = (cuerpo.notas ?? '').trim()

  if (!leadKey) return NextResponse.json({ error: 'Falta el lead.' }, { status: 400 })

  const r = resultado ? POR_CODIGO.get(resultado) : undefined
  if (!r) {
    return NextResponse.json({ error: `Resultado desconocido: ${resultado}` }, { status: 400 })
  }

  // Guarda 1: ¿ha cambiado el lead desde que se pintó la ficha?
  if (typeof nIntentosVisto === 'number') {
    const estado = await consulta<{ n_intentos: string | number }>(
      'SELECT n_intentos FROM lead_estado WHERE lead_key = $1',
      [leadKey],
    )
    const ahora = Number(estado[0]?.n_intentos ?? 0)
    if (ahora !== nIntentosVisto) {
      return NextResponse.json(
        {
          error:
            'Este lead ha cambiado en otra pestaña desde que abriste la ficha. Recarga antes de registrar el toque.',
          recargar: true,
        },
        { status: 409 },
      )
    }
  }

  // Guarda 3: nunca una próxima fecha en el pasado.
  let proximaFecha = r.tipo === 'salida' ? null : cuerpo.proximaFecha || proximaFechaPorDefecto(r.codigo)
  if (proximaFecha && proximaFecha < hoyISO()) proximaFecha = hoyISO()

  const canal = CANALES.has(cuerpo.canal ?? '') ? cuerpo.canal! : 'llamada'
  const proximaHora =
    proximaFecha && typeof cuerpo.proximaHora === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(cuerpo.proximaHora)
      ? cuerpo.proximaHora
      : null
  const accion = r.tipo === 'salida' ? null : (cuerpo.accion ?? '').trim().slice(0, 200) || r.accion
  const motivo = r.codigo === 'no_interesado' && esMotivoNo(cuerpo.motivo) ? cuerpo.motivo : null

  const valores = [leadKey, canal, r.codigo, notas, accion, proximaFecha, proximaHora, motivo]
  const insertar = `INSERT INTO interacciones (lead_key, canal, resultado, notas, proxima_accion, proxima_fecha, proxima_hora, motivo)
     VALUES ($1, $2, $3, NULLIF($4, ''), $5, $6, $7::time, $8)`

  // «Interesado» en un lead sin web abre su ticket Sin web en la misma
  // sentencia (todo o nada). Si ya tiene ticket abierto o no se puede crear,
  // se guarda solo el toque y se avisa.
  if (r.codigo === 'interesado') {
    const [l] = await consulta<{ sin_web: boolean | null }>('SELECT sin_web FROM leads WHERE lead_key = $1', [leadKey])
    if (l?.sin_web) {
      try {
        const [t] = await consulta<{ id: number }>(
          `WITH i AS (${insertar} RETURNING id) SELECT (crear_ticket_sin_web($1, 'ysst')).id AS id FROM i`,
          valores,
        )
        return NextResponse.json({ ok: true, etiqueta: r.etiqueta, proximaFecha, ticketId: t?.id ?? null })
      } catch (e) {
        const t = traducirErrorTicket(e)
        if (!t) throw e
        await consulta(insertar, valores)
        return NextResponse.json({ ok: true, etiqueta: r.etiqueta, proximaFecha, ticketId: null, aviso: t.error })
      }
    }
  }

  await consulta(insertar, valores)

  return NextResponse.json({ ok: true, etiqueta: r.etiqueta, proximaFecha })
}
