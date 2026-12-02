/**
 * Copia los datos del Postgres local (docker) + `data/` a Supabase.
 *
 * Uso, desde `web/`:
 *   node --env-file=.env.local scripts/copiar-a-supabase.ts            (ensayo: copia y DESHACE)
 *   node --env-file=.env.local scripts/copiar-a-supabase.ts --aplicar  (copia de verdad)
 *
 * Origen: variables PG* (base local). Destino: SUPABASE_DB_URL_SESSION.
 *
 * Qué hace, todo en UNA transacción en Supabase (si algo falla, no queda nada):
 *   · nichos, categorias_objetivo, categoria_nicho, leads, interacciones.
 *   · leads SIN imágenes: `images`/`thumbnail` no se copian; se guarda
 *     `n_fotos` con la misma regla que la app (`clasificarFotos`).
 *   · Reseñas recortadas a lo que la app usa: Name, Rating, Description
 *     (o text_original si falta), When, reply_text_original. Sin fotos de
 *     perfil, sin URLs de autor, sin duplicados.
 *   · data/fichas, data/metricas-web y data/webs-mejorables → tablas jsonb
 *     (solo los JSON; las capturas y fotos se quedan en local).
 *   · Al final compara recuentos origen/destino y la etapa de cada lead.
 *
 * 🔴 USO ÚNICO. Se usó el 01/12/2026 para la carga inicial. Desde ese día
 *    Supabase es la base buena (la app local también escribe ahí) y el
 *    Postgres local es una copia congelada. El script se niega a escribir si
 *    Supabase ya tiene leads, sin excepciones: volver a copiar borraría los
 *    toques hechos en la nube. Para subir fichas o métricas nuevas hace falta
 *    otro script que solo inserte/actualice esas tablas.
 */
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import pg from 'pg'
import { clasificarFotos } from '../src/lib/fotos.ts'

const APLICAR = process.argv.includes('--aplicar')
const DATA = path.resolve(process.cwd(), '..', 'data')

if (!process.env.SUPABASE_DB_URL_SESSION) throw new Error('Falta SUPABASE_DB_URL_SESSION en .env.local')

// Fechas y horas como texto tal cual: si pasaran por `Date` de JS se
// perderían los microsegundos y podría colarse la zona horaria.
const TIPOS_TEXTO = new Set([1082, 1114, 1184]) // date, timestamp, timestamptz
const tiposCrudos = {
  getTypeParser: ((oid: number, formato?: 'text' | 'binary') =>
    TIPOS_TEXTO.has(oid) ? (v: string) => v : pg.types.getTypeParser(oid, formato)) as typeof pg.types.getTypeParser,
}

const origen = new pg.Client({
  types: tiposCrudos,
  host: process.env.PGHOST ?? 'localhost',
  port: Number(process.env.PGPORT ?? 5432),
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,
  database: process.env.PGDATABASE,
})
const destino = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL_SESSION })

type Fila = Record<string, unknown>

const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

function recortarResenas(v: unknown): unknown {
  if (!Array.isArray(v)) return v ?? null
  return v
    .filter((r) => r && typeof r === 'object')
    .map((r: Fila) => {
      const o: Fila = {}
      const nombre = texto(r.Name)
      const cuerpo = texto(r.Description) || texto(r.text_original)
      const nota = typeof r.Rating === 'number' ? r.Rating : typeof r.rating_float === 'number' ? r.rating_float : null
      const cuando = texto(r.When)
      const respuesta = texto(r.reply_text_original)
      if (nombre) o.Name = nombre
      if (nota !== null) o.Rating = nota
      if (cuerpo) o.Description = cuerpo
      if (cuando) o.When = cuando
      if (respuesta) o.reply_text_original = respuesta
      return o
    })
}

