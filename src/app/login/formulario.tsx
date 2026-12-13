'use client'

import { useActionState } from 'react'
import { Ic } from '@/components/v2/ic'
import { entrar } from './acciones'

/** Login (rediseño v2, lienzo «Login»). */
export function FormularioLogin({ siguiente }: { siguiente: string }) {
  const [estado, accion, enviando] = useActionState(entrar, { error: null })
  const err = estado.error === 'Email o contraseña incorrectos.' ? 'inp err' : 'inp'

  return (
    <form action={accion} className="card" style={{ width: 360, maxWidth: '100%', padding: 28, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h1 className="lbl" style={{ color: 'var(--f-tinta)', letterSpacing: '.14em' }}>
        Prospección
      </h1>
      <input type="hidden" name="siguiente" value={siguiente} />
      <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }} className="t2">
        Email
        <input name="email" type="email" autoComplete="username" className={err} style={{ height: 40, fontSize: 16 }} />
      </label>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }} className="t2">
        Contraseña
        <input name="password" type="password" autoComplete="current-password" className={err} style={{ height: 40, fontSize: 16 }} />
      </label>
      {estado.error && (
        <p className="cn" role="alert" style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center' }}>
          <Ic n="alert" t="s" />
          {estado.error}
        </p>
      )}
      <button className="btn p lg" type="submit" disabled={enviando}>
        {enviando ? 'Entrando…' : 'Entrar'}
      </button>
    </form>
  )
}
