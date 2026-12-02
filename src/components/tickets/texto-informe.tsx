/**
 * Pinta el Markdown de un informe sin dependencias: títulos, párrafos y
 * negritas; listas con sus saltos de línea; tablas y bloques de código, tal
 * cual en un `<pre>`. No pretende ser un intérprete de Markdown: los informes
 * los escribe Claude con un formato fijo y se leen bien así. Nunca se inyecta
 * HTML (`dangerouslySetInnerHTML`).
 */

import { Fragment } from 'react'

/** «texto **negrita** texto» → nodos, sin interpretar nada más. */
function enLinea(texto: string) {
  return texto.split(/(\*\*[^*\n]+\*\*)/g).map((trozo, i) =>
    trozo.startsWith('**') && trozo.endsWith('**') && trozo.length > 4 ? (
      <strong key={i} className="font-semibold text-tinta">
        {trozo.slice(2, -2)}
      </strong>
    ) : (
      <Fragment key={i}>{trozo}</Fragment>
    ),
  )
}

type Bloque = { tipo: 'titulo'; nivel: number; texto: string } | { tipo: 'pre'; texto: string } | { tipo: 'parrafo'; texto: string }

const RE_TITULO = /^(#{1,6})\s+(.*)$/
/** Tabla: en monoespaciada para que las columnas cuadren (se desliza en el
 *  móvil). Las listas van como párrafo con sus saltos: así ajustan al ancho. */
const esTabla = (lineas: string[]) => lineas.length > 1 && lineas.every((l) => /^\s*\|/.test(l))

function trocear(md: string): Bloque[] {
  const bloques: Bloque[] = []
  const lineas = md.replace(/\r\n?/g, '\n').split('\n')
  let i = 0
  while (i < lineas.length) {
    const l = lineas[i]
    if (l.trim() === '') {
      i++
      continue
    }
    // Bloque de código: hasta la valla de cierre.
    if (/^\s*```/.test(l)) {
      const dentro: string[] = []
      i++
      while (i < lineas.length && !/^\s*```/.test(lineas[i])) dentro.push(lineas[i++])
      i++
      bloques.push({ tipo: 'pre', texto: dentro.join('\n') })
      continue
    }
    const t = l.match(RE_TITULO)
    if (t) {
      bloques.push({ tipo: 'titulo', nivel: t[1].length, texto: t[2].replace(/\*\*/g, '') })
      i++
      continue
    }
    // Párrafo (o tabla/lista): hasta la próxima línea vacía, título o valla.
    const grupo: string[] = []
    while (i < lineas.length && lineas[i].trim() !== '' && !RE_TITULO.test(lineas[i]) && !/^\s*```/.test(lineas[i])) {
      grupo.push(lineas[i++])
    }
    bloques.push(esTabla(grupo) ? { tipo: 'pre', texto: grupo.join('\n') } : { tipo: 'parrafo', texto: grupo.join('\n') })
  }
  return bloques
}

export function TextoInforme({ md }: { md: string }) {
  return (
    <div className="flex max-w-[72ch] flex-col gap-2.5 text-[14px] leading-relaxed text-tinta-2">
      {trocear(md).map((b, i) =>
        b.tipo === 'titulo' ? (
          <p
            key={i}
            className={
              b.nivel <= 1
                ? 'm-0 mt-1 text-[16px] font-semibold text-balance text-tinta first:mt-0'
                : 'm-0 mt-2 text-[14.5px] font-semibold text-balance text-tinta first:mt-0'
            }
          >
            {b.texto}
          </p>
        ) : b.tipo === 'pre' ? (
          <pre
            key={i}
            className="m-0 overflow-x-auto rounded-[6px] border border-borde-fila bg-lienzo px-3 py-2 font-mono text-[12.5px] leading-relaxed whitespace-pre text-tinta-2"
          >
            {b.texto}
          </pre>
        ) : (
          <p key={i} className="m-0 whitespace-pre-line text-pretty">
            {enLinea(b.texto)}
          </p>
        ),
      )}
    </div>
  )
}
