/**
 * Marco de cada app (13/12/2026): su barra lateral + la pantalla. En el móvil
 * la barra pasa abajo (de ahí el hueco inferior, con la zona segura).
 */
export function MarcoApp({ barra, children }: { barra: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="app flex min-h-dvh overflow-x-clip">
      {barra}
      <div className="min-w-0 flex-1 max-md:pb-[calc(72px+env(safe-area-inset-bottom))]">{children}</div>
    </div>
  )
}
