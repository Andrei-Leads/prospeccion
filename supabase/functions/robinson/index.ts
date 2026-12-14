// Edge Function «robinson» (14/12/2026): consulta en la Lista Robinson los
// teléfonos de los leads que nunca se consultaron con su teléfono actual y
// guarda cada resultado en `robinson_consultas`. Es la versión «en la nube» de
// `scripts/robinson.ts` (misma selección, mismo hash, mismo tope de cupo), para
// lanzarla desde una sesión de Claude sin el PC. Ver docs/robinson.md.
//
// POST {"ensayo": true}            → solo cuenta.
// POST {"limite": 1200}            → consulta hasta 1200 (tandas de 60).
// POST {"renovar": 300, ...}       → además, hasta 300 caducados.
// Idempotente: lanzarla dos veces no gasta cupo (solo coge lo no consultado).
//
// Secretos (Supabase → Edge Functions → Secrets): ROBINSON_API_KEY,
// ROBINSON_API_SECRET; opcional ROBINSON_CUPO_ANUAL (30000).
// SUPABASE_DB_URL la pone Supabase.
import postgres from 'npm:postgres@3.4.5'
import { createHash, createHmac } from 'node:crypto'

const API = 'https://api.listarobinson.es/v1/api/'
const REGION = 'eu-west-1'
const SERVICIO = 'execute-api'
const TANDA = 60

const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex')
const hmac = (k: string | Uint8Array, s: string) => createHmac('sha256', k).update(s, 'utf8').digest()

// Igual que robinson.mjs (cliente oficial adigital-org/slr-client): canal 04 = llamadas.
const normalizarTelefono = (v: string) => {
  const n = v.replace(/[^0-9]/g, '')
  if (v.trim()[0] === '+') return '00' + n
  if (n.startsWith('00')) return n
  return '0034' + n
}
const hashTelefono = (v: string) => sha256('04' + normalizarTelefono(v))

let ultimaCanonica = ''
function firmar(url: string, cuerpo: string, key: string, secret: string) {
  const u = new URL(url)
  const fecha = new Date().toISOString().replace(/[-:]/g, '').substring(0, 15) + 'Z'
  const dia = fecha.substring(0, 8)
  const ambito = [dia, REGION, SERVICIO, 'aws4_request'].join('/')
  const query =
    'X-Amz-Algorithm=AWS4-HMAC-SHA256' +
    '&X-Amz-Credential=' + encodeURIComponent(key + '/' + ambito) +
    '&X-Amz-Date=' + fecha +
    '&X-Amz-SignedHeaders=host'
  const canonica = ['POST', u.pathname, query, `host:${u.host}\n`, 'host', sha256(cuerpo)].join('\n')
  ultimaCanonica = canonica
  const aFirmar = ['AWS4-HMAC-SHA256', fecha, ambito, sha256(canonica)].join('\n')
  let k: Uint8Array = hmac('AWS4' + secret, dia)
  k = hmac(k, REGION)
  k = hmac(k, SERVICIO)
  k = hmac(k, 'aws4_request')
  const firma = createHmac('sha256', k).update(aFirmar, 'utf8').digest('hex')
  return url + '?' + query + '&X-Amz-Signature=' + firma
}

async function consultar(valores: string[], key: string, secret: string) {
  const porHash = Object.fromEntries(valores.map((v) => [hashTelefono(v), v]))
  const cuerpo = Object.keys(porHash).join(',')
  let res: Response | undefined
  let texto = ''
  for (let intento = 1; intento <= 3; intento++) {
    res = await fetch(firmar(API + 'user', cuerpo, key, secret), { method: 'POST', body: cuerpo })
    texto = await res.text()
    if (res.ok || ![429, 500, 502, 503].includes(res.status)) break
    await new Promise((r) => setTimeout(r, 10000))
  }
  if (!res!.ok) throw new Error(`api ${res!.status}: ${texto.slice(0, 1500)} || nuestra canónica: ${ultimaCanonica}`)
  const datos = JSON.parse(texto)
  const fecha = new Date().toISOString()
  return new Map(
    Object.entries(porHash).map(([hash, valor]) => [
      valor,
      { figura: Boolean(datos[hash]?.found), sectores: datos[hash]?.sectors ?? [], prueba: datos[hash]?.signature ?? null, fecha },
    ]),
  )
}

