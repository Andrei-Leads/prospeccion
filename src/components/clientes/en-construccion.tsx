/** Pantalla provisional de Clientes (fase 1): el título y «En construcción». */
export function EnConstruccion({ titulo }: { titulo: string }) {
  return (
    <main className="px-4 pt-1.5 pb-[18px] md:px-7 md:pt-[22px] md:pb-12">
      <div style={{ maxWidth: 1160, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <h1 className="text-[24px] md:text-[22px]" style={{ fontWeight: 600 }}>{titulo}</h1>
        <p className="tn" style={{ fontSize: 14 }}>En construcción</p>
      </div>
    </main>
  )
}
