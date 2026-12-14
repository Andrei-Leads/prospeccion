/**
 * Comprueba los teléfonos de los leads en la Lista Robinson (canal llamadas)
 * y guarda cada resultado en `robinson_consultas`. Lo lanza Ysst en su PC.
 * Proceso completo: docs/robinson.md.
 *
 * Uso, desde la raíz del repo:
 *   node --env-file=.env.local scripts/robinson.ts                     (ensayo: solo cuenta, no consulta)
 *   node --env-file=.env.local scripts/robinson.ts --aplicar           (consulta los que nunca se miraron)
 *   node --env-file=.env.local scripts/robinson.ts --renovar 500 --aplicar
 *        (además, vuelve a mirar hasta 500 caducados, los primeros que tocaría llamar)
 *
 * Variables (.env.local): ROBINSON_API_KEY, ROBINSON_API_SECRET y la URL de
 * Supabase (SUPABASE_DB_URL_SESSION, SUPABASE_DB_URL_TRANSACTION o POSTGRES_URL).
 *
 * Qué consulta:
 *   · «Nuevos»: leads con teléfono que nunca se consultaron con su teléfono
 *     actual (la primera vez, todos; después, lo recién scrapeado).
 *   · Con --renovar N: además, hasta N cuya última consulta tiene más de 30
 *     días, sin los descartados ni los «no llamar», con los compromisos
 *     (próxima fecha) primero y después por puntuación.
 *
 * Cuidados:
 *   · A Adigital solo viaja el hash del teléfono (robinson.mjs).
 *   · Cupo: la tarifa bonificada da 30.000 consultas al año. El script cuenta
 *     las de los últimos 365 días y se niega a pasarse (cambia el tope con
 *     ROBINSON_CUPO_ANUAL si cambias de tarifa).
 *   · Va en tandas de 60 y guarda cada tanda al recibirla: si se corta, se
 *     vuelve a lanzar y sigue por donde iba.
 *   · No toca `leads` (intocables): solo inserta en `robinson_consultas`.
 */
import pg from 'pg'
import { SUPABASE_CA } from '../src/lib/supabase-ca.ts'
import { consultarRobinson } from '../.claude/skills/analizar-web/robinson.mjs'

const args = process.argv.slice(2)
const APLICAR = args.includes('--aplicar')
const iRenovar = args.indexOf('--renovar')
const RENOVAR = iRenovar >= 0 ? Number(args[iRenovar + 1]) : 0
if (iRenovar >= 0 && !(Number.isInteger(RENOVAR) && RENOVAR > 0)) {
  console.error('--renovar necesita un número, p. ej. --renovar 500')
  process.exit(2)
}
const CUPO = Number(process.env.ROBINSON_CUPO_ANUAL ?? 30000)
const TANDA = 60

const cruda = process.env.SUPABASE_DB_URL_SESSION || process.env.SUPABASE_DB_URL_TRANSACTION || process.env.POSTGRES_URL
if (!cruda) {
  console.error('Falta la URL de Supabase en .env.local (SUPABASE_DB_URL_SESSION o SUPABASE_DB_URL_TRANSACTION).')
  process.exit(2)
}
const url = new URL(cruda)
url.search = '' // como en src/lib/db.ts: que `sslmode` de la URL no pise la CA de Supabase
const db = new pg.Client({ connectionString: url.toString(), ssl: { ca: SUPABASE_CA, rejectUnauthorized: true } })

type Pendiente = { lead_key: string; valor: string; motivo: 'nuevo' | 'renovar' }

// El valor que se consulta y se guarda: «+» + phone_normalizado («34612345678»).
const VALOR = `'+' || l.phone_normalizado`
const CON_TELEFONO = `l.phone_normalizado ~ '^[0-9]{9,15}$'`

