/**
 * `/buscar?tel=635489012`: abre la ficha del lead con ese teléfono (3/12/2026).
 *
 * Para atajos del móvil o enlaces: con un solo lead redirige a su ficha en la
 * misma petición; con varios (94 números son de más de un lead: cadenas,
 * sedes), los lista; sin ninguno, lo dice.
 */

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { hayUsuario } from '@/lib/supabase/servidor'
import { buscarTelefonoEnBase } from '@/lib/telefonos-db'
import { urlFicha } from '@/lib/telefono'
import { etiquetaResultado } from '@/lib/resultados'
import { Ic } from '@/components/v2/ic'

export const dynamic = 'force-dynamic'

export default async function PaginaBuscar({ searchParams }: { searchParams: Promise<{ tel?: string }> }) {
  if (!(await hayUsuario())) redirect('/login')
  const { tel = '' } = await searchParams
  const filas = await buscarTelefonoEnBase(tel)
  if (filas.length === 1) redirect(urlFicha(filas[0][1]))

  const digitos = tel.replace(/\D/g, '').replace(/^34(?=\d{9}$)/, '')
  const visible = /^\d{9}$/.test(digitos) ? digitos.replace(/(\d{3})(\d{2})(\d{2})(\d{2})/, '$1 $2 $3 $4') : tel

  return (
    <main style={{ flex: '999 1 560px', minWidth: 0, padding: 24 }}>
      <div style={{ maxWidth: 1280, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Link href="/" className="btn g sm" style={{ alignSelf: 'flex-start' }}>
          <Ic n="left" t="s" />
          Volver
        </Link>
        {filas.length > 0 ? (
          <>
            <h1 style={{ fontSize: 20, fontWeight: 600 }}>
              {filas.length} leads con el <span className="mono">{visible}</span>
            </h1>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
              {filas.map(([, leadKey, nombre, ciudad, etapa]) => (
                <Link key={leadKey} href={urlFicha(leadKey)} className="card row" style={{ padding: 14, color: 'var(--f-tinta)' }}>
                  <b style={{ fontWeight: 600 }}>{nombre || '(sin nombre)'}</b>
                  <div className="tn" style={{ fontSize: 12 }}>
                    {[ciudad, etiquetaResultado(etapa || null, etapa ? 1 : 0)].filter(Boolean).join(' · ')}
                  </div>
                </Link>
              ))}
            </div>
          </>
        ) : (
          <p className="t3" style={{ fontSize: 14 }}>
            {tel ? (
              <>
                Ningún lead con el <span className="mono">{visible}</span>
              </>
            ) : (
              'Falta el teléfono'
            )}
          </p>
        )}
      </div>
    </main>
  )
}
