/**
 * Los resultados de un toque, tal como los agrupa el diseño.
 *
 * Los códigos, los grupos y los días de cadencia son los mismos que
 * `app/crm.py:54` — la base de datos es la misma y `lead_estado` deriva la
 * etapa de estos códigos, así que inventarse uno nuevo dejaría al lead en un
 * estado que la vista no sabe interpretar.
 *
 * ⚠️ LO QUE SÍ CAMBIA respecto al CRM viejo son los atajos de teclado, y es a
 * propósito del diseño:
 *
 *   - Los cinco de arriba (los que se usan el 90% del tiempo) llevan 1-5.
 *   - Los del embudo llevan 6, 7, 8, 9 y 0.
 *   - De los descartes, solo «No interesado» lleva atajo (el 4, desde el
 *     22/10/2026, a petición de Ysst: es el «no» más frecuente y estaba
 *     escondido en «Otros»). Sigue pidiendo doble pulsación, como todos los
 *     de salida. «Pide info» pasó a «Otros» sin atajo.
 *
 * En `crm.py` las teclas 8, 9 y 0 eran «No le interesa», «Número erróneo» y
 * «NO LLAMAR»: tres pulsaciones destructivas a un dedo de distancia mientras
 * hablas por teléfono. Aquí se descartan solo con el ratón y con doble
 * confirmación. No se rompe ninguna costumbre porque todavía no se ha hecho
 * ninguna llamada.
 */

export type Resultado = {
  codigo: string
  etiqueta: string
  tipo: 'avance' | 'salida'
  /** Días de cadencia hasta el próximo toque. 0 = cierra el lead. */
  dias: number
  tecla: string | null
  grupo: 'Sin conversación' | 'Habló, no con el dueño' | 'Habló con el dueño' | 'Salida' | 'Embudo'
  /** Acción sugerida que se guarda si no se escribe otra. */
  accion: string | null
}

/**
 * Los botones de la ficha (01/12/2026, a petición de Ysst: el resto sobraban).
 * «NO LLAMAR» va sin tecla a propósito: es irreversible y solo con ratón y
 * doble pulsación, como antes. «🌐 Web mejorable» no es un resultado, es una
 * marca aparte (tabla `webs_mejorables`), y va al lado de estos botones.
 */
export const RAPIDOS: Resultado[] = [
  // Rediseño v2 (12/12/2026, lienzo «PanelLlamada»): «Contactado» se parte en
  // Filtro / Aplazado / Lo pensará (migración 0007 los ordena en `lead_estado`).
  // 16/12/2026 (Ysst): el botón «Aplazado» se llama «Contactado»; el código sigue siendo `aplazado`.
  { codigo: 'buzon',          etiqueta: 'Buzón',          tipo: 'avance', dias: 2, tecla: '1',  grupo: 'Sin conversación',       accion: 'Volver a llamar' },
  { codigo: 'no_contesta',    etiqueta: 'No contesta',    tipo: 'avance', dias: 2, tecla: '5',  grupo: 'Sin conversación',       accion: 'Volver a llamar' },
  { codigo: 'filtro',         etiqueta: 'Filtro',         tipo: 'avance', dias: 2, tecla: '6',  grupo: 'Habló, no con el dueño', accion: 'Volver a llamar' },
  { codigo: 'aplazado',       etiqueta: 'Contactado',     tipo: 'avance', dias: 7, tecla: '7',  grupo: 'Habló con el dueño',     accion: 'Volver a llamar' },
  { codigo: 'lo_pensara',     etiqueta: 'Lo pensará',     tipo: 'avance', dias: 3, tecla: '8',  grupo: 'Habló con el dueño',     accion: 'Volver a llamar' },
  { codigo: 'interesado',     etiqueta: 'Interesado',     tipo: 'avance', dias: 1, tecla: '3',  grupo: 'Habló con el dueño',     accion: 'Videollamada' },
  { codigo: 'no_interesado',  etiqueta: 'No interesado',  tipo: 'salida', dias: 0, tecla: '4',  grupo: 'Salida',                 accion: null },
  // «Núm. no existe» (4/12/2026): reutiliza `numero_erroneo` (rango -1 → descartado).
  { codigo: 'numero_erroneo', etiqueta: 'Núm. no existe', tipo: 'salida', dias: 0, tecla: null, grupo: 'Salida',                 accion: null },
  { codigo: 'no_llamar',      etiqueta: 'NO LLAMAR',      tipo: 'salida', dias: 0, tecla: null, grupo: 'Salida',                 accion: null },
]

/**
 * Ya no salen como botón, pero hay toques guardados con ellos (y `lead_estado`
 * los sigue interpretando): hacen falta para poner nombre al historial.
 */