async function main() {
  await db.connect()

  const [{ usadas }] = (
    await db.query<{ usadas: string }>(
      `SELECT count(*) AS usadas FROM robinson_consultas WHERE consultado_at > now() - interval '365 days'`,
    )
  ).rows
  const quedan = CUPO - Number(usadas)

  const nuevos = (
    await db.query<Pendiente>(
      `SELECT l.lead_key, ${VALOR} AS valor, 'nuevo' AS motivo
         FROM leads l
        WHERE ${CON_TELEFONO}
          AND NOT EXISTS (SELECT 1 FROM robinson_consultas r
                           WHERE r.lead_key = l.lead_key AND r.canal = 'telefono' AND r.valor = ${VALOR})
        ORDER BY l.lead_key`,
    )
  ).rows

  const renovar = RENOVAR
    ? (
        await db.query<Pendiente>(
          `SELECT l.lead_key, ${VALOR} AS valor, 'renovar' AS motivo
             FROM leads l
             JOIN robinson_estado r ON r.lead_key = l.lead_key
             JOIN lead_estado e ON e.lead_key = l.lead_key
            WHERE ${CON_TELEFONO}
              AND NOT r.vigente
              AND r.consultado_at <= now() - interval '30 days'
              AND NOT COALESCE(l.no_llamar, false)
              AND NOT EXISTS (SELECT 1 FROM public.robinson_consultas c WHERE c.lead_key = l.lead_key AND c.figura)
              AND e.etapa NOT IN ('descartado', 'no_llamar')
            ORDER BY (e.proxima IS NOT NULL) DESC, e.proxima, l.puntuacion DESC NULLS LAST, l.lead_key
            LIMIT $1`,
          [RENOVAR],
        )
      ).rows
    : []

  const sinTelefono = (
    await db.query<{ n: string }>(`SELECT count(*) AS n FROM leads l WHERE NOT (${CON_TELEFONO}) OR l.phone_normalizado IS NULL`)
  ).rows[0].n

  const pendientes = [...nuevos, ...renovar]
  console.log(`Nuevos sin consultar:   ${nuevos.length}`)
  if (RENOVAR) console.log(`Caducados a renovar:    ${renovar.length} (pedidos ${RENOVAR})`)
  console.log(`Sin teléfono válido:    ${sinTelefono} (no se consultan; no se pueden llamar)`)
  console.log(`Cupo anual:             ${usadas} usadas de ${CUPO} en 365 días; quedan ${quedan}`)

  if (pendientes.length === 0) {
    console.log('\nNada que consultar.')
    return
  }
  if (pendientes.length > quedan) {
    console.error(`\n✋ ${pendientes.length} consultas superan el cupo que queda (${quedan}). No se consulta nada.`)
    process.exitCode = 1
    return
  }
  if (!APLICAR) {
    console.log(`\nEnsayo: se harían ${pendientes.length} consultas. Repite con --aplicar para hacerlas.`)
    return
  }

  const key = process.env.ROBINSON_API_KEY
  const secret = process.env.ROBINSON_API_SECRET
  let hechas = 0
  let figuran = 0
  for (let i = 0; i < pendientes.length; i += TANDA) {
    const tanda = pendientes.slice(i, i + TANDA)
    // Un mismo teléfono puede estar en dos leads: se consulta una vez.
    const valores = [...new Set(tanda.map((p) => p.valor))]
    let resultados: Awaited<ReturnType<typeof consultarRobinson>>
    try {
      resultados = await consultarRobinson('telefono', valores, { key, secret })
    } catch (e) {
      const d = (e as { detalle?: unknown }).detalle ?? String(e)
      console.error(`\n❌ Robinson falló en la tanda ${i / TANDA + 1}: ${JSON.stringify(d)}`)
      console.error(`Guardadas ${hechas}. Vuelve a lanzar el mismo comando para seguir.`)
      process.exitCode = 1
      return
    }
    const porValor = new Map(resultados.map((r) => [r.valor, r]))
    const filas = tanda.map((p) => {
      const r = porValor.get(p.valor)!
      return [p.lead_key, p.valor, r.figura, JSON.stringify(r.sectores), r.prueba, r.fecha]
    })
    await db.query(
      `INSERT INTO robinson_consultas (lead_key, canal, valor, figura, sectores, prueba, consultado_at)
       SELECT x.lead_key, 'telefono', x.valor, x.figura, x.sectores::jsonb, x.prueba, x.fecha::timestamptz
         FROM jsonb_to_recordset($1::jsonb)
           AS x(lead_key text, valor text, figura boolean, sectores text, prueba text, fecha text)`,
      [
        JSON.stringify(
          filas.map(([lead_key, valor, figura, sectores, prueba, fecha]) => ({ lead_key, valor, figura, sectores, prueba, fecha })),
        ),
      ],
    )
    hechas += tanda.length
    figuran += filas.filter((f) => f[2]).length
    process.stdout.write(`\r${hechas}/${pendientes.length} consultados · ${figuran} en Robinson`)
    await new Promise((r) => setTimeout(r, 500))
  }
  console.log(`\n\n✅ Hecho: ${hechas} consultados, ${figuran} figuran en Robinson (ya no salen en la app).`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => db.end())
