/**
 * Retardo de los tooltips (`.tip`, lienzo «ComponentesClientes»): 400 ms el
 * primero; si otro se acaba de cerrar (o sigue abierto), el vecino sale al
 * momento. Solo navegador.
 */

let abiertos = 0
let ultimoCierre = 0

export const RETARDO_TIP = 400

export function retardoTip(): number {
  return abiertos > 0 || Date.now() - ultimoCierre < 300 ? 0 : RETARDO_TIP
}

export function tipAbierto() {
  abiertos++
}

export function tipCerrado() {
  abiertos = Math.max(0, abiertos - 1)
  ultimoCierre = Date.now()
}
