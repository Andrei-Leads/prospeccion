'use client'

import { useActionState } from 'react'
import { entrar } from './acciones'

const CAMPO =
  'h-11 rounded-[8px] border border-f-linea-2 bg-f-alto px-3 text-[15px] text-f-tinta outline-none focus:border-f-enlace'

export function FormularioLogin({ siguiente }: { siguiente: string }) {
  const [estado, accion, enviando] = useActionState(entrar, { error: null })

  return (
    <form action={accion} className="flex w-full max-w-[340px] flex-col gap-3">
      <h1 className="mb-2 text-[20px] font-semibold text-f-tinta">Prospección</h1>
      <input type="hidden" name="siguiente" value={siguiente} />
      <input name="email" type="email" autoComplete="username" placeholder="Email" required className={CAMPO} />
      <input
        name="password"
        type="password"
        autoComplete="current-password"
        placeholder="Contraseña"
        required
        className={CAMPO}
      />
      {estado.error && <p className="text-[14px] text-f-no">{estado.error}</p>}
      <button
        type="submit"
        disabled={enviando}
        className="h-11 cursor-pointer rounded-[8px] bg-f-si text-[15px] font-semibold text-black disabled:opacity-60"
      >
        {enviando ? 'Entrando…' : 'Entrar'}
      </button>
    </form>
  )
}
