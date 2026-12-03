'use client'

import { useSyncExternalStore } from 'react'
import { useTheme } from 'next-themes'
import { MoonIcon, SunIcon } from 'lucide-react'

const nada = () => () => {}

/**
 * Sol/luna junto a «Salir». Cambia al tema contrario del que se ve. Si el
 * elegido coincide con el del dispositivo, vuelve a «sistema»: así, deshacer
 * el cambio devuelve el modo automático en vez de fijarlo para siempre.
 */
export function BotonTema() {
  const { resolvedTheme, systemTheme, setTheme } = useTheme()
  // En el servidor no se sabe el tema: el icono se pinta tras hidratar.
  const montado = useSyncExternalStore(nada, () => true, () => false)
  const oscuro = montado && resolvedTheme === 'dark'
  const etiqueta = oscuro ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'

  function cambiar() {
    const nuevo = oscuro ? 'light' : 'dark'
    setTheme(nuevo === systemTheme ? 'system' : nuevo)
  }

  return (
    <button
      type="button"
      onClick={cambiar}
      title={etiqueta}
      aria-label={etiqueta}
      className="flex size-[26px] cursor-pointer items-center justify-center rounded-[6px] border border-f-linea-2 bg-f-panel text-f-tenue opacity-60 transition-opacity hover:opacity-100 focus-visible:opacity-100"
    >
      {montado && (oscuro ? <SunIcon className="size-3.5" /> : <MoonIcon className="size-3.5" />)}
    </button>
  )
}
