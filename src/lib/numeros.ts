/**
 * «Números» (lienzo «Numeros», 12/12/2026): el embudo de un mes, Sin web o
 * Con web, frente al mes anterior. SOLO SERVIDOR. Solo lectura.
 *
 * Qué cuenta cada paso (decidido al implementar; se puede ajustar):
 * - Sin web: llamadas = toques de llamada a leads sin web; contactados =
 *   leads distintos con los que se habló (filtro, aplazado, lo pensará,
 *   interesado, no interesado…); interesados = tickets Sin web creados;
 *   recontactados = tickets con algún contacto después de «Interesado»;
 *   videollamadas, ofertas y clientes = entradas en esa etapa del ticket.
 * - Con web: entradas en cada etapa del ticket (web analizada, email
 *   enviado, interesado o no interesado = respondieron, web enseñada, cliente).
 * - `interacciones.fecha` es `timestamp` en UTC; el mes se corta en hora de Madrid.
 */

import { consulta } from './db'
import { MOTIVOS_NO } from './sin-web'

export type Pipeline = 'sin_web' | 'con_web'
export type Paso = { etiqueta: string; pista: string; n: number; antes: number }
export type Numeros = {
  pasos: Paso[]
  lado: { k: string; v: number }[]
  motivos: { k: string; n: number; peligro: boolean }[]
  canales: { k: string; n: number }[]
  vacio: boolean
}

const HABLO = `('filtro','aplazado','lo_pensara','interesado','no_interesado','contactado','pide_info')`
const LLAMADA = `('buzon','no_contesta','filtro','aplazado','lo_pensara','interesado','no_interesado','numero_erroneo','no_llamar','contactado','pide_info')`

/** «2026-12» → [inicio, fin) como timestamptz de Madrid, y el mes anterior. */
function limites(mes: string) {
  const [a, m] = mes.split('-').map(Number)
  const f = (y: number, mm: number) => `${y}-${String(mm).padStart(2, '0')}-01`
  const sig = m === 12 ? f(a + 1, 1) : f(a, m + 1)
  const ant = m === 1 ? f(a - 1, 12) : f(a, m - 1)
  return { ini: f(a, m), fin: sig, antIni: ant }
}

async function contar(p: Pipeline, ini: string, fin: string): Promise<Record<string, number>> {
  // $1, $2: límites como fecha local de Madrid.
  const rango = (col: string) =>
    `${col} >= ($1::timestamp AT TIME ZONE 'Europe/Madrid') AND ${col} < ($2::timestamp AT TIME ZONE 'Europe/Madrid')`
  const iFecha = `(i.fecha AT TIME ZONE 'UTC')`
  const ev = (a: string) =>
    `(SELECT count(DISTINCT e.ticket_id) FROM ticket_eventos e JOIN tickets t ON t.id = e.ticket_id
       WHERE t.pipeline = '${p}' AND e.a = '${a}' AND e.de IS DISTINCT FROM e.a AND ${rango('e.fecha')})`
  const sql =
    p === 'sin_web'
      ? `SELECT
          (SELECT count(*) FROM interacciones i JOIN leads l USING (lead_key)
            WHERE l.sin_web AND i.canal = 'llamada' AND i.resultado IN ${LLAMADA} AND ${rango(iFecha)}) AS llamadas,
          (SELECT count(DISTINCT i.lead_key) FROM interacciones i JOIN leads l USING (lead_key)
            WHERE l.sin_web AND i.resultado IN ${HABLO} AND ${rango(iFecha)}) AS contactados,
          (SELECT count(*) FROM tickets t WHERE t.pipeline = 'sin_web' AND ${rango('t.creado_at')}) AS interesados,
          (SELECT count(DISTINCT t.id) FROM tickets t JOIN interacciones i ON i.lead_key = t.lead_key
            WHERE t.pipeline = 'sin_web' AND (i.fecha AT TIME ZONE 'UTC') > t.creado_at + interval '1 minute'
              AND i.canal IN ('llamada','whatsapp','videollamada','email') AND ${rango(iFecha)}) AS recontactados,
          ${ev('videollamada_hecha')} AS videollamadas,
          ${ev('oferta_enviada')} AS ofertas,
          ${ev('cliente')} AS clientes,
          (SELECT count(DISTINCT i.lead_key) FROM interacciones i JOIN leads l USING (lead_key)
            WHERE l.sin_web AND i.resultado = 'no_interesado' AND ${rango(iFecha)}) AS no_interesados,
          ${ev('perdido')} AS perdidos,
          (SELECT count(*) FROM interacciones i JOIN leads l USING (lead_key)
            WHERE l.sin_web AND i.resultado = 'no_vino' AND ${rango(iFecha)}) AS no_vino,
          ${ev('en_pausa')} AS en_pausa`
      : `SELECT
          ${ev('web_analizada')} AS analizadas,
          ${ev('email_enviado')} AS emails,
          (SELECT count(DISTINCT e.ticket_id) FROM ticket_eventos e JOIN tickets t ON t.id = e.ticket_id
            WHERE t.pipeline = 'con_web' AND e.a IN ('interesado','no_interesado') AND ${rango('e.fecha')}) AS respondieron,
          ${ev('interesado')} AS interesados,
          ${ev('web_ensenada')} AS ensenada,
          ${ev('cliente')} AS clientes,
          ${ev('no_interesado')} AS no_interesados,
          ${ev('descartado')} AS descartados,
          (SELECT count(*) FROM tickets t WHERE t.pipeline = 'con_web' AND t.email_contacto IS NULL
             AND ${rango('t.creado_at')}) AS sin_email`
  const [f] = await consulta<Record<string, string | number>>(sql, [ini, fin])
  return Object.fromEntries(Object.entries(f ?? {}).map(([k, v]) => [k, Number(v ?? 0)]))
}

