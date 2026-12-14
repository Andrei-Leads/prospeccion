/**
 * La ficha de un negocio: consulta y forma de los datos.
 *
 * Solo SELECT sobre `leads` (ver la cabecera de `db.ts`). `lead_estado` es una
 * vista derivada de `interacciones`, así que traer la etapa y los intentos
 * desde ahí tampoco escribe nada.
 */

import { consulta } from './db'
import { fotosSoloNumero, type Fotos } from './fotos'
import { normalizarResenas, type Resenas } from './resenas'
import { atributosDeGoogle } from './atributos'
import type { Horario } from './horario'
import { relativo } from './toques'

type FilaNegocio = {
  lead_key: string
  title: string | null
  category: string | null
  nicho: string | null
  phone: string | null
  phone_normalizado: string | null
  website: string | null
  sin_web: boolean | null
  no_llamar: boolean | null
  address: string | null
  ciudad: string | null
  ciudad_real: string | null
  codigo_postal: string | null
  provincia: string | null
  latitude: number | null
  longitude: number | null
  link: string | null
  reviews_link: string | null
  review_count: number | string | null
  review_rating: number | null
  n_fotos: number | null
  open_hours: Horario | null
  user_reviews: unknown
  puntuacion: number | null
  place_id: string | null
  cid: string | null
  plus_code: string | null
  about: string | null
  first_seen_at: Date | null
  last_seen_at: Date | null
  etapa: string | null
  n_intentos: number | string | null
  proxima: string | null
  proxima_accion: string | null
  ultimo_resultado: string | null
  vencido: boolean | null
  robinson_figura: boolean | null
  robinson_vigente: boolean | null
  robinson_at: Date | null
}

export type Negocio = {
  leadKey: string
  nombre: string
  categoria: string | null
  nicho: string | null
  telefono: string | null
  telefonoE164: string | null
  /** El teléfono falta en el 4% de la base: la ficha vale, la llamada no. */
  sePuedeLlamar: boolean
  web: string | null
  /** El dato que decide si la llamada sirve de algo. */
  tieneWeb: boolean
  noLlamar: boolean
  /**
   * Lista Robinson (13/12/2026), canal llamadas. `libre`: consulta de menos de
   * 30 días y no figura. `en_robinson`: figura, no se llama nunca (la ficha
   * quita el botón). `caducado`: no figuraba, pero la consulta tiene más de 30
   * días o era de otro teléfono; sale en las listas y la ficha avisa.
   * `sin_consultar`: no sale en las listas. Ver docs/robinson.md.
   */
  robinson: { estado: 'libre' | 'en_robinson' | 'caducado' | 'sin_consultar'; fecha: string | null }
  direccion: string | null
  ciudad: string | null
  ciudadBuscada: string | null
  codigoPostal: string | null
  provincia: string | null
  mapaUrl: string | null
  fichaGoogle: string | null
  enlaceResenas: string | null
  nResenas: number
  nota: number | null
  portada: string | null
  fotos: Fotos
  /** true en la app local (PC de Ysst); false en Vercel. Lo que necesita el PC (fotos, KDE Connect) solo va en local. */
  appLocal: boolean
  horario: Horario | null
  resenas: Resenas
  /** Distintivos parseados de `about` (TEXT con JSON dentro). */
  atributos: string[]
  puntuacion: number
  /** Nivel 4 del diseño: plegado, casi nunca se abre. */
  crudos: { k: string; v: string }[]
  crm: {
    etapa: string
    nIntentos: number
    proxima: string | null
    proximaAccion: string | null
    ultimoResultado: string | null
    vencido: boolean
  }
}

const SELECT_NEGOCIO = `
  SELECT l.lead_key, l.title, l.category, l.nicho,
         l.phone, l.phone_normalizado, l.website, l.sin_web, l.no_llamar,
         l.address, l.ciudad, l.ciudad_real, l.codigo_postal, l.provincia,
         l.latitude, l.longitude, l.link, l.reviews_link,
         l.review_count, l.review_rating,
         l.n_fotos, l.open_hours, l.user_reviews, l.puntuacion,
         l.place_id, l.cid, l.plus_code, l.about,
         l.first_seen_at, l.last_seen_at,
         e.etapa, e.n_intentos, e.proxima, e.proxima_accion,
         e.ultimo_resultado, e.vencido,
         (r.figura OR EXISTS (SELECT 1 FROM robinson_consultas c WHERE c.lead_key = l.lead_key AND c.figura)) AS robinson_figura, r.vigente AS robinson_vigente, r.consultado_at AS robinson_at
    FROM leads l
    LEFT JOIN lead_estado e USING (lead_key)
    LEFT JOIN robinson_estado r USING (lead_key)
`

const fechaCorta = new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeZone: 'Europe/Madrid' })

const numero = (v: number | string | null | undefined): number =>
  v == null ? 0 : typeof v === 'number' ? v : Number(v) || 0

const fecha = (d: Date | null): string =>
  d ? new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Madrid' }).format(d) : '—'