const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo, null, 2), { status, headers: { 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'usa POST' }, 405)
  const p = await req.json().catch(() => ({}))
  const ensayo = p.ensayo === true
  const limite = Math.min(Math.max(Number(p.limite ?? 1200) || 0, 0), 3000)
  const renovar = Math.min(Math.max(Number(p.renovar ?? 0) || 0, 0), 3000)
  const key = Deno.env.get('ROBINSON_API_KEY')?.trim()
  const secret = Deno.env.get('ROBINSON_API_SECRET')?.trim()
  const cupo = Number(Deno.env.get('ROBINSON_CUPO_ANUAL') ?? 30000)

  const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 1 })
  try {
    const [{ usadas }] = await sql`
      SELECT count(*)::int AS usadas FROM public.robinson_consultas
       WHERE consultado_at > now() - interval '365 days'`
    const nuevos = await sql`
      SELECT l.lead_key, '+' || l.phone_normalizado AS valor
        FROM public.leads l
       WHERE l.phone_normalizado ~ '^[0-9]{9,15}$'
         AND NOT EXISTS (SELECT 1 FROM public.robinson_consultas r
                          WHERE r.lead_key = l.lead_key AND r.canal = 'telefono'
                            AND r.valor = '+' || l.phone_normalizado)
       ORDER BY l.lead_key`
    const caducados = renovar
      ? await sql`
          SELECT l.lead_key, '+' || l.phone_normalizado AS valor
            FROM public.leads l
            JOIN public.robinson_estado r ON r.lead_key = l.lead_key
            JOIN public.lead_estado e ON e.lead_key = l.lead_key
           WHERE l.phone_normalizado ~ '^[0-9]{9,15}$'
             AND NOT r.vigente AND r.consultado_at <= now() - interval '30 days'
             AND NOT COALESCE(l.no_llamar, false)
             AND NOT EXISTS (SELECT 1 FROM public.robinson_consultas c WHERE c.lead_key = l.lead_key AND c.figura)
             AND e.etapa NOT IN ('descartado', 'no_llamar')
           ORDER BY (e.proxima IS NOT NULL) DESC, e.proxima, l.puntuacion DESC NULLS LAST, l.lead_key
           LIMIT ${renovar}`
      : []
    const todos = [...nuevos, ...caducados]
    const resumen = { nuevos_sin_consultar: nuevos.length, caducados_a_renovar: caducados.length, cupo, usadas_365_dias: usadas }

    if (ensayo || todos.length === 0) return json({ ...resumen, ensayo: true })
    const lote = todos.slice(0, limite)
    if (lote.length > cupo - usadas) return json({ ...resumen, error: 'supera el cupo anual; no se consulta nada' }, 409)
    if (!key || !secret) return json({ ...resumen, error: 'faltan ROBINSON_API_KEY / ROBINSON_API_SECRET en los secretos de Edge Functions' }, 500)

    let consultados = 0
    let figuran = 0
    for (let i = 0; i < lote.length; i += TANDA) {
      const tanda = lote.slice(i, i + TANDA)
      let res
      try {
        res = await consultar([...new Set(tanda.map((t) => t.valor as string))], key, secret)
      } catch (e) {
        return json({ ...resumen, consultados, figuran, error: String(e), nota: 'lo guardado se queda; relanza para seguir' }, 502)
      }
      const filas = tanda.map((t) => {
        const r = res.get(t.valor)!
        return { lead_key: t.lead_key, canal: 'telefono', valor: t.valor, figura: r.figura, sectores: JSON.stringify(r.sectores), prueba: r.prueba, consultado_at: r.fecha }
      })
      await sql`
        INSERT INTO public.robinson_consultas (lead_key, canal, valor, figura, sectores, prueba, consultado_at)
        SELECT x.lead_key, x.canal, x.valor, x.figura, x.sectores::jsonb, x.prueba, x.consultado_at::timestamptz
          FROM jsonb_to_recordset(${sql.json(filas)}::jsonb)
            AS x(lead_key text, canal text, valor text, figura boolean, sectores text, prueba text, consultado_at text)`
      consultados += tanda.length
      figuran += filas.filter((f) => f.figura).length
    }
    return json({ ...resumen, consultados, figuran, quedan: todos.length - consultados })
  } finally {
    await sql.end()
  }
})
