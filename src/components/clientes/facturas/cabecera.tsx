/** Cabecera de «Facturas pendientes» y «Facturas emitidas»: título, siguiente número y plantilla. */

import { PLANTILLA_FACTURA } from '../cobros/comun'

export function CabeceraFacturas({ titulo, siguiente }: { titulo: string; siguiente: string }) {
  return (
    <div className="cab">
      <h1>{titulo}</h1>
      <span className="mono tn" style={{ fontSize: 13 }}>
        Siguiente número: <span style={{ color: 'var(--f-tinta)' }}>{siguiente}</span>
      </span>
      <a href={PLANTILLA_FACTURA} target="_blank" rel="noreferrer" style={{ marginLeft: 'auto', fontSize: 13 }}>
        Abrir plantilla ↗
      </a>
    </div>
  )
}