function aNegocio(f: FilaNegocio): Negocio {
  const ciudad = f.ciudad_real ?? f.ciudad ?? null

  return {
    leadKey: f.lead_key,
    nombre: f.title ?? 'Sin nombre',
    categoria: f.category,
    nicho: f.nicho,
    telefono: f.phone,
    telefonoE164: f.phone_normalizado,
    sePuedeLlamar: Boolean(f.phone),
    web: f.website,
    // `sin_web` lo calcula el ingest; si faltara, la web manda.
    tieneWeb: f.sin_web === null ? Boolean(f.website) : !f.sin_web,
    noLlamar: Boolean(f.no_llamar),
    robinson: {
      estado:
        f.robinson_figura == null
          ? 'sin_consultar'
          : f.robinson_figura
            ? 'en_robinson'
            : f.robinson_vigente
              ? 'libre'
              : 'caducado',
      fecha: f.robinson_at ? fechaCorta.format(f.robinson_at) : null,
    },
    direccion: f.address,
    ciudad,
    ciudadBuscada: f.ciudad,
    codigoPostal: f.codigo_postal,
    provincia: f.provincia,
    mapaUrl:
      f.latitude != null && f.longitude != null
        ? `https://www.google.com/maps/search/?api=1&query=${f.latitude},${f.longitude}`
        : f.link,
    fichaGoogle: f.link,
    enlaceResenas: f.reviews_link,
    nResenas: numero(f.review_count),
    nota: f.review_rating,
    // Sin imágenes en la nube (decisión 01/12/2026): solo el número.
    portada: null,
    fotos: fotosSoloNumero(f.n_fotos),
    appLocal: !process.env.VERCEL,
    horario: f.open_hours,
    resenas: normalizarResenas(f.user_reviews),
    atributos: atributosDeGoogle(f.about),
    puntuacion: numero(f.puntuacion),
    crudos: [
      { k: 'dirección', v: f.address ?? '—' },
      { k: 'código postal', v: f.codigo_postal ?? '—' },
      { k: 'provincia', v: f.provincia ?? '—' },
      { k: 'plus code', v: f.plus_code ?? '—' },
      { k: 'lat / lon', v: f.latitude != null && f.longitude != null ? `${f.latitude}, ${f.longitude}` : '—' },
      { k: 'place id', v: f.place_id ?? '—' },
      { k: 'cid', v: f.cid ?? '—' },
      { k: 'scrapeado', v: fecha(f.first_seen_at) },
      { k: 'revisado', v: fecha(f.last_seen_at) },
      { k: 'nicho (mío)', v: f.nicho ?? '—' },
      { k: 'ciudad buscada', v: f.ciudad ?? '—' },
      { k: 'lead_key', v: f.lead_key },
    ],
    crm: {
      etapa: f.etapa ?? 'nuevo',
      nIntentos: numero(f.n_intentos),
      proxima: f.proxima,
      proximaAccion: f.proxima_accion,
      ultimoResultado: f.ultimo_resultado,
      vencido: Boolean(f.vencido),
    },
  }
}

export async function getNegocio(leadKey: string): Promise<Negocio | null> {
  const filas = await consulta<FilaNegocio>(`${SELECT_NEGOCIO} WHERE l.lead_key = $1`, [leadKey])
  return filas[0] ? aNegocio(filas[0]) : null
}

/** Histórico de toques, para el panel de acción. */
export type Toque = {
  id: number
  /** Ya formateada ("12 ago"): cruza a un componente de cliente. */
  fecha: string
  /** «hoy», «ayer», «hace 3 días». Se calcula aquí para que el servidor y el
   *  cliente pinten lo mismo al hidratar. */
  relativo: string
  canal: string | null
  resultado: string | null
  notas: string | null
  proximaAccion: string | null
  proximaFecha: string | null
}

type FilaToque = {
  id: number
  fecha: Date | null
  canal: string | null
  resultado: string | null
  notas: string | null
  proximaAccion: string | null
  proximaFecha: Date | null
}

const diaMes = new Intl.DateTimeFormat('es-ES', {
  day: '2-digit', month: 'short', timeZone: 'Europe/Madrid',
})

// Igual que en resultados.ts: `toISOString()` daría el día anterior de
// madrugada, porque España va en UTC+2 en verano.
const isoMadrid = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' })

export async function getHistorico(leadKey: string): Promise<Toque[]> {
  const filas = await consulta<FilaToque>(
    `SELECT id, fecha, canal, resultado, notas,
            proxima_accion AS "proximaAccion", proxima_fecha AS "proximaFecha"
       FROM interacciones WHERE lead_key = $1 ORDER BY fecha DESC, id DESC`,
    [leadKey],
  )

  const hoy = isoMadrid.format(new Date())
  return filas.map((f) => ({
    id: f.id,
    fecha: f.fecha ? diaMes.format(f.fecha).replace('.', '') : '—',
    relativo: f.fecha ? relativo(isoMadrid.format(f.fecha), hoy) : '',
    canal: f.canal,
    resultado: f.resultado,
    notas: f.notas,
    proximaAccion: f.proximaAccion,
    proximaFecha: f.proximaFecha ? isoMadrid.format(f.proximaFecha) : null,
  }))
}
