/**
 * La investigación previa de un lead: quién manda, si de verdad no tiene web y
 * a qué se dedica.
 *
 * No vive en la base: la escriben agentes en `data/fichas/<lead_key>.json`
 * (la base es solo SELECT y el esquema no se toca). La app la lee del disco,
 * igual que `api/fotos` encuentra `data/fotos/`.
 *
 * 🔴 Esos JSON vienen de internet (reseñas, BORME, Facebook…), así que se
 *    tratan como datos sin confiar: todo se normaliza aquí, una sola vez, y
 *    solo pasan enlaces `http(s)`. Un `javascript:` en `web.urls` sería un
 *    enlace clicable en la ficha.
 *
 * Este módulo no hace E/S: lo importan también componentes de cliente. La
 * lectura del disco está en `investigacion-disco.ts`.
 */

export type Confianza = 'alta' | 'media' | 'baja'

/** `si` es lo que importa: Google dice «sin web» y no es verdad. */
export type TieneWeb = 'no' | 'solo_redes' | 'si'

/** Cómo está la web de un lead CON web (`ENCARGO-CON-WEB.md`, 25/11/2026). */
export type CalidadWeb = 'rota' | 'mala' | 'mejorable' | 'buena'

export type EvaluacionWeb = {
  url: string | null
  calidad: CalidadWeb | null
  carga: boolean | null
  https: boolean | null
  movil: boolean | null
  anio: number | null
  problemas: string[]
  /** Qué le ofrecería Ysst, en una línea. */
  pitch: string | null
}

export type Investigacion = {
  dueno: {
    nombre: string | null
    cargo: string | null
    fuente: string | null
    confianza: Confianza | null
  }
  otrosNombres: { nombre: string; contexto: string | null }[]
  web: { tiene: TieneWeb | null; urls: string[] }
  seDedicaA: string[]
  formaJuridica: string | null
  cif: string | null
  notaLlamada: string | null
  /** Avisos cortos para antes de marcar («una reseña dice que el teléfono está
   *  mal»). Se pintan con ⚠️ en la ficha. Los primeros JSON no lo traen. */
  avisos: string[]
  template: string | null
  /** Solo en los leads con web; null en los demás. */
  evaluacionWeb: EvaluacionWeb | null
  notas: string | null
  /** Enlaces y citas («reseña de María G.»): solo los `http(s)` se pintan como enlace. */
  fuentes: string[]
  fecha: string | null
}

/** Lo justo para una fila de la lista. */
export type ResumenInvestigacion = {
  dueno: string | null
  confianza: Confianza | null
  tieneWeb: TieneWeb | null
  seDedicaA: string[]
  calidadWeb: CalidadWeb | null
}

const texto = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : null

const textos = (v: unknown): string[] =>
  Array.isArray(v) ? v.map(texto).filter((t): t is string => t !== null) : []

const objeto = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

export const esEnlace = (v: string) => /^https?:\/\//i.test(v)

function confianza(v: unknown): Confianza | null {
  const t = texto(v)?.toLowerCase()
  return t === 'alta' || t === 'media' || t === 'baja' ? t : null
}

function tieneWeb(v: unknown): TieneWeb | null {
  const t = texto(v)?.toLowerCase().replace(/[\s-]+/g, '_')
  if (t === 'no' || t === 'si' || t === 'solo_redes') return t
  if (t === 'sí') return 'si'
  return null
}

const booleano = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null)

function calidadWeb(v: unknown): CalidadWeb | null {
  const t = texto(v)?.toLowerCase()
  return t === 'rota' || t === 'mala' || t === 'mejorable' || t === 'buena' ? t : null
}

function evaluacionWeb(v: unknown): EvaluacionWeb | null {
  const e = objeto(v)
  if (Object.keys(e).length === 0) return null
  const url = texto(e.url)
  const anio = typeof e.anio === 'number' && e.anio > 1990 && e.anio < 2100 ? Math.trunc(e.anio) : null
  return {
    url: url && esEnlace(url) ? url : null,
    calidad: calidadWeb(e.calidad),
    carga: booleano(e.carga),
    https: booleano(e.https),
    movil: booleano(e.movil),
    anio,
    problemas: textos(e.problemas),
    pitch: texto(e.pitch),
  }
}

/** De lo que haya en el JSON a la forma de la app. Sin E/S: es lo que se prueba. */
export function normalizarInvestigacion(crudo: unknown): Investigacion | null {
  const o = objeto(crudo)
  if (Object.keys(o).length === 0) return null

  const d = objeto(o.posible_dueno)
  const w = objeto(o.web)

  return {
    dueno: {
      nombre: texto(d.nombre),
      cargo: texto(d.cargo),
      fuente: texto(d.fuente),
      confianza: confianza(d.confianza),
    },
    otrosNombres: (Array.isArray(o.otros_nombres) ? o.otros_nombres : [])
      .map((x) => {
        const n = objeto(x)
        const nombre = texto(n.nombre)
        return nombre ? { nombre, contexto: texto(n.contexto) } : null
      })
      .filter((x): x is { nombre: string; contexto: string | null } => x !== null),
    web: { tiene: tieneWeb(w.tiene), urls: textos(w.urls).filter(esEnlace) },
    seDedicaA: textos(o.se_dedica_a),
    formaJuridica: texto(o.forma_juridica),
    cif: texto(o.cif),
    notaLlamada: texto(o.nota_llamada),
    avisos: textos(o.avisos),
    template: texto(o.template_sugerido),
    evaluacionWeb: evaluacionWeb(o.evaluacion_web),
    notas: texto(o.notas),
    fuentes: textos(o.fuentes),
    fecha: texto(o.fecha),
  }
}

export function resumir(inv: Investigacion): ResumenInvestigacion {
  return {
    dueno: inv.dueno.nombre,
    confianza: inv.dueno.confianza,
    tieneWeb: inv.web.tiene,
    seDedicaA: inv.seDedicaA,
    calidadWeb: inv.evaluacionWeb?.calidad ?? null,
  }
}
