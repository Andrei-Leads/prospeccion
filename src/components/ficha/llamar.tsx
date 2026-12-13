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
import { Ic } from '@/components/v2/ic'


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
  // Rediseño v2 (12/12/2026, lienzo «PanelLlamada»): tarjeta con el número,
  // la flecha de la vía y «Copiar» debajo.
  const alMovil = actual.enServidor || via === 'ayudante'
  const [copiado, setCopiado] = useState(false)
  const estiloNumero: React.CSSProperties = {
    flex: 1, height: 'auto', padding: '12px 16px', flexDirection: 'column', alignItems: 'flex-start', gap: 4,
    borderRadius: '6px 0 0 6px', background: 'var(--f-alto-2)', textDecoration: 'none',
  }
  const contenido = (
    <>
      <span className="mono" style={{ fontSize: 28, fontWeight: 500, letterSpacing: '.01em', color: 'var(--f-tinta)' }}>{etiqueta}</span>
      <span className="t3" style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <Ic n={alMovil ? 'mobile' : 'phone'} t="s" />
        {marcando ? 'Enviando al móvil…' : alMovil ? 'Llamar desde el móvil' : `Llamar · ${actual.etiqueta}`}
      </span>
    </>
  )

  return (
    <div ref={caja} className="card" style={{ padding: 14, background: 'var(--f-llamada)', position: 'relative' }}>
      <div style={{ display: 'flex' }}>
        {alMovil ? (
          <button type="button" onClick={llamar} disabled={marcando} className="btn" style={estiloNumero}>
            {contenido}
          </button>
        ) : (
          <a href={`tel:${tel}`} onClick={() => onAviso(`Abriendo el marcador con ${tel}`, 'verde')} className="btn" style={estiloNumero}>
            {contenido}
          </a>
        )}
        <button
          type="button"
          className="btn"
          onClick={abrirMenu}
          aria-label="Vía de marcado"
          aria-expanded={abierto}
          title={`Vía ${actual.letra} · ${actual.etiqueta}`}
          style={{ height: 'auto', width: 40, padding: 0, borderLeft: 0, borderRadius: '0 6px 6px 0', background: 'var(--f-alto-2)' }}
        >
          <Ic n="down" />
        </button>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', marginTop: 8 }}>
        <button
          type="button"
          className="btn g sm"
          onClick={() => {
            navigator.clipboard?.writeText(tel).catch(() => {})
            setCopiado(true)
            setTimeout(() => setCopiado(false), 1500)
          }}
        >
          <Ic n={copiado ? 'check' : 'copy'} t="s" />
          {copiado ? 'Copiado' : 'Copiar'}
        </button>
      </div>

      {abierto && (
        <div className="float" role="menu" aria-label="Vía de marcado" style={{ position: 'absolute', top: 96, right: 14, width: 360, maxWidth: 'calc(100% - 28px)', padding: 6, zIndex: 6 }}>
          <div className="lbl" style={{ padding: '6px 10px' }}>Vía de marcado</div>
          {[...vias].sort((a, b) => a.letra.localeCompare(b.letra)).map((v) => (
            <button
              key={v.clave}
              type="button"
              className="vi"
              role="menuitemradio"
              aria-checked={v.clave === via}
              onClick={() => elegir(v.clave)}
              style={v.clave === via ? { background: 'var(--f-alto-2)' } : undefined}
            >
              <span className="mono tn">{v.letra}</span>
              <span className="cs">{v.clave === via ? <Ic n="check" t="s" /> : null}</span>
              <span>
                {v.etiqueta}
                <span className="mono tn" style={{ display: 'block', fontSize: 11 }}>
                  {v.clave === 'enlace' ? `tel:${telefonoE164.replace(/^34/, '')} · ${v.detalle}` : v.detalle}
                </span>
              </span>
            </button>
          ))}
          {enNube && (
            <>
              <div className="sep" style={{ margin: '6px 0' }} />
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void guardarYProbar()
                }}
                style={{ padding: '6px 10px 8px', display: 'flex', flexDirection: 'column', gap: 6 }}
              >
                <label className="tn" style={{ fontSize: 12 }} htmlFor="clave-ayudante">
                  Clave del ayudante (la que mostró instalar.sh)
                </label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    id="clave-ayudante"
                    type="password"
                    autoComplete="off"
                    className="inp mono"
                    value={clave}
                    onChange={(e) => setClave(e.target.value)}
                    style={{ height: 32 }}
                  />
                  <button type="submit" className="btn sm" disabled={probando} style={{ height: 32, whiteSpace: 'nowrap' }}>
                    {probando ? 'Probando…' : 'Guardar y probar'}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      )}
    </div>
  )
}
