#!/usr/bin/env node
/**
 * Ayudante de marcado: deja que la app EN LA NUBE mande un número al móvil.
 *
 * El servidor de Vercel está en Irlanda y no tiene KDE Connect, pero la
 * pestaña de Chrome con la app sí está en este PC. Así que la página le pasa
 * el número a este pequeño servicio (solo escucha en 127.0.0.1) y él ejecuta
 * `kdeconnect-cli --share tel:…`, lo mismo que la vía D de la app local.
 *
 * Sin dependencias: solo Node (≥ 18). Se instala con `instalar.sh`.
 *
 * Seguridad:
 *  - Solo escucha en 127.0.0.1: nadie de la red de casa puede llamarlo.
 *  - Cada petición lleva `Authorization: Bearer <clave>`. Sin la clave, 401.
 *    Así otra web abierta en el mismo Chrome no puede hacer sonar el móvil.
 *  - Si AYUDANTE_ORIGENES tiene valor, solo esos orígenes (CORS).
 *  - El número se valida contra E.164 y se usa `execFile`, nunca `exec`.
 *
 * Variables (en ~/.config/andrei-leads/ayudante-marcar.env):
 *  AYUDANTE_CLAVE      obligatoria
 *  KDECONNECT_DEVICE   opcional; sin ella, el primer dispositivo accesible
 *  AYUDANTE_PUERTO     opcional; 47160 por defecto
 *  AYUDANTE_ORIGENES   opcional; lista separada por comas
 */

import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { timingSafeEqual } from 'node:crypto'

const ejecutar = promisify(execFile)

const CLAVE = process.env.AYUDANTE_CLAVE ?? ''
const PUERTO = Number(process.env.AYUDANTE_PUERTO ?? 47160)
const ID_FIJO = process.env.KDECONNECT_DEVICE ?? ''
const ORIGENES = (process.env.AYUDANTE_ORIGENES ?? '')
  .split(',')
  .map((s) => s.trim().replace(/\/$/, ''))
  .filter(Boolean)
const RE_E164 = /^\+[1-9]\d{7,14}$/

if (CLAVE.length < 16) {
  console.error('Falta AYUDANTE_CLAVE (≥ 16 caracteres). Ejecuta instalar.sh.')
  process.exit(1)
}

function claveValida(cabecera) {
  const dada = Buffer.from(String(cabecera ?? '').replace(/^Bearer\s+/i, ''))
  const buena = Buffer.from(CLAVE)
  return dada.length === buena.length && timingSafeEqual(dada, buena)
}

function origenPermitido(origen) {
  if (!origen) return true // curl desde la terminal
  return ORIGENES.length === 0 || ORIGENES.includes(origen)
}

function cabecerasCors(origen) {
  if (!origen || !origenPermitido(origen)) return {}
  return {
    'Access-Control-Allow-Origin': origen,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    // Chrome pide permiso para que una web pública hable con este PC
    // (Private/Local Network Access): esta cabecera es la respuesta del servidor.
    'Access-Control-Allow-Private-Network': 'true',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  }
}

/** Dispositivos vinculados y accesibles ahora mismo. */
async function accesibles() {
  try {
    const { stdout } = await ejecutar('kdeconnect-cli', ['-a', '--id-only'], { timeout: 5000 })
    return stdout.split('\n').map((s) => s.trim()).filter(Boolean)
  } catch {
    return []
  }
}

async function dispositivo() {
  if (ID_FIJO) return ID_FIJO
  return (await accesibles())[0] ?? ''
}

function responder(res, estado, cuerpo, cors) {
  res.writeHead(estado, { 'Content-Type': 'application/json; charset=utf-8', ...cors })
  res.end(JSON.stringify(cuerpo))
}

function leerCuerpo(req) {
  return new Promise((resolve, reject) => {
    let datos = ''
    req.on('data', (t) => {
      datos += t
      if (datos.length > 2000) reject(new Error('demasiado grande'))
    })
    req.on('end', () => resolve(datos))
    req.on('error', reject)
  })
}

const servidor = createServer(async (req, res) => {
  const origen = req.headers.origin
  const cors = cabecerasCors(origen)
  const ruta = new URL(req.url ?? '/', 'http://127.0.0.1').pathname

  if (req.method === 'OPTIONS') {
    res.writeHead(origenPermitido(origen) ? 204 : 403, cors)
    return res.end()
  }
  if (!origenPermitido(origen)) return responder(res, 403, { error: 'Origen no permitido.' }, cors)
  if (!claveValida(req.headers.authorization)) {
    return responder(res, 401, { error: 'Clave del ayudante incorrecta.' }, cors)
  }

  if (req.method === 'GET' && ruta === '/estado') {
    const lista = await accesibles()
    const id = ID_FIJO || lista[0] || ''
    return responder(res, 200, { ok: true, dispositivo: id, accesible: Boolean(id) && lista.includes(id) }, cors)
  }

  if (req.method === 'POST' && ruta === '/marcar') {
    let telefono
    try {
      ;({ telefono } = JSON.parse(await leerCuerpo(req)))
    } catch {
      return responder(res, 400, { error: 'Cuerpo ilegible.' }, cors)
    }
    if (typeof telefono !== 'string' || !RE_E164.test(telefono)) {
      return responder(res, 400, { error: 'Número inválido (se espera +34600111222).' }, cors)
    }
    const id = await dispositivo()
    if (!id) {
      return responder(res, 503, { error: 'El móvil no está accesible en KDE Connect (kdeconnect-cli -l).' }, cors)
    }
    try {
      await ejecutar('kdeconnect-cli', ['-d', id, '--share', `tel:${telefono}`], { timeout: 8000 })
      console.log(new Date().toISOString(), 'enviado', telefono)
      return responder(res, 200, { ok: true, enviado: telefono }, cors)
    } catch (e) {
      const err = /** @type {{code?: string, stderr?: string, message?: string}} */ (e)
      const error =
        err.code === 'ENOENT' ? 'kdeconnect-cli no está instalado o no está en el PATH.' : err.stderr || err.message
      console.error(new Date().toISOString(), 'fallo', telefono, error)
      return responder(res, 502, { error: `KDE Connect falló: ${error}` }, cors)
    }
  }

  responder(res, 404, { error: 'No existe.' }, cors)
})

servidor.listen(PUERTO, '127.0.0.1', () => {
  console.log(`Ayudante de marcado en http://127.0.0.1:${PUERTO}`)
})
