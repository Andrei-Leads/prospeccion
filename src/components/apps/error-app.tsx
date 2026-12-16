'use client'

/**
 * «Algo ha fallado en …» (lienzo «ErrorClientes», 13/12/2026). Lo pinta el
 * `error.tsx` de cada app: la barra lateral sigue ahí (el layout del grupo no
 * queda dentro del límite de error) y el resto de la app funciona.
 * «Reintentar» vuelve a pedir los datos al servidor (`retry`).
 */

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Ic } from '@/components/v2/ic'
import { fechaLarga } from '@/lib/clientes/dinero'
import { APPS, marcarCambio, otra, ultimaRuta, type App } from './apps'

const NOMBRE: Record<App, string> = { crm: 'el CRM', clientes: 'Clientes' }

export function ErrorApp({ app, error, retry }: { app: App; error: Error & { digest?: string }; retry: () => void }) {
  const destino = otra(app)
  const [cuando, setCuando] = useState<string | null>(null)
  const [href, setHref] = useState(APPS[destino].inicio)

  useEffect(() => {
    console.error(`[${app}]`, error)
    const d = new Date()
    const hora = d.toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour12: false })
    /* eslint-disable react-hooks/set-state-in-effect -- hora del fallo y última página de la otra app, solo en el navegador */
    setCuando(`${fechaLarga(d)} · ${hora}`)
    setHref(ultimaRuta(destino))
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [app, error, destino])

  return (
    <main style={{ padding: '22px 28px 48px' }} className="max-md:px-4!">
      <div style={{ maxWidth: 1160, margin: '0 auto', minHeight: 560, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div role="alert" style={{ maxWidth: 440, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
          <Ic n="octagon" t="l" className="cn" />
          <h1 style={{ fontSize: 20, fontWeight: 600 }}>Algo ha fallado en {NOMBRE[app]}</h1>
          <p className="t2" style={{ fontSize: 14 }}>
            El resto de la app sigue funcionando. Ya está registrado.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
            <button type="button" className="btn p lg" onClick={() => retry()}>
              <Ic n="retry" />
              Reintentar
            </button>
            <Link href={href} className="btn lg plain" onClick={marcarCambio}>
              Ir a{destino === 'crm' ? 'l CRM' : ' Clientes'}
            </Link>
          </div>
          <span className="mono tn" style={{ fontSize: 11, minHeight: 16 }}>
            {cuando}
            {error.digest ? ` · ${error.digest}` : ''}
          </span>
        </div>
      </div>
    </main>
  )
}
