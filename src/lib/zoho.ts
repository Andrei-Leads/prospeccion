/**
 * Envío de emails por la API de Zoho Mail (08/12/2026). SOLO SERVIDOR.
 *
 * Cómo funciona (explicado a Ysst y aprobado el 08/12/2026):
 *   1. En Vercel viven tres secretos de un «Self Client» de la consola de API
 *      de Zoho (api-console.zoho.eu) con el permiso `ZohoMail.messages.CREATE`
 *      (solo enviar): `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET` y
 *      `ZOHO_REFRESH_TOKEN`. Copia en Bitwarden; nunca en el repo.
 *   2. Con el refresh token (no caduca) se pide a Zoho un pase de 1 hora
 *      (access token). Se guarda en memoria mientras dura la instancia.
 *   3. Con ese pase se envía el email desde la cuenta de Zoho
 *      `ZOHO_ACCOUNT_ID` y la dirección fija `REMITENTE`, en texto plano.
 *
 * La API no añade la firma de Zoho: el borrador lleva la suya y la línea de
 * baja (`tieneLineaDeBaja` lo comprueba antes de llegar aquí), y
 * `textoParaEnviar` le añade el pie de protección de datos.
 */

const CUENTAS = 'https://accounts.zoho.eu/oauth/v2/token'
const API = 'https://mail.zoho.eu/api'

/** Cuenta de Zoho del buzón (la del alias andrei@andreileads.com). */
const CUENTA_POR_DEFECTO = '8727552000000002002'

export const REMITENTE = 'Andrei · Andrei Leads <andrei@andreileads.com>'

export class ErrorZoho extends Error {}

type Pase = { token: string; caduca: number }
let pase: Pase | null = null

function secreto(nombre: string): string {
  const v = process.env[nombre]?.trim()
  if (!v) throw new ErrorZoho(`Falta la variable ${nombre} en Vercel. Sin ella no se puede enviar.`)
  return v
}

/** ¿Están puestas las tres variables? Para avisar en la pantalla antes de pulsar. */
export function zohoConfigurado(): boolean {
  return ['ZOHO_CLIENT_ID', 'ZOHO_CLIENT_SECRET', 'ZOHO_REFRESH_TOKEN'].every((n) => Boolean(process.env[n]?.trim()))
}

async function pedirPase(): Promise<string> {
  if (pase && Date.now() < pase.caduca) return pase.token
  return (await pedirPaseNuevo()).token
}

/**
 * ¿Acepta Zoho nuestras claves y dejan enviar? Pide un pase nuevo (sin mirar el
 * guardado, que taparía una clave revocada) y NO envía nada. La usa `/api/salud`.
 */
export async function zohoAcepta(): Promise<boolean> {
  const { permisos } = await pedirPaseNuevo()
  return permisos === null || /ZohoMail\.messages\.(CREATE|ALL)/i.test(permisos)
}

async function pedirPaseNuevo(): Promise<{ token: string; permisos: string | null }> {
  const cuerpo = new URLSearchParams({
    refresh_token: secreto('ZOHO_REFRESH_TOKEN'),
    client_id: secreto('ZOHO_CLIENT_ID'),
    client_secret: secreto('ZOHO_CLIENT_SECRET'),
    grant_type: 'refresh_token',
  })
  const r = await fetch(CUENTAS, { method: 'POST', body: cuerpo, cache: 'no-store' })
  const j = (await r.json().catch(() => ({}))) as {
    access_token?: string
    expires_in?: number
    scope?: string
    error?: string
  }
  if (!r.ok || !j.access_token) {
    console.error('[zoho] token:', r.status, j.error)
    throw new ErrorZoho(
      j.error === 'invalid_code' || j.error === 'invalid_client'
        ? 'Zoho no acepta las claves guardadas en Vercel. Revisa ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET y ZOHO_REFRESH_TOKEN.'
        : 'Zoho no dio permiso para enviar. Vuelve a intentarlo en un minuto.',
    )
  }
  // Un minuto de margen sobre la hora que da Zoho.
  pase = { token: j.access_token, caduca: Date.now() + Math.max(60, (j.expires_in ?? 3600) - 60) * 1000 }
  return { token: j.access_token, permisos: j.scope ?? null }
}

/** Envía un email en texto plano. Devuelve el id del mensaje en Zoho, si lo da. */
export async function enviarEmail(p: { para: string; asunto: string; texto: string }): Promise<string | null> {
  const cuenta = process.env.ZOHO_ACCOUNT_ID?.trim() || CUENTA_POR_DEFECTO
  const token = await pedirPase()
  const r = await fetch(`${API}/accounts/${encodeURIComponent(cuenta)}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Zoho-oauthtoken ${token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      fromAddress: REMITENTE,
      toAddress: p.para,
      subject: p.asunto,
      content: p.texto,
      mailFormat: 'plaintext',
      encoding: 'UTF-8',
      askReceipt: 'no',
    }),
    cache: 'no-store',
  })
  const j = (await r.json().catch(() => ({}))) as {
    status?: { code?: number; description?: string }
    data?: { messageId?: string | number; moreInfo?: string }
  }
  if (!r.ok || (j.status?.code !== undefined && j.status.code !== 200)) {
    if (r.status === 401) pase = null
    console.error('[zoho] envío:', r.status, j.status, j.data?.moreInfo)
    throw new ErrorZoho(`Zoho no envió el email${j.data?.moreInfo ? `: ${j.data.moreInfo}` : '.'}`)
  }
  return j.data?.messageId != null ? String(j.data.messageId) : null
}