/** INSERT por lotes. Los jsonb van como texto JSON. */
async function insertar(tabla: string, columnas: string[], filas: unknown[][], lote = 300) {
  for (let i = 0; i < filas.length; i += lote) {
    const trozo = filas.slice(i, i + lote)
    const valores: unknown[] = []
    const tuplas = trozo.map((f, j) => {
      valores.push(...f)
      return `(${columnas.map((_, k) => `$${j * columnas.length + k + 1}`).join(',')})`
    })
    await destino.query(`INSERT INTO ${tabla} (${columnas.join(',')}) VALUES ${tuplas.join(',')}`, valores)
  }
}

const json = (v: unknown) => (v === null || v === undefined ? null : JSON.stringify(v))

async function copiarTabla(tabla: string, columnas: string[], transformar?: (f: Fila) => Fila) {
  const { rows } = await origen.query(`SELECT * FROM ${tabla}`)
  const filas = rows.map((r: Fila) => {
    const f = transformar ? transformar(r) : r
    return columnas.map((c) => f[c])
  })
  await insertar(tabla, columnas, filas)
  return rows.length
}

async function leerCarpeta(carpeta: string, leadsValidos: Set<string>) {
  const archivos = (await readdir(path.join(DATA, carpeta))).filter((a) => a.endsWith('.json'))
  const ok: [string, string][] = []
  const malos: string[] = []
  const huerfanos: string[] = []
  for (const a of archivos) {
    const leadKey = a.slice(0, -'.json'.length)
    try {
      const datos = JSON.parse(await readFile(path.join(DATA, carpeta, a), 'utf8'))
      if (!leadsValidos.has(leadKey)) huerfanos.push(leadKey)
      else ok.push([leadKey, JSON.stringify(datos)])
    } catch {
      malos.push(a)
    }
  }
  return { archivos: archivos.length, ok, malos, huerfanos }
}

async function contar(c: pg.Client, sql: string): Promise<number> {
  return Number((await c.query(sql)).rows[0].n)
}

