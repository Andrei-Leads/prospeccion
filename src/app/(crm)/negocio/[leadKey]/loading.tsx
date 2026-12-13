/**
 * Esqueleto de la ficha (3/12/2026). Sin él, al abrir un lead (desde el
 * buscador por teléfono o la lista) la pantalla se queda quieta hasta que
 * terminan todas las consultas. Con él, el toque responde al instante.
 */

export default function CargandoFicha() {
  return (
    <main
      aria-busy="true"
      aria-label="Cargando la ficha"
      className="flex min-h-screen flex-col items-center bg-f-lienzo p-[22px] font-f-sans text-f-tinta"
    >
      <div className="flex w-full max-w-[1100px] animate-pulse flex-col gap-4 motion-reduce:animate-none">
        <div className="h-9 w-2/3 max-w-[420px] rounded-[6px] bg-f-alto" />
        <div className="h-4 w-1/2 max-w-[300px] rounded-[4px] bg-f-alto" />
        <div className="h-14 w-full max-w-[360px] rounded-[10px] bg-f-alto" />
        <div className="h-48 w-full rounded-[10px] bg-f-panel" />
      </div>
    </main>
  )
}
