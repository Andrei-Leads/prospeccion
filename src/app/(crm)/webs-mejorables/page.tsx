/**
 * «🌐 Webs a mejorar»: todos los negocios marcados en la ficha como web
 * mejorable, para el pitch de «te he mejorado la web». La marca sale del disco
 * (`data/webs-mejorables/`); de la base solo se leen nombre, teléfono, oficio y
 * etapa (SELECT).
 *
 * No sale de `cola_llamadas` a propósito: un lead con fecha futura o
 * descartado desaparece de la cola, pero la marca sigue valiendo.
 */

import Link from 'next/link'
import { consulta } from '@/lib/db'
import { MOTIVOS } from '@/lib/web-mejorable'
import { listarWebsMejorables } from '@/lib/web-mejorable-disco'
import { etiquetaResultado } from '@/lib/resultados'
import { hayUsuario } from '@/lib/supabase/servidor'
import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

export default async function WebsMejorables() {
  if (!(await hayUsuario())) redirect('/login')
  const marcas = await listarWebsMejorables()
  const datos = marcas.length
    ? await consulta<{
        lead_key: string
        title: string | null
        phone: string | null
        nicho: string | null
        etapa: string | null
        sin_web: boolean | null
      }>(
        `SELECT l.lead_key, l.title, l.phone, l.nicho, e.etapa, l.sin_web
           FROM leads l
           LEFT JOIN lead_estado e ON e.lead_key = l.lead_key
          WHERE l.lead_key = ANY($1)`,
        [marcas.map((m) => m.leadKey)],
      )
    : []
  const porClave = new Map(datos.map((d) => [d.lead_key, d]))

  const FECHA = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' })
  const fecha = (f: string) => {
    const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(f) ? `${f}T12:00:00Z` : f)
    return Number.isNaN(d.getTime()) ? f : FECHA.format(d).replace('.', '')
  }

  return (
    <main style={{ flex: '999 1 560px', minWidth: 0, padding: 24 }}>
      <style>{`.nm{font:600 13px var(--font-geist),sans-serif!important;text-transform:none!important;letter-spacing:0!important;background:transparent!important;color:var(--f-tinta)!important}`}</style>
      <div style={{ maxWidth: 1280, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
          <h1 style={{ fontSize: 24, fontWeight: 600 }}>Webs a mejorar</h1>
          <span className="mono tn">{marcas.length}</span>
        </div>
        {marcas.length === 0 ? (
          <div className="card" style={{ padding: '32px 20px', textAlign: 'center' }}>
            <p className="t3" style={{ fontSize: 14 }}>Aún no hay ninguna. Márcalas desde la ficha con «Web mejorable».</p>
          </div>
        ) : (
          <div className="card" style={{ overflowX: 'auto' }}>
            <table className="tb" style={{ minWidth: 980 }}>
              <thead>
                <tr>
                  <th scope="col" style={{ width: '19%' }}>Negocio</th>
                  <th scope="col" style={{ width: '27%' }}>Motivo · nota</th>
                  <th scope="col" style={{ width: '15%' }}>Web</th>
                  <th scope="col" style={{ width: '11%' }}>Teléfono</th>
                  <th scope="col" style={{ width: '11%' }}>Oficio</th>
                  <th scope="col" style={{ width: '10%' }}>Etapa</th>
                  <th scope="col" style={{ width: '7%' }}>Fecha</th>
                </tr>
              </thead>
              <tbody>
                {marcas.map(({ leadKey, marca }) => {
                  const d = porClave.get(leadKey)
                  // Un lead con web abre su ficha dentro de la sección «con web».
                  const href = `/negocio/${encodeURIComponent(leadKey)}${
                    d?.sin_web === false && d.nicho
                      ? `?nicho=${encodeURIComponent(d.nicho)}&seccion=con-web`
                      : d?.nicho
                        ? `?nicho=${encodeURIComponent(d.nicho)}`
                        : ''
                  }`
                  const web = marca.url?.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') ?? null
                  return (
                    <tr key={leadKey}>
                      <th scope="row" className="nm">
                        <Link href={href} style={{ color: 'var(--f-tinta)' }}>
                          {d?.title ?? leadKey}
                        </Link>
                      </th>
                      <td>
                        <span className="ce">{MOTIVOS[marca.motivo]}</span>
                        {marca.nota && <span className="t3"> · {marca.nota}</span>}
                      </td>
                      <td className={web ? 'mono ce' : 'mono tn'} style={{ fontSize: 12 }}>
                        {web ?? '—'}
                      </td>
                      <td className="mono">{d?.phone ?? '—'}</td>
                      <td className="t2">{d?.nicho ?? '—'}</td>
                      <td>
                        <span className="chip solid">{etiquetaResultado(d?.etapa ?? null, d?.etapa ? 1 : 0)}</span>
                      </td>
                      <td className="mono tn">{fecha(marca.fecha)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  )
}