export async function cargarNumeros(mes: string, p: Pipeline): Promise<Numeros> {
  const { ini, fin, antIni } = limites(mes)
  const rango = (col: string) =>
    `${col} >= ($1::timestamp AT TIME ZONE 'Europe/Madrid') AND ${col} < ($2::timestamp AT TIME ZONE 'Europe/Madrid')`
  const filtroLead = p === 'sin_web' ? 'l.sin_web' : 'NOT coalesce(l.sin_web, false)'
  const [ahora, antes, motivos, canales] = await Promise.all([
    contar(p, ini, fin),
    contar(p, antIni, ini),
    consulta<{ motivo: string; n: number }>(
      `SELECT i.motivo, count(*)::int AS n FROM interacciones i JOIN leads l USING (lead_key)
        WHERE i.motivo IS NOT NULL AND ${filtroLead} AND ${rango("(i.fecha AT TIME ZONE 'UTC')")}
        GROUP BY 1`,
      [ini, fin],
    ),
    consulta<{ canal: string; n: number }>(
      `SELECT i.canal, count(*)::int AS n FROM interacciones i
         JOIN tickets t ON t.lead_key = i.lead_key AND t.pipeline = '${p}'
        WHERE (i.fecha AT TIME ZONE 'UTC') > t.creado_at + interval '1 minute'
          AND i.canal IN ('llamada','whatsapp','videollamada','email') AND ${rango("(i.fecha AT TIME ZONE 'UTC')")}
        GROUP BY 1`,
      [ini, fin],
    ),
  ])

  const paso = (etiqueta: string, k: string, pista = ''): Paso => ({ etiqueta, pista, n: ahora[k] ?? 0, antes: antes[k] ?? 0 })
  const pasos =
    p === 'sin_web'
      ? [
          paso('Llamadas hechas', 'llamadas'),
          paso('Contactados', 'contactados', 'hablé con alguien'),
          paso('Interesados', 'interesados'),
          paso('Recontactados', 'recontactados'),
          paso('Videollamadas hechas', 'videollamadas'),
          paso('Ofertas enviadas', 'ofertas'),
          paso('Clientes', 'clientes'),
        ]
      : [
          paso('Webs analizadas', 'analizadas'),
          paso('Emails enviados', 'emails'),
          paso('Respondieron', 'respondieron'),
          paso('Interesados', 'interesados'),
          paso('Web enseñada', 'ensenada'),
          paso('Clientes', 'clientes'),
        ]
  const lado =
    p === 'sin_web'
      ? [
          { k: 'No interesados', v: ahora.no_interesados ?? 0 },
          { k: 'Perdidos', v: ahora.perdidos ?? 0 },
          { k: 'No vino', v: ahora.no_vino ?? 0 },
          { k: 'En pausa', v: ahora.en_pausa ?? 0 },
        ]
      : [
          { k: 'No interesados', v: ahora.no_interesados ?? 0 },
          { k: 'Descartados', v: ahora.descartados ?? 0 },
          { k: 'Sin email', v: ahora.sin_email ?? 0 },
          { k: 'En pausa', v: 0 },
        ]
  const porMotivo = new Map(motivos.map((m) => [m.motivo, Number(m.n)]))
  const porCanal = new Map(canales.map((c) => [c.canal, Number(c.n)]))
  return {
    pasos,
    lado,
    motivos: MOTIVOS_NO.map(([k, etiqueta]) => ({ k: etiqueta, n: porMotivo.get(k) ?? 0, peligro: k === 'no_contactar' })).filter((m) => m.n > 0),
    canales: [
      ['llamada', 'Llamada'],
      ['whatsapp', 'WhatsApp'],
      ['videollamada', 'Videollamada'],
      ['email', 'Email'],
    ].map(([k, etiqueta]) => ({ k: etiqueta, n: porCanal.get(k) ?? 0 })),
    vacio: pasos.every((x) => x.n === 0) && lado.every((x) => x.v === 0),
  }
}

/** Nombre del mes en español: «diciembre 2026». */
export function nombreMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  return new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(a, m - 1, 15)))
    .replace(' de ', ' ')
}

export function mesDe(fecha = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit' }).format(fecha)
}

export function moverMes(mes: string, n: number): string {
  const [a, m] = mes.split('-').map(Number)
  const d = new Date(Date.UTC(a, m - 1 + n, 15))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}
