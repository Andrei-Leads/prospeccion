/**
 * Las fotos, y por qué no son las fotos.
 *
 * `leads.images` NO es una galería del negocio. Google devuelve las PORTADAS
 * de sus álbumes: una imagen por pestaña, con títulos como "Todas", "Más
 * recientes", "Vídeos", "Interior", "Cuarto de baño", "Del propietario". Son
 * ~7 miniaturas, no un carrete.
 *
 * Y dos clases de esas portadas no enseñan el trabajo del profesional:
 *
 *   - Las panorámicas de Street View. Se reconocen por el HOST de la URL, no
 *     por el título: la pestaña puede llamarse cualquier cosa y seguir siendo
 *     la fachada vista desde la calle. Este fue un error medido — detectarlas
 *     por el título daba 161 leads afectados; por el host son 587.
 *   - Las pestañas "Vídeos" y "360".
 *
 * El número que importa es cuántas fotos PROPIAS quedan, porque es lo que
 * decide si al negocio se le puede montar una web decente. Media 2,6, máximo
 * 13, y 587 de 3.622 (16%) se quedan en cero — que sube al 31% entre los que
 * no tienen web, es decir, justo a los que se llama.
 *
 * ⚠️ Estas dos constantes están duplicadas en `app/crm.py:93-95` y en
 * `scripts/export_web_brief.py`. Si divergen, los contadores de esta app
 * dejarán de cuadrar con los del CRM y parecerá un fallo que no existe.
 */

/** Host desde el que Google sirve las panorámicas de calle. */
const HOST_STREET_VIEW = 'streetviewpixels'

const RE_FOTOS_INUTILES = /360|street.?view|^v[ií]deos?$/i

export type FotoCruda = { image?: string | null; title?: string | null }

export type Foto = {
  url: string
  titulo: string
  esStreetView: boolean
}

export type Fotos = {
  propias: Foto[]
  streetView: Foto[]
  /** Pestañas «Vídeos» y «360»: ni son fotos ni son la fachada. */
  descartadas: Foto[]
  /** Lo único que hay que enseñar en la ficha. */
  nPropias: number
  /** Portadas que devolvió Google, de todas las clases. */
  nTotal: number
}

export function clasificarFotos(images: unknown): Fotos {
  const propias: Foto[] = []
  const streetView: Foto[] = []
  const descartadas: Foto[] = []

  if (Array.isArray(images)) {
    for (const cruda of images as FotoCruda[]) {
      const url = typeof cruda?.image === 'string' ? cruda.image : ''
      if (!url) continue

      // El NBSP hay que quitarlo antes de comparar: Google mete espacios duros
      // en los títulos de pestaña y "Vídeos " no casaba con el ancla `$`.
      const titulo = (cruda.title ?? '').replace(/\u00a0/g, ' ').trim()
      const esPanoramica = url.includes(HOST_STREET_VIEW)
      const esInutil = RE_FOTOS_INUTILES.test(titulo)
      const esStreetView = esPanoramica || esInutil

      const foto = { url, titulo, esStreetView }
      // Las tres cestas son distintas a propósito. El pie del diseño dice que
      // «Vídeos» y «360» quedan descartadas: si se metieran en la fila de
      // Street View, la pantalla estaría contradiciendo su propio pie.
      if (esPanoramica) streetView.push(foto)
      else if (esInutil) descartadas.push(foto)
      else propias.push(foto)
    }
  }

  return {
    propias,
    streetView,
    descartadas,
    nPropias: propias.length,
    nTotal: propias.length + streetView.length + descartadas.length,
  }
}

/**
 * El aviso cuando no hay ni una foto propia. Literal, y a propósito: es la
 * frase que ya usa el CRM viejo y dice lo único que importa en ese momento,
 * que es que la promesa se va a quedar corta.
 */
export const AVISO_SIN_FOTOS =
  'Sin fotos propias. La web prefabricada le quedará mucho peor: tenlo en cuenta antes de prometerla.'

/**
 * Desde el 01/12/2026 la base no guarda imágenes ni sus URLs: solo
 * `leads.n_fotos` (calculado con `clasificarFotos` al copiar). Las fotos se
 * miran en la ficha de Google.
 */
export function fotosSoloNumero(n: number | null | undefined): Fotos {
  const nPropias = typeof n === 'number' && n > 0 ? n : 0
  return { propias: [], streetView: [], descartadas: [], nPropias, nTotal: nPropias }
}
