/**
 * Números de la barra lateral (rediseño v2). SOLO SERVIDOR. Una consulta.
 */

import { consulta } from './db'
import { fuenteCola } from './seccion'

export type Contadores = {
  llamarSinWeb: number
  llamarConWeb: number
  ticketsSinWeb: number
  ticketsConWeb: number
  avisos: number
  websMejorar: number
}

export async function contadores(): Promise<Contadores> {
  const [f] = await consulta<Record<string, string>>(
    `SELECT (SELECT count(*) FROM ${fuenteCola('sin_web')} a) AS lsin,
            (SELECT count(*) FROM ${fuenteCola('con_web')} b) AS lcon,
            (SELECT count(*) FROM tickets WHERE abierto AND pipeline = 'sin_web') AS tsin,
            (SELECT count(*) FROM tickets WHERE abierto AND pipeline = 'con_web') AS tcon,
            (SELECT count(*) FROM tickets WHERE abierto AND etapa = 'llamar' AND NOT aviso_visto) AS avisos,
            (SELECT count(*) FROM webs_mejorables) AS webs`,
  )
  return {
    llamarSinWeb: Number(f?.lsin ?? 0),
    llamarConWeb: Number(f?.lcon ?? 0),
    ticketsSinWeb: Number(f?.tsin ?? 0),
    ticketsConWeb: Number(f?.tcon ?? 0),
    avisos: Number(f?.avisos ?? 0),
    websMejorar: Number(f?.webs ?? 0),
  }
}
