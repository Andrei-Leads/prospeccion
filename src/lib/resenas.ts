/**
 * Las reseñas son el guion de la llamada.
 *
 * `leads.user_reviews` es un array JSONB con las 6-8 reseñas que Google
 * destaca, no todas. Cada objeto trae los dos juegos de claves a la vez (las
 * de gosom en mayúscula y las crudas de Google en minúscula), así que se puede
 * leer cualquiera de los dos; aquí se lee el que está siempre relleno y se cae
 * al otro por si acaso.
 *
 * ⚡ `reply_text_original` es el hallazgo que importa: es la respuesta del
 * dueño a esa reseña. Un dueño que contesta a sus reseñas ya se preocupa por
 * su presencia online, y ese es el lead más fácil de convencer. No estaba en
 * ninguna pantalla anterior.
 */

export type ResenaCruda = {
  Name?: string | null
  Rating?: number | null
  Description?: string | null
  When?: string | null
  ProfilePicture?: string | null
  review_id?: string | null
  author_url?: string | null
  text_original?: string | null
  rating_float?: number | null
  published_at?: string | null
  reply_text_original?: string | null
}

export type Resena = {
  id: string
  autor: string
  avatar: string | null
  nota: number | null
  texto: string
  cuando: string | null
  enlaceAutor: string | null
  /** Respuesta del dueño, si contestó. */
  respuesta: string | null
}

export type Resenas = {
  lista: Resena[]
  /** El dueño ha contestado al menos una reseña: señal de venta. */
  respondeResenas: boolean
  nRespondidas: number
}

const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

export function normalizarResenas(userReviews: unknown): Resenas {
  if (!Array.isArray(userReviews)) return { lista: [], respondeResenas: false, nRespondidas: 0 }

  const lista: Resena[] = []

  for (const [i, cruda] of (userReviews as ResenaCruda[]).entries()) {
    if (!cruda || typeof cruda !== 'object') continue

    const cuerpo = texto(cruda.Description) || texto(cruda.text_original)
    const respuesta = texto(cruda.reply_text_original)

    // Una reseña sin texto ni respuesta no aporta nada al guion de la llamada:
    // su nota ya está contada en la media del negocio.
    if (!cuerpo && !respuesta) continue

    const nota = typeof cruda.Rating === 'number' ? cruda.Rating
               : typeof cruda.rating_float === 'number' ? cruda.rating_float
               : null

    lista.push({
      id: texto(cruda.review_id) || `resena-${i}`,
      autor: texto(cruda.Name) || 'Anónimo',
      avatar: texto(cruda.ProfilePicture) || null,
      nota,
      texto: cuerpo,
      cuando: texto(cruda.When) || null,
      enlaceAutor: texto(cruda.author_url) || null,
      respuesta: respuesta || null,
    })
  }

  const nRespondidas = lista.filter((r) => r.respuesta).length

  return { lista, respondeResenas: nRespondidas > 0, nRespondidas }
}
