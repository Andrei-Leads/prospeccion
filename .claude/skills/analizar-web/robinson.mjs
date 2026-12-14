#!/usr/bin/env node
// Consulta la Lista Robinson (Adigital) por su API, sin dependencias.
//
// Uso:  node robinson.mjs email <correo> [<correo> …]
//       node robinson.mjs telefono <teléfono> [<teléfono> …]
//       node robinson.mjs --prueba        (solo comprueba los hashes, sin llamar a la API)
//
// Necesita las variables de entorno ROBINSON_API_KEY y ROBINSON_API_SECRET
// (claves API de la empresa adherida, panel de listarobinson.es).
//
// Basado en el cliente oficial github.com/adigital-org/slr-client:
//   - normalización y hash: src/util/SLRUtils.js (sha256 de "<canal>" + dato normalizado);
//   - firma: AWS Signature V4 en la query (región eu-west-1, servicio execute-api);
//   - POST https://api.listarobinson.es/v1/api/user con los hashes separados por comas
//     (máx. 60 por petición). Respuesta: { <hash>: { found, sectors[], signature } }.
// A Adigital solo viaja el hash, nunca el correo o el teléfono en claro.
// Salida: JSON por stdout. Guarda la "signature" de cada consulta: es la prueba.

import { createHash, createHmac } from 'node:crypto'

const API = 'https://api.listarobinson.es/v1/api/'
const REGION = 'eu-west-1'
const SERVICIO = 'execute-api'

const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex')
const hmac = (clave, s) => createHmac('sha256', clave).update(s, 'utf8').digest()

const normalizar = {
  email: (v) => v.toLowerCase().replace(/[^a-z0-9.@_\-+]/g, ''),
  telefono: (v) => {
    const n = v.replace(/[^0-9]/g, '')
    if (v.trim()[0] === '+') return '00' + n
    if (n.startsWith('00')) return n
    return '0034' + n
  },
}
// Códigos de canal del servicio: 02 email, 04 llamadas.
const CANAL = { email: '02', telefono: '04' }

export const hashRobinson = (tipo, valor) => sha256(CANAL[tipo] + normalizar[tipo](valor))

const firmar = (url, metodo, cuerpo, key, secret) => {
  const u = new URL(url)
  const fecha = new Date().toISOString().replace(/[-:]/g, '').substring(0, 15) + 'Z'
  const dia = fecha.substring(0, 8)
  const ambito = [dia, REGION, SERVICIO, 'aws4_request'].join('/')
  const query =
    'X-Amz-Algorithm=AWS4-HMAC-SHA256' +
    '&X-Amz-Credential=' + encodeURIComponent(key + '/' + ambito) +
    '&X-Amz-Date=' + fecha +
    '&X-Amz-SignedHeaders=host'
  const canonica = [metodo, u.pathname, query, `host:${u.host}\n`, 'host', sha256(cuerpo || '')].join('\n')
  const aFirmar = ['AWS4-HMAC-SHA256', fecha, ambito, sha256(canonica)].join('\n')
  let k = hmac('AWS4' + secret, dia)
  k = hmac(k, REGION)
  k = hmac(k, SERVICIO)
  k = hmac(k, 'aws4_request')
  const firma = createHmac('sha256', k).update(aFirmar, 'utf8').digest('hex')
  return url + '?' + query + '&X-Amz-Signature=' + firma
}

const prueba = () => {
  // Valores esperados, tomados de los tests del cliente oficial (SLRUtils.test.js).
  const casos = [
    ['email', 'ejemplo#mail-conGuion@dominio.com', null, 'ejemplomail-conguion@dominio.com'],
    ['telefono', '345678890', 'ea48b0f337aded1ab2d7fb495b075883b91319a0c8c5b88d5be9d28c95663ac4', null],
  ]
  // El hash de teléfono del test oficial es del canal SMS (03); el de llamadas (04) se calcula igual.
  const smsHash = sha256('03' + normalizar.telefono('345678890'))
  const ok1 = normalizar.email(casos[0][1]) === casos[0][3]
  const ok2 = smsHash === casos[1][2]
  console.log(JSON.stringify({ normalizacion_email: ok1, hash_oficial: ok2 }))
  process.exit(ok1 && ok2 ? 0 : 1)
}

/**
 * Consulta hasta 60 valores de un mismo canal. Devuelve un resultado por valor
 * o lanza un Error con `.detalle` ({ error, estado?, detalle }).
 * La usan este CLI y `scripts/robinson.ts` (comprobación de todos los leads).
 */
export const consultarRobinson = async (tipo, valores, { key, secret } = {}) => {
  if (!CANAL[tipo] || valores.length === 0 || valores.length > 60) {
    throw Object.assign(new Error('uso'), { detalle: { error: 'uso', detalle: 'canal email|telefono y de 1 a 60 valores' } })
  }
  if (!key || !secret) {
    throw Object.assign(new Error('faltan_claves'), {
      detalle: { error: 'faltan_claves', detalle: 'ROBINSON_API_KEY y ROBINSON_API_SECRET no están en el entorno' },
    })
  }
  const porHash = Object.fromEntries(valores.map((v) => [hashRobinson(tipo, v), v]))
  const cuerpo = Object.keys(porHash).join(',')
  let res, texto
  for (let intento = 1; intento <= 3; intento++) {
    // La firma lleva la hora: se rehace en cada intento.
    const url = firmar(API + 'user', 'POST', cuerpo, key, secret)
    res = await fetch(url, { method: 'POST', body: cuerpo })
    texto = await res.text()
    if (res.ok || ![429, 500, 502, 503].includes(res.status)) break
    await new Promise((r) => setTimeout(r, 15000))
  }
  if (!res.ok) {
    throw Object.assign(new Error('api'), { detalle: { error: 'api', estado: res.status, detalle: texto.slice(0, 300) } })
  }
  const datos = JSON.parse(texto)
  const fecha = new Date().toISOString()
  return Object.entries(porHash).map(([hash, valor]) => ({
    valor,
    canal: tipo,
    figura: Boolean(datos[hash]?.found),
    sectores: datos[hash]?.sectors ?? [],
    prueba: datos[hash]?.signature ?? null,
    fecha,
    valida_hasta: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10),
  }))
}

const main = async () => {
  const [tipo, ...valores] = process.argv.slice(2)
  if (tipo === '--prueba') return prueba()
  if (!CANAL[tipo] || valores.length === 0 || valores.length > 60) {
    console.error('Uso: node robinson.mjs email|telefono <valor> [… hasta 60]')
    process.exit(2)
  }
  const { ROBINSON_API_KEY: key, ROBINSON_API_SECRET: secret } = process.env
  try {
    console.log(JSON.stringify(await consultarRobinson(tipo, valores, { key, secret }), null, 2))
  } catch (e) {
    const d = e.detalle ?? { error: 'excepcion', detalle: String(e).slice(0, 300) }
    console.log(JSON.stringify(d))
    process.exit({ faltan_claves: 3, api: 4 }[d.error] ?? 5)
  }
}

// Solo como CLI: importado desde otro script, no hace nada al cargarse.
if (process.argv[1]?.endsWith('robinson.mjs')) {
  main()
}
