'use client'

/**
 * El botón de llamar: número grande + flechita con las otras vías.
 *
 * De serie va la vía D (`kdeconnect-cli --share`), que no depende de que Chrome
 * deje saltar a una aplicación externa. El desplegable existe **por si acaso**:
 * si un día D deja de responder, se cambia y se recuerda, en vez de quedarse
 * sin poder llamar a mitad de tanda. Ver `src/lib/marcar.ts`.
 *
 * ⚠️ La vía A es un <a href="tel:">, no un botón. No es lo mismo que B aunque
 *    lo parezca: el navegador trata distinto seguir un enlace y que el código
 *    cambie `location`. Por eso el control principal se pinta como enlace o
 *    como botón según la vía elegida, en vez de unificarlo.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  POR_CLAVE,
  guardarVia,
  marcar,
  suscribirVia,
  viaActual,
  viaEnServidor,
  viaValida,
  viasDe,
  type ViaMarcado,
} from '@/lib/marcar'
import { guardarClave, leerClave, probarAyudante } from '@/lib/ayudante'

const MONO = 'font-f-mono'

/** El número es el botón más grande de la pantalla: claro sobre oscuro, como
 *  en el rediseño de Claude Design (22/10/2026). */
const NUMERO =
  'flex flex-1 cursor-pointer flex-col items-start justify-center gap-0.5 rounded-l-[10px] bg-f-tinta px-[18px] ' +
  'text-f-panel no-underline hover:bg-f-numero-hover disabled:cursor-wait'

const FLECHITA =
  'flex w-[34px] flex-none cursor-pointer items-center justify-center rounded-r-[10px] border-l border-f-flecha-borde ' +
  'bg-f-flecha text-[12px] text-f-flecha-tinta hover:bg-f-flecha-hover'

export function BotonLlamar({
  telefonoE164,
  etiqueta,
  onAviso,
  enNube = false,
}: {
  /** Sin el «+»: como viene de la base. */
  telefonoE164: string
  /** El número tal y como lo enseña Google, para leerlo mejor. */
  etiqueta: string
  onAviso: (texto: string, tono: 'verde' | 'rojo') => void
  /**
   * En la nube (Vercel) el servidor no tiene KDE Connect: se ofrecen el
   * ayudante del PC (vía E, de serie) y el enlace `tel:`.
   */
  enNube?: boolean
}) {
  const caja = useRef<HTMLDivElement>(null)
  const [abierto, setAbierto] = useState(false)
  const [marcando, setMarcando] = useState(false)

  // El servidor pinta siempre la vía de serie y el cliente la que haya
  // guardada; React reconcilia la diferencia después de hidratar.
  const viaGuardada = useSyncExternalStore(suscribirVia, viaActual, viaEnServidor)
  const via: ViaMarcado = viaValida(viaGuardada, enNube)
  const vias = viasDe(enNube)
  const [clave, setClave] = useState('')
  const [probando, setProbando] = useState(false)

  const tel = `+${telefonoE164}`
  const actual = POR_CLAVE.get(via)!

  // Cerrar al pinchar fuera o con Esc. Es un menú transitorio: no tiene sentido
  // volver a la ficha y encontrárselo abierto.
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: MouseEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAbierto(false)
    }
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', fuera)
      document.removeEventListener('keydown', escape)
    }
  }, [abierto])

  async function llamar() {
    if (marcando) return
    setMarcando(true)
    const r = await marcar(tel, via)
    onAviso(r.mensaje, r.ok ? 'verde' : 'rojo')
    setMarcando(false)
  }

  function abrirMenu() {
    if (!abierto && enNube) setClave(leerClave())
    setAbierto((v) => !v)
  }

  async function guardarYProbar() {
    const limpia = clave.trim()
    guardarClave(limpia)
    setProbando(true)
    const r = await probarAyudante(limpia)
    setProbando(false)
    onAviso(r.mensaje, r.tipo === 'ok' ? 'verde' : 'rojo')
  }

  function elegir(nueva: ViaMarcado) {
    guardarVia(nueva)
    setAbierto(false)
    onAviso(`Marcarás con la vía ${POR_CLAVE.get(nueva)!.letra}. Se recuerda.`, 'verde')
  }

  // C, D y E acaban marcando en el móvil enlazado; A y B, con el handler de tel:.
  const alMovil = actual.enServidor || via === 'ayudante'
  const rotulo = alMovil ? '📱 Llamar desde el móvil' : `📞 Llamar · ${actual.etiqueta}`
  const contenido = (
    <>
      <span className="text-[12px] font-semibold text-f-rotulo">{marcando ? 'Enviando al móvil…' : rotulo}</span>
      <span className={`${MONO} text-[28px] leading-[1.1] font-semibold tracking-[.01em]`}>{etiqueta}</span>
    </>
  )

  return (
    <div ref={caja} className="relative flex flex-1 items-stretch">
      {alMovil ? (
        <button type="button" onClick={llamar} disabled={marcando} className={NUMERO}>
          {contenido}
        </button>
      ) : (
        <a href={`tel:${tel}`} onClick={() => onAviso(`Abriendo el marcador con ${tel}`, 'verde')} className={NUMERO}>
          {contenido}
        </a>
      )}

      <button
        type="button"
        onClick={abrirMenu}
        title={`Vía ${actual.letra} · ${actual.etiqueta}. Pulsa para cambiarla.`}
        aria-label="Cambiar vía de marcado"
        aria-expanded={abierto}
        className={FLECHITA}
      >
        {abierto ? '▴' : '▾'}
      </button>

      {abierto && (
        <div className="absolute top-full left-0 z-20 mt-2 flex w-[320px] flex-col rounded-[10px] border border-f-linea-2 bg-f-alto-2 p-1.5 shadow-[0_16px_40px_var(--sombra)]">
          <span className="px-2.5 pt-1.5 pb-1 text-[12px] text-f-tenue">Vía de marcado</span>
          {vias.map((v) => (
            <button
              key={v.clave}
              type="button"
              onClick={() => elegir(v.clave)}
              className="flex cursor-pointer items-start gap-2.5 rounded-[7px] px-2.5 py-2 text-left hover:bg-f-alto-3"
            >
              <span className="w-3.5 flex-none text-[13px] text-f-si">{v.clave === via ? '✓' : ''}</span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[13px] text-f-tinta">
                  {v.letra} · {v.etiqueta}
                </span>
                <span className={`${MONO} text-[11px] text-f-tenue`}>{v.detalle}</span>
              </span>
            </button>
          ))}
          {enNube && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void guardarYProbar()
              }}
              className="mt-1 flex flex-col gap-1.5 border-t border-f-linea-2 px-2.5 pt-2.5 pb-1.5"
            >
              <label htmlFor="clave-ayudante" className="text-[12px] text-f-tenue">
                Clave del ayudante (la que mostró <span className={MONO}>instalar.sh</span>)
              </label>
              <div className="flex gap-1.5">
                <input
                  id="clave-ayudante"
                  type="password"
                  autoComplete="off"
                  value={clave}
                  onChange={(e) => setClave(e.target.value)}
                  className={`${MONO} min-w-0 flex-1 rounded-[7px] border border-f-linea-2 bg-f-panel px-2 py-1 text-[12px] text-f-tinta`}
                />
                <button
                  type="submit"
                  disabled={probando}
                  className="flex-none cursor-pointer rounded-[7px] border border-f-linea-2 bg-f-alto-3 px-2.5 text-[12px] font-semibold text-f-tinta disabled:cursor-wait"
                >
                  {probando ? 'Probando…' : 'Guardar y probar'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  )
}