const HISTORICOS: Resultado[] = [
  { codigo: 'contactado',          etiqueta: 'Contactado (antiguo)', tipo: 'avance', dias: 3, tecla: null, grupo: 'Habló con el dueño', accion: null },
  { codigo: 'pide_info',           etiqueta: 'Pide info',       tipo: 'avance', dias: 2,  tecla: null, grupo: 'Habló con el dueño', accion: null },
  { codigo: 'no_vino',             etiqueta: 'No vino',         tipo: 'avance', dias: 0,  tecla: null, grupo: 'Embudo', accion: null },
  { codigo: 'oferta_enviada',      etiqueta: 'Oferta enviada',  tipo: 'avance', dias: 0,  tecla: null, grupo: 'Embudo', accion: null },
  { codigo: 'seguimiento',         etiqueta: 'Seguimiento',     tipo: 'avance', dias: 0,  tecla: null, grupo: 'Embudo', accion: null },
  { codigo: 'web_en_construccion', etiqueta: 'Montando su web', tipo: 'avance', dias: 2,  tecla: null, grupo: 'Embudo', accion: null },
  { codigo: 'meet_agendado',       etiqueta: 'Meet agendado',   tipo: 'avance', dias: 1,  tecla: null, grupo: 'Embudo', accion: null },
  { codigo: 'meet_realizado',      etiqueta: 'Meet hecho',      tipo: 'avance', dias: 2,  tecla: null, grupo: 'Embudo', accion: null },
  { codigo: 'web_entregada',       etiqueta: 'Web entregada',   tipo: 'avance', dias: 1,  tecla: null, grupo: 'Embudo', accion: null },
  { codigo: 'cliente',             etiqueta: 'Cliente 20 €',    tipo: 'avance', dias: 15, tecla: null, grupo: 'Embudo', accion: null },
  { codigo: 'upsell_ofrecido',     etiqueta: 'Upsell ofrecido', tipo: 'avance', dias: 7,  tecla: null, grupo: 'Embudo', accion: null },
  { codigo: 'upsell_vendido',      etiqueta: 'Upsell vendido',  tipo: 'avance', dias: 30, tecla: null, grupo: 'Embudo', accion: null },
  { codigo: 'perdido',             etiqueta: 'Perdido',         tipo: 'salida', dias: 0,  tecla: null, grupo: 'Salida', accion: null },
]

/** El panel de «Otros»: vacío desde el 01/12/2026 (la ficha oculta el botón). */
export const GRUPOS: { nombre: 'Embudo' | 'Descartar'; peligro: boolean; items: Resultado[] }[] = []

export const TODOS: Resultado[] = [...RAPIDOS, ...HISTORICOS]
export const POR_CODIGO = new Map(TODOS.map((r) => [r.codigo, r]))

/** Los del panel de «Otros». */
export const N_OTROS = GRUPOS.reduce((n, g) => n + g.items.length, 0)

/** Códigos irreversibles (los de salida, estén en la rejilla o en «Otros»): piden doble pulsación. */
export const PELIGROSOS = new Set(TODOS.filter((r) => r.tipo === 'salida').map((r) => r.codigo))

/**
 * Fecha del próximo toque por defecto: hoy + la cadencia del resultado.
 * Los de salida cierran el lead y no llevan fecha.
 *
 * ⚠️ Va por Europe/Madrid, no por `toISOString()`. En horario de verano España
 * es UTC+2: entre medianoche y las dos de la mañana, la fecha en UTC es la del
 * día anterior y toda la cadencia saldría corrida un día.
 */
const EN_MADRID = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' })

export function proximaFechaPorDefecto(codigo: string, hoy = new Date()): string | null {
  const r = POR_CODIGO.get(codigo)
  if (!r || r.tipo === 'salida' || r.dias === 0) return null
  const d = new Date(hoy)
  d.setDate(d.getDate() + r.dias)
  return EN_MADRID.format(d)
}

/**
 * Tono del punto de un resultado: `no` para los irreversibles, `neutro` para
 * «no contesta» y «buzón» (no se habló con nadie), `si` para lo demás.
 */
export function tonoResultado(codigo: string | null): 'si' | 'no' | 'neutro' {
  const r = codigo ? POR_CODIGO.get(codigo) : undefined
  if (!r) return 'neutro'
  if (r.tipo === 'salida') return 'no'
  return r.grupo === 'Sin conversación' ? 'neutro' : 'si'
}

/** Grupos del panel de resultado, en orden (lienzo «PanelLlamada»). */
export const GRUPOS_PANEL = ['Sin conversación', 'Habló, no con el dueño', 'Habló con el dueño', 'Salida'] as const

/**
 * Nombre del último resultado para el chip «Etapa» de la cola y de Hoy.
 * `contactado` ya no existe como botón: sale como «Contactado (antiguo)».
 */
export function etiquetaResultado(codigo: string | null, nIntentos: number): string {
  if (!codigo || nIntentos === 0) return 'Nuevo'
  return POR_CODIGO.get(codigo)?.etiqueta ?? codigo.replace(/_/g, ' ')
}