async function main() {
  await origen.connect()
  await destino.connect()

  const yaHay = await contar(destino, 'SELECT count(*) n FROM leads')
  if (yaHay > 0) {
    throw new Error(`Supabase ya tiene ${yaHay} leads. Este script es de uso único (lee la cabecera).`)
  }

  await destino.query('BEGIN')

  const n: Record<string, number> = {}
  n.nichos = await copiarTabla('nichos', ['nicho', 'tabla', 'activo'])
  n.categorias_objetivo = await copiarTabla('categorias_objetivo', ['category'])
  n.categoria_nicho = await copiarTabla('categoria_nicho', ['category', 'nicho'])

  const colsLeads = [
    'lead_key', 'place_id', 'cid', 'title', 'category', 'address', 'complete_address', 'phone',
    'phone_normalizado', 'website', 'sin_web', 'review_count', 'review_rating', 'status', 'link',
    'latitude', 'longitude', 'source_query', 'first_seen_at', 'last_seen_at', 'estado', 'notas',
    'n_fotos', 'emails', 'open_hours', 'plus_code', 'owner', 'about', 'descriptions', 'user_reviews',
    'reviews_link', 'nicho', 'ciudad', 'ciudad_real', 'codigo_postal', 'provincia', 'no_llamar', 'puntuacion',
  ]
  n.leads = await copiarTabla('leads', colsLeads, (r) => ({
    ...r,
    n_fotos: clasificarFotos(r.images).nPropias,
    open_hours: json(r.open_hours),
    user_reviews: json(recortarResenas(r.user_reviews)),
  }))

  n.interacciones = await copiarTabla('interacciones',
    ['id', 'lead_key', 'fecha', 'canal', 'resultado', 'notas', 'proxima_accion', 'proxima_fecha', 'creado_at'])
  await destino.query(`SELECT setval('interacciones_id_seq', (SELECT coalesce(max(id), 1) FROM interacciones))`)

  const leadsValidos = new Set<string>(
    (await destino.query('SELECT lead_key FROM leads')).rows.map((r: Fila) => String(r.lead_key)))

  const avisos: string[] = []
  for (const [carpeta, tabla] of [['fichas', 'fichas'], ['metricas-web', 'metricas_web'], ['webs-mejorables', 'webs_mejorables']]) {
    const r = await leerCarpeta(carpeta, leadsValidos)
    await insertar(tabla, ['lead_key', 'datos'], r.ok)
    n[tabla] = r.ok.length
    if (r.malos.length) avisos.push(`${carpeta}: ${r.malos.length} JSON inválidos (${r.malos.slice(0, 3).join(', ')}…)`)
    if (r.huerfanos.length) avisos.push(`${carpeta}: ${r.huerfanos.length} sin lead en la base (${r.huerfanos.slice(0, 3).join(', ')}…)`)
    console.log(`${carpeta}: ${r.archivos} archivos → ${r.ok.length} copiados`)
  }

  // ── Comprobaciones ──
  const tablas = ['nichos', 'categorias_objetivo', 'categoria_nicho', 'leads', 'interacciones',
                  'lead_estado', 'leads_cualificados', 'cola_llamadas', 'webs_pendientes']
  let todoOk = true
  console.log('\nRecuentos (local → Supabase):')
  for (const t of tablas) {
    const a = await contar(origen, `SELECT count(*) n FROM ${t}`)
    const b = await contar(destino, `SELECT count(*) n FROM ${t}`)
    const ok = a === b
    todoOk &&= ok
    console.log(`  ${ok ? '✓' : '✗'} ${t.padEnd(20)} ${a} → ${b}`)
  }

  const etapas = async (c: pg.Client) =>
    new Map((await c.query('SELECT lead_key, etapa, n_intentos, proxima::text p FROM lead_estado')).rows
      .map((r: Fila) => [r.lead_key, `${r.etapa}|${r.n_intentos}|${r.p}`]))
  const ea = await etapas(origen)
  const eb = await etapas(destino)
  const distintas = [...ea].filter(([k, v]) => eb.get(k) !== v).length
  todoOk &&= distintas === 0
  console.log(`  ${distintas === 0 ? '✓' : '✗'} etapa/intentos/próximo toque distintos: ${distintas}`)

  // Los toques, campo a campo (fechas incluidas): huella de toda la tabla.
  const huella = `SELECT md5(string_agg(concat_ws('|', id, lead_key, fecha, canal, resultado, notas,
                    proxima_accion, proxima_fecha, creado_at), E'\\n' ORDER BY id)) h FROM interacciones`
  const ha = (await origen.query(huella)).rows[0].h
  const hb = (await destino.query(huella)).rows[0].h
  todoOk &&= ha === hb
  console.log(`  ${ha === hb ? '✓' : '✗'} interacciones idénticas campo a campo`)

  const tam = (await destino.query(`SELECT pg_size_pretty(sum(pg_total_relation_size(relid))) t FROM pg_stat_user_tables WHERE schemaname='public'`)).rows[0].t
  console.log(`\nTamaño en Supabase: ${tam}`)
  for (const a of avisos) console.log(`⚠️  ${a}`)

  if (APLICAR && todoOk) {
    await destino.query('COMMIT')
    console.log('\n✅ COPIA APLICADA.')
  } else {
    await destino.query('ROLLBACK')
    console.log(APLICAR ? '\n❌ Recuentos distintos: DESHECHO, no se ha guardado nada.' : '\nEnsayo: DESHECHO, no se ha guardado nada. Usa --aplicar para guardar.')
    if (APLICAR) process.exitCode = 1
  }
}

main()
  .catch(async (e) => {
    console.error('❌', e.message)
    await destino.query('ROLLBACK').catch(() => {})
    process.exitCode = 1
  })
  .finally(async () => {
    await origen.end().catch(() => {})
    await destino.end().catch(() => {})
  })
