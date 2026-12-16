'use client'

/**
 * Panel de llamada (lienzo «PanelLlamada», 12/12/2026). Sustituye a
 * `ficha/toque.tsx` y conserva sus reglas:
 *
 * - ELEGIR NO GUARDA: pulsar un resultado lo selecciona y rellena el próximo
 *   paso con su cadencia; «Guardar» escribe.
 * - Los de salida piden dos pulsaciones del mismo botón o tecla; la segunda
 *   guarda y pasa al siguiente. El «¿Seguro?» se desarma solo a los 4 s.
 * - ⌘/Ctrl + Intro es «Guardar y →», también desde las notas.
 *
 * Nuevo en v2: grupos por quién contestó, canal, hora opcional y «qué harás»,
 * próximo paso obligatorio fuera de las salidas, e «Interesado» abre el
 * ticket Sin web y lleva a «Agendar la videollamada».
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { GRUPOS_PANEL, PELIGROSOS, POR_CODIGO, RAPIDOS, proximaFechaPorDefecto } from '@/lib/resultados'
import type { Negocio } from '@/lib/negocio'
import type { WebMejorable } from '@/lib/web-mejorable'
import { BotonLlamar } from '@/components/ficha/llamar'
import { BotonWebMejorable, CajonWebMejorable, type Tono } from '@/components/ficha/web-mejorable'
import { Ic } from './ic'

const ESPERA_CONFIRMAR = 4000
const CANALES = [
  ['llamada', 'Llamada'],
  ['whatsapp', 'WhatsApp'],
  ['videollamada', 'Videollamada'],
  ['email', 'Email'],
] as const
type Canal = (typeof CANALES)[number][0]

const ISO = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' })
const hoyISO = () => ISO.format(new Date())
function masDias(n: number): string {
  const d = new Date(`${hoyISO()}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
function masMes(): string {
  const d = new Date(`${hoyISO()}T12:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() + 1)
  return d.toISOString().slice(0, 10)
}

export function PanelLlamada({
  negocio,
  enlaceSiguiente,
  avisar,
  webMejorable,
  webSugerida,
}: {
  negocio: Negocio
  enlaceSiguiente: string | null
  avisar: (texto: string, tono: Tono) => void
  webMejorable: WebMejorable | null
  webSugerida: string | null
}) {
  const router = useRouter()
  const fechaRef = useRef<HTMLInputElement>(null)
  const [elegido, setElegido] = useState<string | null>(null)
  const [armado, setArmado] = useState<string | null>(null)
  const [canal, setCanal] = useState<Canal>('llamada')
  const [notas, setNotas] = useState('')
  const [fecha, setFecha] = useState('')
  const [hora, setHora] = useState('')
  const [accion, setAccion] = useState('')
  const [error, setError] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [marcaWeb, setMarcaWeb] = useState(webMejorable)
  const [cajon, setCajon] = useState(false)
  const cerrarCajon = useCallback(() => setCajon(false), [])

  useEffect(() => {
    if (!armado) return
    const t = setTimeout(() => setArmado(null), ESPERA_CONFIRMAR)
    return () => clearTimeout(t)
  }, [armado])

  const guardarRef = useRef<(avanzar?: boolean, forzado?: string) => void>(() => {})

  const elegir = useCallback(
    (codigo: string) => {
      if (!POR_CODIGO.has(codigo)) return
      if (PELIGROSOS.has(codigo)) {
        if (armado !== codigo) {
          setArmado(codigo)
          setElegido(null)
          setError(false)
          return
        }
        setArmado(null)
        guardarRef.current(true, codigo)
        return
      }
      setElegido(codigo)
      setArmado(null)
      setError(false)
      setFecha(proximaFechaPorDefecto(codigo) ?? '')
      setAccion(POR_CODIGO.get(codigo)?.accion ?? '')
    },
    [armado],
  )

  async function guardar(avanzar = false, forzado?: string) {
    const codigo = forzado ?? armado ?? elegido
    if (!codigo || guardando) return
    const r = POR_CODIGO.get(codigo)!
    const salida = PELIGROSOS.has(codigo)
    if (!salida && !fecha) {
      setError(true)
      return
    }
    setGuardando(true)
    try {
      const res = await fetch('/api/interaccion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leadKey: negocio.leadKey,
          resultado: codigo,
          canal,
          notas,
          proximaFecha: salida ? null : fecha,
          proximaHora: salida ? null : hora || null,
          accion: salida ? null : accion,
          nIntentosVisto: negocio.crm.nIntentos,
        }),
      })
      const datos = await res.json()
      if (!res.ok) {
        avisar(datos.error ?? 'No se ha podido guardar.', 'rojo')
        return
      }
      setElegido(null)
      setArmado(null)
      setNotas('')
      setFecha('')
      setHora('')
      setAccion('')
      avisar(`Guardado · ${r.etiqueta}`, salida ? 'rojo' : 'verde')
      if (datos.aviso) avisar(datos.aviso, 'rojo')
      // «Interesado» con ticket nuevo: directo a agendar la videollamada.
      if (datos.ticketId) router.push(`/tickets/${datos.ticketId}?agendar=1`)
      else if (avanzar && enlaceSiguiente) router.push(enlaceSiguiente)
      else router.refresh()
    } catch {
      avisar('No hay conexión con el servidor.', 'rojo')
    } finally {
      setGuardando(false)
    }
  }

  useLayoutEffect(() => {
    guardarRef.current = guardar
  })

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      const d = e.target as HTMLElement | null
      const escribiendo = d?.tagName === 'TEXTAREA' || d?.tagName === 'INPUT'
      if (e.key === 'Escape') {
        if (armado) setArmado(null)
        else if (escribiendo) d?.blur()
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault()
        guardarRef.current(true)
        return
      }
      if (escribiendo || e.metaKey || e.ctrlKey || e.altKey) return
      const r = RAPIDOS.find((x) => x.tecla && x.tecla === e.key)
      if (r) {
        e.preventDefault()
        elegir(r.codigo)
      }
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [elegir, armado])

  const salidaArmada = armado !== null
  const atajos: [string, string][] = [
    ['+2 días', masDias(2)],
    ['+1 semana', masDias(7)],
    ['+1 mes', masMes()],
  ]
  const atajoActivo = atajos.find(([, f]) => f === fecha)?.[0]

  return (
    <aside aria-label="Panel de llamada" style={{ display: 'flex', flexDirection: 'column', gap: 12, position: 'relative', width: '100%' }}>
      {negocio.robinson.estado === 'en_robinson' ? (
        <div className="card" role="alert" style={{ padding: 14, background: 'var(--f-llamada)' }}>
          <div style={{ fontSize: 18, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Ic n="ban" className="tn" />
            En la Lista Robinson
          </div>
          <p className="t3" style={{ fontSize: 13, marginTop: 4 }}>
            Su teléfono figura en la Lista Robinson (consulta del {negocio.robinson.fecha}). No se le llama.
          </p>
        </div>
      ) : negocio.telefonoE164 ? (
        <>
          {negocio.robinson.estado !== 'libre' && (
            <p role="status" className="t2" style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Ic n="ban" t="s" />
              {negocio.robinson.estado === 'caducado'
                ? `Robinson caducado: la última consulta es del ${negocio.robinson.fecha}. Conviene volver a consultarlo.`
                : 'Robinson sin consultar. Llama solo si te pidió que le llamaras.'}
            </p>
          )}
          <BotonLlamar
            telefonoE164={negocio.telefonoE164}
            etiqueta={negocio.telefono ?? `+${negocio.telefonoE164}`}
            onAviso={avisar}
            enNube={!negocio.appLocal}
          />
        </>
      ) : (
        <div className="card" style={{ padding: 14, background: 'var(--f-llamada)' }}>
          <div style={{ fontSize: 18, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Ic n="ban" className="tn" />
            Sin teléfono
          </div>
          <p className="t3" style={{ fontSize: 13, marginTop: 4 }}>No se puede llamar. Descártalo o busca el número por otra vía.</p>
        </div>
      )}

      <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h3 style={{ fontSize: 14, fontWeight: 600 }}>Resultado</h3>
          <span className="tn" style={{ fontSize: 12 }}>pulsa la tecla o el botón</span>
        </div>
        {GRUPOS_PANEL.map((g) => (
          <div key={g}>
            <div className="sh">{g === 'Salida' ? 'Salida · pulsa dos veces' : g}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
              {RAPIDOS.filter((r) => r.grupo === g).map((r) => {
                const salida = PELIGROSOS.has(r.codigo)
                const esArmado = armado === r.codigo
                const esElegido = elegido === r.codigo
                const clase = salida ? (esArmado ? 'btn rb arm' : 'btn rb x') : esElegido ? 'btn rb sel' : 'btn rb'
                const texto = salida
                  ? esArmado
                    ? r.tecla
                      ? `¿Seguro? Pulsa ${r.tecla}`
                      : '¿Seguro? Pulsa otra vez'
                    : r.etiqueta
                  : esElegido
                    ? `✓ ${r.etiqueta}`
                    : r.etiqueta
                return (
                  <button key={r.codigo} type="button" className={clase} aria-pressed={esArmado || esElegido} onClick={() => elegir(r.codigo)}>
                    <span style={{ textAlign: 'left', lineHeight: 1.15 }}>{texto}</span>
                    {r.tecla && <span className="kbd">{r.tecla}</span>}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
        {elegido === 'interesado' && !negocio.tieneWeb && (
          <p className="cs" style={{ fontSize: 12 }}>Al guardar se crea el ticket Sin web y se abre «Agendar la videollamada».</p>
        )}
        <BotonWebMejorable marca={marcaWeb} onAbrir={() => setCajon(true)} />
      </div>

      <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* Los botones arriba de su tarjeta (16/12/2026, ysst): guardar sin bajar. */}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn lg" style={{ flex: 1 }} disabled={(!elegido && !armado) || guardando} onClick={() => guardar(false)}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </button>
          {!salidaArmada && enlaceSiguiente && (
            <button type="button" className="btn p lg" style={{ flex: 1.4 }} disabled={!elegido || guardando} onClick={() => guardar(true)}>
              Guardar y →
              <span className="kbd" style={{ color: 'inherit', borderColor: 'currentColor', opacity: 0.6 }}>⌘ ↵</span>
            </button>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <span className="sh" style={{ margin: 0 }}>Canal</span>
          <div className="seg" role="group" aria-label="Canal">
            {CANALES.map(([k, etiqueta]) => (
              <button key={k} type="button" className={canal === k ? 'on' : ''} aria-pressed={canal === k} onClick={() => setCanal(k)}>
                {etiqueta}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="sh" style={{ display: 'block' }} htmlFor="notas">Notas</label>
          <textarea
            id="notas"
            className="inp"
            rows={3}
            placeholder="Qué ha dicho, con quién has hablado, cuándo volver…"
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
          />
        </div>
        {!salidaArmada && (
          <div>
            <div className="sh" style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Próximo paso</span>
              <span>obligatorio</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 6 }}>
              {atajos.map(([etiqueta, f]) => (
                <button
                  key={etiqueta}
                  type="button"
                  className={atajoActivo === etiqueta ? 'pill on' : 'pill'}
                  onClick={() => {
                    setFecha(f)
                    setError(false)
                  }}
                >
                  {etiqueta}
                </button>
              ))}
              <button
                type="button"
                className={fecha && !atajoActivo ? 'pill on' : 'pill'}
                onClick={() => {
                  const el = fechaRef.current
                  if (!el) return
                  el.focus()
                  try {
                    el.showPicker?.()
                  } catch {}
                }}
              >
                Elegir…
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: 6 }}>
              <input
                ref={fechaRef}
                type="date"
                className={error ? 'inp mono err' : 'inp mono'}
                aria-label="Fecha"
                min={hoyISO()}
                value={fecha}
                onChange={(e) => {
                  setFecha(e.target.value)
                  setError(false)
                }}
              />
              <input
                className="inp mono"
                aria-label="Hora (opcional)"
                placeholder="hh:mm (opcional)"
                inputMode="numeric"
                maxLength={5}
                value={hora}
                onChange={(e) => setHora(e.target.value)}
              />
            </div>
            <input className="inp" aria-label="Qué harás" value={accion} onChange={(e) => setAccion(e.target.value)} style={{ marginTop: 6 }} />
            {error && (
              <p className="cn" role="alert" style={{ fontSize: 12, marginTop: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Ic n="alert" t="s" />
                Falta el próximo paso
              </p>
            )}
          </div>
        )}
      </div>

      {cajon && (
        <CajonWebMejorable
          leadKey={negocio.leadKey}
          marca={marcaWeb}
          webSugerida={webSugerida}
          onCerrar={cerrarCajon}
          onCambio={setMarcaWeb}
          avisar={avisar}
        />
      )}
    </aside>
  )
}
