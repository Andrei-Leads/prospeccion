/**
 * «Números» (rediseño v2, lienzo «Numeros», 12/12/2026): el embudo del mes.
 * `?mes=AAAA-MM` y `?p=sin|con`.
 */

import { redirect } from 'next/navigation'
import { hayUsuario } from '@/lib/supabase/servidor'
import { cargarNumeros, mesDe, moverMes, nombreMes } from '@/lib/numeros'
import { PantallaNumeros } from '@/components/v2/numeros'

export const dynamic = 'force-dynamic'

export default async function PaginaNumeros({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; p?: string }>
}) {
  if (!(await hayUsuario())) redirect('/login')
  const { mes: mesParam, p } = await searchParams
  const actual = mesDe()
  const mes = mesParam && /^\d{4}-(0[1-9]|1[0-2])$/.test(mesParam) && mesParam <= actual ? mesParam : actual
  const con = p === 'con'
  const datos = await cargarNumeros(mes, con ? 'con_web' : 'sin_web')
  const anterior = moverMes(mes, -1)
  return (
    <PantallaNumeros
      datos={datos}
      con={con}
      mes={mes}
      titulo={nombreMes(mes)}
      anterior={anterior}
      nombreAnterior={nombreMes(anterior).split(' ')[0]}
      siguiente={mes < actual ? moverMes(mes, 1) : null}
    />
  )
}
