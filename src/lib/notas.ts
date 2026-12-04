/**
 * Notas de un lead (04/12/2026): escritas o de voz. Tablas `notas` y
 * `notas_audio` (migración 0004). Solo servidor.
 *
 * Las de voz llegan en «pendiente» y las transcribe el PC de Ysst con Whisper
 * (`herramientas/transcriptor/`), que escribe el texto directamente en la base.
 * Esta app no transcribe nada: guarda el audio y enseña el estado.
 */

import { consulta } from './db'

export type EstadoNota = 'pendiente' | 'transcribiendo' | 'lista' | 'error'

export type Nota = {
  id: number
  origen: 'voz' | 'texto'
  texto: string | null
  estado: EstadoNota
  duracionS: number | null
  /** ISO, para formatear en el cliente. */
  creadoAt: string
  editado: boolean
  error: string | null
  /** El audio sigue guardado (se borra a los 60 días). */
  hayAudio: boolean
}

export const RE_LEAD_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/

/** 4 MB: por debajo del límite de 4,5 MB de cuerpo de Vercel. ~20 min de Opus a 24 kbps. */
export const MAX_AUDIO_BYTES = 4 * 1024 * 1024
export const MAX_TEXTO = 10_000

/** Tipos de audio que graba un navegador (Chrome/Firefox: webm u ogg; Safari: mp4). */
export function tipoAudioValido(tipo: string): string | null {
  const base = tipo.split(';')[0].trim().toLowerCase()
  return ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-m4a'].includes(base) ? base : null
}

type Fila = {
  id: string | number
  origen: 'voz' | 'texto'
  texto: string | null
  estado: EstadoNota
  duracion_s: string | number | null
  creado_at: Date
  editado_at: Date | null
  error: string | null
  hay_audio: boolean
}

const COLUMNAS = `n.id, n.origen, n.texto, n.estado, n.duracion_s, n.creado_at, n.editado_at, n.error,
                  EXISTS (SELECT 1 FROM notas_audio a WHERE a.nota_id = n.id) AS hay_audio`

function aNota(f: Fila): Nota {
  return {
    id: Number(f.id),
    origen: f.origen,
    texto: f.texto,
    estado: f.estado,
    duracionS: f.duracion_s == null ? null : Number(f.duracion_s),
    creadoAt: f.creado_at.toISOString(),
    editado: f.editado_at !== null,
    error: f.error,
    hayAudio: f.hay_audio,
  }
}

/** Las notas del lead, la más nueva primero. */
export async function getNotas(leadKey: string): Promise<Nota[]> {
  const filas = await consulta<Fila>(
    `SELECT ${COLUMNAS} FROM notas n WHERE n.lead_key = $1 ORDER BY n.creado_at DESC, n.id DESC`,
    [leadKey],
  )
  return filas.map(aNota)
}

export async function crearNotaTexto(leadKey: string, texto: string): Promise<Nota> {
  const [f] = await consulta<Fila>(
    `WITH n AS (
       INSERT INTO notas (lead_key, origen, texto, estado) VALUES ($1, 'texto', $2, 'lista') RETURNING *
     )
     SELECT n.id, n.origen, n.texto, n.estado, n.duracion_s, n.creado_at, n.editado_at, n.error, false AS hay_audio FROM n`,
    [leadKey, texto],
  )
  return aNota(f)
}

/** Nota de voz «pendiente» + su audio, en una sola sentencia (o las dos o ninguna). */
export async function crearNotaVoz(leadKey: string, audio: Buffer, tipo: string, duracionS: number | null): Promise<Nota> {
  const [f] = await consulta<Fila>(
    `WITH n AS (
       INSERT INTO notas (lead_key, origen, estado, duracion_s) VALUES ($1, 'voz', 'pendiente', $4) RETURNING *
     ), a AS (
       INSERT INTO notas_audio (nota_id, tipo, datos) SELECT id, $3, $2 FROM n
     )
     SELECT n.id, n.origen, n.texto, n.estado, n.duracion_s, n.creado_at, n.editado_at, n.error, true AS hay_audio FROM n`,
    [leadKey, audio, tipo, duracionS],
  )
  return aNota(f)
}

/** Corregir el texto a mano. Una nota de voz aún sin transcribir no se edita (el PC la pisaría). */
export async function editarNota(id: number, texto: string): Promise<Nota | null> {
  const [f] = await consulta<Fila>(
    `UPDATE notas n SET texto = $2, editado_at = now(), estado = 'lista', error = NULL
      WHERE n.id = $1 AND n.estado IN ('lista', 'error')
      RETURNING ${COLUMNAS}`,
    [id, texto],
  )
  return f ? aNota(f) : null
}

/** Volver a ponerla en la cola del PC (tras un error). */
export async function reintentarNota(id: number): Promise<Nota | null> {
  const [f] = await consulta<Fila>(
    `UPDATE notas n SET estado = 'pendiente', intentos = 0, error = NULL
      WHERE n.id = $1 AND n.estado = 'error' AND EXISTS (SELECT 1 FROM notas_audio a WHERE a.nota_id = n.id)
      RETURNING ${COLUMNAS}`,
    [id],
  )
  return f ? aNota(f) : null
}

export async function borrarNota(id: number): Promise<boolean> {
  const filas = await consulta<{ id: number }>('DELETE FROM notas WHERE id = $1 RETURNING id', [id])
  return filas.length > 0
}

export async function getAudio(id: number): Promise<{ tipo: string; datos: Buffer } | null> {
  const [f] = await consulta<{ tipo: string; datos: Buffer }>('SELECT tipo, datos FROM notas_audio WHERE nota_id = $1', [id])
  return f ?? null
}
