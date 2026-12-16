'use client'

/**
 * Detalle de un ticket. De arriba abajo, en el orden en que se usa:
 *   1. Quién es (nombre, web, teléfono, email de contacto, enlace a la ficha).
 *   2. «Ahora»: lo único que hay que hacer en esta etapa (copiar el comando
 *      para Claude, copiar y marcar el email, llamar…).
 *   3. Los movimientos que hace Ysst a mano. Los cierres (no interesado,
 *      descartado, cliente) piden confirmación porque son definitivos.
 *   4. Informes, con todas sus versiones; historial y tareas de Claude.
 *
 * Todo movimiento lleva la versión que se pintó: si otra pestaña (o Claude)
 * movió el ticket antes, la base responde 409 y la pantalla se recarga.
 */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { CheckIcon, ChevronRightIcon, CopyIcon, EuroIcon, ExternalLinkIcon, MailIcon, PencilIcon, PhoneIcon, SendIcon, TriangleAlertIcon } from 'lucide-react'
import {
  diaLlamar,
  diaMadrid,
  estaAbierta,
  ETIQUETA_ESTADO_EMAIL,
  ETIQUETA_ESTADO_TAREA,
  ETIQUETA_INFORME,
  ETIQUETA_TAREA,
  etiquetaActor,
  INFO_ETAPA,
  LIMITES_EMAIL,
  movimientosManuales,
  partesEmail,
  tieneLineaDeBaja,
  TIPOS_INFORME,
  type DetalleTicket as Detalle,
  type Etapa,
  type Informe,
  type TareaResumen,
  type TipoInforme,
  type TipoTarea,
} from '@/lib/tickets'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { CabeceraTickets } from './cabecera'
import {
  avisarError,
  comandoTarea,
  CONFIRMAR,
  copiarTexto,
  diaConSemana,
  diasDesde,
  dominio,
  fechaCorta,
  fechaHora,
  hrefWeb,
  postApi,
  TONO_ETAPA,
} from './comun'
import { TextoInforme } from './texto-informe'
import { cn } from '@/lib/utils'

const MONO = 'font-mono'
const ROTULO = 'm-0 text-[12px] font-semibold tracking-[.02em] text-tenue-2'

type Refrescar = () => void

/** «hoy» o «hace 3 días». */
const haceTanto = (fecha: string, ahora: string) => {
  const d = diasDesde(fecha, ahora)
  return d === 'hoy' ? d : `hace ${d}`
}

export function DetalleTicket({
  ticket: t,
  ahora,
  clienteId = null,
}: {
  ticket: Detalle
  ahora: string
  /** Cerrado como «Cliente»: su ficha en «Clientes», si ya existe (fase 4). */
  clienteId?: number | null
}) {
  const router = useRouter()
  const refrescar = () => router.refresh()
  const abierto = estaAbierta(t.etapa)

  // Abrir un ticket que el sistema pasó a «Llamar» es haber visto el aviso.
  const avisoPendiente = t.etapa === 'llamar' && !t.avisoVisto
  // Si falla, se dice: si no, la alerta volvería sin explicación.
  useEffect(() => {
    if (!avisoPendiente) return
    let vivo = true
    void postApi(`/api/tickets/${t.id}/aviso-visto`).then((r) => {
      if (vivo && !r.ok) {
        toast.error('No se pudo marcar el aviso como visto', {
          description: `${r.error} El aviso seguirá en el tablero hasta que se guarde.`,
        })
      }
    })
    return () => {
      vivo = false
    }
  }, [avisoPendiente, t.id])

  const web = dominio(t.lead.website)
  const desde = t.ultimoEvento?.fecha ?? t.actualizadoAt

  return (
    <main className="min-h-dvh bg-lienzo pb-[calc(env(safe-area-inset-bottom)+2.5rem)] text-tinta">
      <CabeceraTickets
        volver={abierto ? { href: '/tickets', texto: 'Tablero' } : { href: '/tickets/cerrados', texto: 'Cerrados' }}
        pestanas={false}
      >
        <span className={`${MONO} text-[12px] text-apagado`}>#{t.id}</span>
      </CabeceraTickets>

      <div className="mx-auto grid max-w-[1120px] gap-6 px-4 pt-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
        <div className="flex min-w-0 flex-col gap-5">
          {/* ------------------------------------------------ Quién es */}
          <section className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className={cn('rounded-[4px] border px-2 py-0.5 text-[12.5px] font-medium', TONO_ETAPA[t.etapa])}>
                {INFO_ETAPA[t.etapa].etiqueta}
              </span>
              <span className={`${MONO} text-[12px] text-tenue-2`}>
                {abierto ? `${diasDesde(desde, ahora)} en esta etapa` : t.cerradoAt ? `cerrado el ${fechaCorta(t.cerradoAt)}` : ''}
              </span>
            </div>
            <h1 className="m-0 text-[24px] leading-tight font-bold tracking-[-.015em] text-balance sm:text-[28px]">
              {t.lead.title ?? t.leadKey}
            </h1>
            <p className="m-0 text-[14px] text-tenue">
              {[t.lead.ciudad, t.lead.nicho].filter(Boolean).join(' · ') || '—'}
              {t.lead.reviewRating != null && t.lead.reviewCount ? (
                <span className="text-tenue-2">
                  {' · '}
                  <span className="text-ambar">★</span> {t.lead.reviewRating.toFixed(1).replace('.', ',')} ({t.lead.reviewCount})
                </span>
              ) : null}
            </p>
            <div className="mt-1 flex flex-wrap gap-2">
              {t.lead.website && web && (
                <a
                  href={hrefWeb(t.lead.website)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${MONO} inline-flex h-9 max-w-full items-center gap-1.5 rounded-[6px] border border-azul-borde bg-azul-fondo px-3 text-[13px] text-enlace no-underline hover:border-enlace`}
                >
                  <span className="truncate">{web}</span>
                  <ExternalLinkIcon aria-hidden className="size-3.5 flex-none" />
                </a>
              )}
              {t.lead.phone && (
                <a
                  href={`tel:${t.lead.phone.replace(/\s/g, '')}`}
                  className={`${MONO} inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-borde-fuerte px-3 text-[13px] text-tinta-2 no-underline hover:border-tenue-2`}
                >
                  <PhoneIcon aria-hidden className="size-3.5" />
                  {t.lead.phone}
                </a>
              )}
              <Link
                href={`/negocio/${encodeURIComponent(t.leadKey)}?seccion=con-web`}
                className="inline-flex h-9 items-center rounded-[6px] border border-borde-suave px-3 text-[13px] text-tenue no-underline hover:border-borde-fuerte hover:text-tinta"
              >
                Ficha del lead
              </Link>
            </div>
            <EmailContacto t={t} refrescar={refrescar} />
          </section>

          {/* ------------------------------------------------ Ahora */}
          <Ahora t={t} ahora={ahora} refrescar={refrescar} clienteId={clienteId} />

          {/* ------------------------------------------------ Mover */}
          {abierto && <Movimientos t={t} refrescar={refrescar} />}

          {/* ------------------------------------------------ Informes */}
          <Informes informes={t.informesCompletos} />
        </div>

        <aside className="flex min-w-0 flex-col gap-6">
          <Historial t={t} />
          {t.tareas.length > 0 && <Tareas tareas={t.tareas} />}
        </aside>
      </div>
    </main>
  )
}

/* ================================================================ Email de contacto */

const TONO_ESTADO_EMAIL: Record<NonNullable<Detalle['emailEstado']>, string> = {
  apto: 'text-verde-tinta',
  sin_email: 'text-rojo-tinta',
  en_robinson: 'text-rojo-tinta',
  sin_consultar: 'text-ambar',
}

/**
 * Email del negocio guardado en el ticket (0005, 07/12/2026). Lo rellena
 * `/analizar-web`; aquí se ve, se copia y se corrige a mano. Corregirlo lo deja
 * «Robinson sin comprobar».
 */
function EmailContacto({ t, refrescar }: { t: Detalle; refrescar: Refrescar }) {
  const [editando, setEditando] = useState(false)
  const [valor, setValor] = useState(t.emailContacto ?? '')
  const [guardando, setGuardando] = useState(false)
  const abierto = estaAbierta(t.etapa)

  async function copiar() {
    if (!t.emailContacto) return
    if (await copiarTexto(t.emailContacto)) toast.success('Email copiado')
    else toast.error('No se pudo copiar', { description: 'Selecciona el texto y cópialo a mano.' })
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault()
    setGuardando(true)
    const r = await postApi(`/api/tickets/${t.id}/email-contacto`, { email: valor })
    setGuardando(false)
    if (!r.ok) return avisarError(r, refrescar)
    toast.success(valor.trim() ? 'Email guardado' : 'Email quitado', {
      description: valor.trim() ? 'Comprueba la Lista Robinson antes de enviar.' : undefined,
    })
    setEditando(false)
    refrescar()
  }

  if (editando)
    return (
      <form onSubmit={guardar} className="mt-1 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="email-contacto">
          Email de contacto
        </label>
        <Input
          id="email-contacto"
          type="email"
          inputMode="email"
          autoComplete="off"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          maxLength={254}
          placeholder="nombre@negocio.com (vacío = sin email)"
          className={`${MONO} h-9 w-full max-w-[22rem] bg-lienzo text-base sm:text-sm`}
        />
        <Button type="button" variant="outline" className="h-9" onClick={() => setEditando(false)} disabled={guardando}>
          Cancelar
        </Button>
        <Button type="submit" className="h-9" disabled={guardando || valor.trim() === (t.emailContacto ?? '')}>
          <CheckIcon aria-hidden />
          {guardando ? 'Guardando…' : 'Guardar'}
        </Button>
      </form>
    )

  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {t.emailContacto ? (
        <button
          type="button"
          onClick={copiar}
          title="Copiar el email"
          className={`${MONO} inline-flex h-9 max-w-full items-center gap-1.5 rounded-[6px] border border-borde-fuerte px-3 text-[13px] text-tinta-2 hover:border-tenue-2`}
        >
          <MailIcon aria-hidden className="size-3.5 flex-none" />
          <span className="truncate">{t.emailContacto}</span>
          <CopyIcon aria-hidden className="size-3.5 flex-none text-apagado" />
        </button>
      ) : (
        <span className="inline-flex h-9 items-center gap-1.5 text-[13px] text-apagado">
          <MailIcon aria-hidden className="size-3.5" />
          {t.emailEstado ? 'Sin email' : 'Email aún sin buscar'}
        </span>
      )}
      {t.emailEstado && (
        <span className={cn('text-[12.5px]', TONO_ESTADO_EMAIL[t.emailEstado])}>{ETIQUETA_ESTADO_EMAIL[t.emailEstado]}</span>
      )}
      {t.emailFuente && /^https?:\/\//.test(t.emailFuente) ? (
        <a
          href={t.emailFuente}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[12.5px] text-tenue-2 underline-offset-2 hover:underline"
        >
          fuente
        </a>
      ) : t.emailFuente ? (
        <span className="text-[12.5px] text-tenue-2">{t.emailFuente}</span>
      ) : null}
      {abierto && (
        <Button
          variant="ghost"
          className="h-8 px-2 text-[12.5px]"
          onClick={() => {
            setValor(t.emailContacto ?? '')
            setEditando(true)
          }}
        >
          <PencilIcon aria-hidden />
          {t.emailContacto ? 'Cambiar' : 'Añadir'}
        </Button>
      )}
    </div>
  )
}

/* ================================================================ Ahora */

function Panel({ titulo, tono = 'normal', children }: { titulo: string; tono?: 'normal' | 'aviso' | 'error'; children: React.ReactNode }) {
  return (
    <section
      aria-label={titulo}
      className={cn(
        'flex flex-col gap-3 rounded-[8px] border px-4 py-3.5',
        tono === 'aviso'
          ? 'border-naranja-halo bg-naranja-fondo'
          : tono === 'error'
            ? 'border-peligro-borde bg-rojo-fondo'
            : 'border-borde-suave bg-card',
      )}
    >
      <h2 className={ROTULO}>{titulo}</h2>
      {children}
    </section>
  )
}

/** Un comando para pegar en Claude Code, con su botón de copiar. */
function Comando({ comando, antes }: { comando: string; antes?: () => Promise<boolean> }) {
  const [copiado, setCopiado] = useState(false)
  useEffect(() => {
    if (!copiado) return
    const id = setTimeout(() => setCopiado(false), 1800)
    return () => clearTimeout(id)
  }, [copiado])

  async function copiar() {
    // Primero el portapapeles, dentro del gesto; luego, si hace falta, la API.
    const ok = await copiarTexto(comando)
    if (antes && !(await antes())) return
    if (ok) {
      setCopiado(true)
      toast.success(`Copiado: ${comando}`, { description: 'Pégalo en Claude Code.' })
    } else {
      toast.error('No se pudo copiar', { description: `Selecciónalo y cópialo a mano: ${comando}`, duration: 12_000 })
    }
  }

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <code
        className={`${MONO} min-w-0 flex-1 truncate rounded-[6px] border border-borde-suave bg-lienzo px-3 py-2 text-[13px] text-tinta select-all`}
      >
        {comando}
      </code>
      <Button onClick={copiar} className="h-9 flex-none" aria-live="polite">
        {copiado ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
        {copiado ? 'Copiado' : 'Copiar comando'}
      </Button>
    </div>
  )
}

const ultimo = (informes: Informe[], tipo: TipoInforme) =>
  informes.filter((i) => i.tipo === tipo).sort((a, b) => b.version - a.version)[0] ?? null

const tareaViva = (tareas: TareaResumen[], tipo: TipoTarea) =>
  tareas.find((x) => x.tipo === tipo && (x.estado === 'pendiente' || x.estado === 'en_curso')) ?? null

const ultimaTarea = (tareas: TareaResumen[], tipo: TipoTarea) => tareas.find((x) => x.tipo === tipo) ?? null

/** El paso de Claude de esta etapa: comando si hay tarea viva; si falló del todo, reencolar. */
function PasoClaude({
  t,
  tipo,
  ahora,
  refrescar,
  explica,
}: {
  t: Detalle
  tipo: TipoTarea
  ahora: string
  refrescar: Refrescar
  explica: string
}) {
  const viva = tareaViva(t.tareas, tipo)
  const ult = ultimaTarea(t.tareas, tipo)
  const comando = comandoTarea(tipo, t.leadKey)

  if (viva?.estado === 'en_curso') {
    const minutos = viva.tomadaAt ? Math.floor((Date.parse(ahora) - Date.parse(viva.tomadaAt)) / 60_000) : null
    return (
      <p className="m-0 text-[14px] text-pretty text-tinta-2">
        {viva.tomadaPor ? etiquetaActor(viva.tomadaPor) : 'Claude'} está con ello
        {minutos != null && minutos >= 0 ? ` desde hace ${minutos} min` : ''}.
        {minutos != null && minutos > 45 && (
          <span className="text-naranja-tinta">
            {' '}
            Lleva más de 45 minutos: la próxima vez que Claude tome una tarea se reintentará.
          </span>
        )}
      </p>
    )
  }

  return (
    <>
      {ult?.error && (
        <p className="m-0 flex gap-2 text-[13.5px] text-pretty text-rojo-tinta">
          <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 flex-none" />
          <span>
            {/* Cancelada al mover el ticket a mano (tablero): no es un fallo de Claude. */}
            {ult.error.startsWith('Cancelada')
              ? ult.error
              : `${ult.estado === 'error' ? 'Falló tras 3 intentos' : `Falló el intento ${ult.intentos}`}: ${ult.error}`}
          </span>
        </p>
      )}
      <p className="m-0 text-[14px] text-pretty text-tinta-2">{explica}</p>
      <Comando
        comando={comando}
        antes={
          viva
            ? undefined
            : async () => {
                const r = await postApi(`/api/tickets/${t.id}/tareas`, { tipo })
                if (!r.ok) {
                  avisarError(r, refrescar)
                  return false
                }
                refrescar()
                return true
              }
        }
      />
      {!viva && (
        <p className="m-0 text-[12.5px] text-apagado">
          Al copiar se vuelve a encargar «{ETIQUETA_TAREA[tipo].toLowerCase()}».
        </p>
      )}
    </>
  )
}

function Ahora({ t, ahora, refrescar, clienteId }: { t: Detalle; ahora: string; refrescar: Refrescar; clienteId: number | null }) {
  switch (t.etapa) {
    case 'nuevo':
      return (
        <Panel titulo="Ahora: arrancar el análisis">
          <PasoClaude
            t={t}
            tipo="analizar"
            ahora={ahora}
            refrescar={refrescar}
            explica="Pega el comando en Claude Code. Al tomarlo, el ticket pasa a «Analizando»; deja un brief corto y el borrador del email."
          />
        </Panel>
      )
    case 'analizando':
      return (
        <Panel titulo="Ahora: Claude analiza la web">
          <PasoClaude t={t} tipo="analizar" ahora={ahora} refrescar={refrescar} explica="El análisis está encargado." />
        </Panel>
      )
    case 'web_analizada':
      return <PanelEmail t={t} refrescar={refrescar} />
    case 'email_enviado': {
      const llamar = t.emailEnviadoAt ? diaConSemana(diaLlamar(diaMadrid(t.emailEnviadoAt))) : null
      return (
        <Panel titulo="Ahora: esperar respuesta">
          <p className="m-0 text-[14px] text-pretty text-tinta-2">
            Email enviado{t.emailEnviadoAt ? ` el ${fechaCorta(t.emailEnviadoAt)}` : ''}.
            {llamar && ` Si no contesta, el ticket pasa solo a «Llamar» el ${llamar}.`} Si responde con interés, pulsa «Le interesa».
          </p>
          <EmailEnviado t={t} refrescar={refrescar} />
        </Panel>
      )
    }
    case 'llamar':
      return (
        <Panel titulo="Ahora: llamar" tono="aviso">
          <p className="m-0 text-[14px] text-pretty text-naranja-sub">
            El email lleva 2 días laborables sin respuesta
            {t.emailEnviadoAt ? ` (enviado el ${fechaCorta(t.emailEnviadoAt)})` : ''}. Llama y anota el resultado en la ficha.
          </p>
          {t.lead.phone && (
            <a
              href={`tel:${t.lead.phone.replace(/\s/g, '')}`}
              className={`${MONO} inline-flex h-11 items-center justify-center gap-2 self-start rounded-[7px] bg-naranja px-4 text-[15px] font-semibold text-sobre-color no-underline transition-transform active:scale-[.97]`}
            >
              <PhoneIcon aria-hidden className="size-4" />
              {t.lead.phone}
            </a>
          )}
          <EmailEnviado t={t} refrescar={refrescar} />
        </Panel>
      )
    case 'interesado': {
      const informe = ultimo(t.informesCompletos, 'construccion')
      if (!informe)
        return (
          <Panel titulo="Ahora: informe completo">
            <PasoClaude
              t={t}
              tipo="informe_completo"
              ahora={ahora}
              refrescar={refrescar}
              explica="Claude prepara el informe completo: datos para el site.config, web antigua, mejoras, fotos con su permiso, template y preguntas para la llamada."
            />
          </Panel>
        )
      return (
        <Panel titulo="Ahora: construir la web">
          <p className="m-0 text-[14px] text-pretty text-tinta-2">
            Informe completo listo (v{informe.version}, {fechaCorta(informe.creadoAt)}). Con las respuestas de la llamada, pega el comando:
            construye la web en local, sin publicarla.
          </p>
          <Comando comando={comandoTarea('construir', t.leadKey)} />
        </Panel>
      )
    }
    case 'web_construida': {
      const w = ultimo(t.informesCompletos, 'web')
      const datos = (w?.datos ?? {}) as { ruta?: unknown; url?: unknown }
      return (
        <Panel titulo="Ahora: enseñarla en videollamada">
          <p className="m-0 text-[14px] text-pretty text-tinta-2">
            La web se enseña solo en videollamada. No mandes la URL salvo que el negocio la pida y no pueda conectarse.
          </p>
          {typeof datos.ruta === 'string' && (
            <p className="m-0 text-[13px] text-tenue">
              En local: <code className={`${MONO} text-tinta-2 select-all`}>{datos.ruta}</code>
            </p>
          )}
          {typeof datos.url === 'string' && (
            <p className="m-0 text-[13px] text-tenue">
              Desplegada (protegida): <code className={`${MONO} break-all text-tinta-2 select-all`}>{datos.url}</code>
            </p>
          )}
        </Panel>
      )
    }
    case 'web_ensenada':
      return (
        <Panel titulo="Ahora: esperar el sí">
          <p className="m-0 text-[14px] text-pretty text-tinta-2">
            Web enseñada{t.ultimoEvento ? ` (${haceTanto(t.ultimoEvento.fecha, ahora)})` : ''}. Cuando acepte, ciérralo como «Es cliente».
          </p>
        </Panel>
      )
    default:
      return (
        <Panel titulo="Cerrado" tono={t.etapa === 'cliente' ? 'normal' : 'error'}>
          <p className="m-0 text-[14px] text-pretty text-tinta-2">
            {t.cerradoAt ? `Cerrado el ${fechaHora(t.cerradoAt)}` : 'Cerrado'}
            {t.motivoCierre && t.motivoCierre !== t.etapa ? `: ${t.motivoCierre}` : '.'}
          </p>
          {t.etapa !== 'cliente' && (
            <p className="m-0 text-[13px] text-pretty text-rojo-sub">
              Definitivo: el lead está en «no llamar». No se le puede abrir otro ticket ni escribir otro email.
            </p>
          )}
          {t.etapa === 'cliente' && clienteId != null && (
            <Link href={`/clientes/${clienteId}`} className="btn p lg" style={{ alignSelf: 'flex-start' }}>
              <EuroIcon aria-hidden className="size-4" />
              Cliente en Clientes ›
            </Link>
          )}
        </Panel>
      )
  }
}

/* ---------------------------------------------------------------- Email */

function PanelEmail({ t, refrescar }: { t: Detalle; refrescar: Refrescar }) {
  const email = ultimo(t.informesCompletos, 'email')
  const [enviando, setEnviando] = useState(false)
  const [editando, setEditando] = useState(false)

  async function copiar(texto: string, que: string) {
    if (await copiarTexto(texto)) toast.success(`${que} copiado`, { description: 'Pégalo en tu correo.' })
    else toast.error('No se pudo copiar', { description: 'Selecciona el texto y cópialo a mano.' })
  }

  async function marcar() {
    setEnviando(true)
    const r = await postApi(`/api/tickets/${t.id}/email-enviado`, { version: t.version })
    setEnviando(false)
    if (!r.ok) return avisarError(r, refrescar)
    toast.success('Email marcado como enviado', {
      description: 'Si no contesta en 2 días laborables, el ticket pasa solo a «Llamar».',
    })
    refrescar()
  }

  if (!email)
    return (
      <Panel titulo="Ahora: enviar el email" tono="error">
        <p className="m-0 text-[14px] text-rojo-tinta">Falta el borrador del email. Vuelve a lanzar el análisis desde Claude Code.</p>
      </Panel>
    )

  if (editando)
    return (
      <Panel titulo="Ahora: enviar el email">
        <EditorEmail t={t} email={email} refrescar={refrescar} cerrar={() => setEditando(false)} />
      </Panel>
    )

  const { asunto, cuerpo } = partesEmail(email)
  return (
    <Panel titulo="Ahora: enviar el email">
      <p className="m-0 text-[13.5px] text-pretty text-tenue">
        Revísalo y pulsa «Enviar»: sale desde andrei@andreileads.com tal cual lo ves. Sin enlaces a ninguna web. Si lo
        envías tú desde Zoho, pulsa después «Marcar como enviado».
      </p>
      <div className="flex flex-col overflow-hidden rounded-[6px] border border-borde-suave bg-lienzo">
        {asunto && (
          <div className="flex items-baseline gap-2 border-b border-borde-suave px-3 py-2">
            <span className="text-[12px] text-apagado">Asunto</span>
            <span className="min-w-0 flex-1 text-[14px] font-medium text-tinta">{asunto}</span>
          </div>
        )}
        <div className="max-h-[50vh] overflow-y-auto px-3 py-2.5 text-[14px] leading-relaxed whitespace-pre-wrap text-tinta-2">
          {cuerpo}
        </div>
        <div className="border-t border-borde-suave px-3 py-1.5 text-[11.5px] text-fantasma">
          Versión {email.version} · {fechaHora(email.creadoAt)} ·{' '}
          {email.creadoPor === 'ysst' ? 'tu versión' : etiquetaActor(email.creadoPor)}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {asunto && (
          <Button variant="outline" className="h-9" onClick={() => copiar(asunto, 'Asunto')}>
            <CopyIcon aria-hidden />
            Copiar asunto
          </Button>
        )}
        <Button variant="outline" className="h-9" onClick={() => copiar(cuerpo, 'Email')}>
          <CopyIcon aria-hidden />
          Copiar email
        </Button>
        <Button variant="outline" className="h-9" onClick={() => setEditando(true)}>
          <PencilIcon aria-hidden />
          Editar
        </Button>
        <Button variant="outline" className="h-9 sm:ml-auto" onClick={marcar} disabled={enviando}>
          <CheckIcon aria-hidden />
          {enviando ? 'Guardando…' : 'Marcar como enviado'}
        </Button>
        <EnviarEmail t={t} email={email} asunto={asunto} cuerpo={cuerpo} refrescar={refrescar} />
      </div>
    </Panel>
  )
}

/**
 * «Enviar» (08/12/2026): ventana de confirmación con el destinatario y el
 * email tal cual, y la casilla de la Lista Robinson (la base no la consulta).
 * El servidor lo envía por Zoho y mueve el ticket a «Email enviado».
 */
function EnviarEmail({
  t,
  email,
  asunto,
  cuerpo,
  refrescar,
}: {
  t: Detalle
  email: Informe
  asunto: string | null
  cuerpo: string
  refrescar: Refrescar
}) {
  const [abierto, setAbierto] = useState(false)
  const [robinson, setRobinson] = useState(false)
  const [enviando, setEnviando] = useState(false)

  const pideRobinson = t.emailEstado !== 'apto'
  const bloqueo = !t.emailContacto
    ? 'Añade arriba el email de contacto.'
    : t.emailEstado === 'en_robinson'
      ? 'Este email está en la Lista Robinson.'
      : !asunto?.trim()
        ? 'El email no tiene asunto: edítalo.'
        : !tieneLineaDeBaja(cuerpo)
          ? 'Falta la línea de baja («contesta «no»…»): edítalo.'
          : null

  async function enviar() {
    setEnviando(true)
    const r = await postApi(`/api/tickets/${t.id}/enviar-email`, {
      version: t.version,
      versionEmail: email.version,
      robinson,
    })
    setEnviando(false)
    if (!r.ok) {
      setAbierto(false)
      if (/SÍ se envió/.test(r.error)) {
        toast.warning('Enviado, pero sin mover el ticket', { description: r.error, duration: 20_000 })
        return
      }
      return avisarError(r, refrescar)
    }
    setAbierto(false)
    toast.success(`Email enviado a ${t.emailContacto}`, {
      description: 'Si no contesta en 2 días laborables, el ticket pasa solo a «Llamar».',
    })
    refrescar()
  }

  return (
    <AlertDialog
      open={abierto}
      onOpenChange={(v) => {
        if (enviando) return
        setAbierto(v)
        if (v) setRobinson(false)
      }}
    >
      <AlertDialogTrigger
        disabled={Boolean(bloqueo)}
        title={bloqueo ?? undefined}
        render={<Button className="h-10 w-full sm:h-9 sm:w-auto" />}
      >
        <SendIcon aria-hidden />
        Enviar
      </AlertDialogTrigger>
      {bloqueo && <p className="m-0 w-full text-right text-[12.5px] text-rojo-tinta">{bloqueo}</p>}
      <AlertDialogContent className="sm:max-w-xl">
        <AlertDialogHeader>
          <AlertDialogTitle>¿Enviar este email?</AlertDialogTitle>
          <AlertDialogDescription>
            Sale ahora desde Andrei · Andrei Leads &lt;andrei@andreileads.com&gt;, tal cual. No se puede deshacer.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex flex-col overflow-hidden rounded-[6px] border border-borde-suave bg-lienzo text-left">
          <div className="flex items-baseline gap-2 border-b border-borde-suave px-3 py-2">
            <span className="text-[12px] text-apagado">Para</span>
            <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-tinta">{t.emailContacto}</span>
          </div>
          <div className="flex items-baseline gap-2 border-b border-borde-suave px-3 py-2">
            <span className="text-[12px] text-apagado">Asunto</span>
            <span className="min-w-0 flex-1 text-[14px] text-tinta">{asunto}</span>
          </div>
          <div className="max-h-[38vh] overflow-y-auto px-3 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap text-tinta-2">
            {cuerpo}
            <span className="mt-3 block text-[12px] text-apagado">+ pie de protección de datos (RGPD), añadido al enviar.</span>
          </div>
        </div>
        {pideRobinson ? (
          <label className="flex items-start gap-2.5 text-left text-[13.5px] text-tinta-2">
            <input
              type="checkbox"
              checked={robinson}
              onChange={(e) => setRobinson(e.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-current"
            />
            <span>
              He comprobado este email en la{' '}
              <a href="https://www.listarobinson.es/" target="_blank" rel="noreferrer" className="underline">
                Lista Robinson
              </a>{' '}
              y no está.
            </span>
          </label>
        ) : (
          <p className="m-0 text-left text-[13px] text-verde-tinta">Lista Robinson ya comprobada.</p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={enviando}>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={enviar} disabled={enviando || (pideRobinson && !robinson)}>
            <SendIcon aria-hidden />
            {enviando ? 'Enviando…' : 'Enviar ahora'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/**
 * Después de enviarlo: si al enviarlo Ysst cambió algo, lo deja aquí para que
 * `/analizar-web` aprenda de lo que de verdad salió.
 */
function EmailEnviado({ t, refrescar }: { t: Detalle; refrescar: Refrescar }) {
  const email = ultimo(t.informesCompletos, 'email')
  const [editando, setEditando] = useState(false)
  if (!email) return null
  if (editando) return <EditorEmail t={t} email={email} refrescar={refrescar} cerrar={() => setEditando(false)} />
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <Button variant="outline" className="h-9" onClick={() => setEditando(true)}>
        <PencilIcon aria-hidden />
        Editar el email enviado
      </Button>
      <span className="text-[12.5px] text-pretty text-apagado">
        {email.creadoPor === 'ysst'
          ? `Guardada tu versión (v${email.version}).`
          : '¿Lo cambiaste al enviarlo? Pega aquí lo que enviaste.'}
      </span>
    </div>
  )
}

/**
 * Ysst reescribe el borrador con su estilo y, si quiere, dice por qué. Se
 * guarda como versión nueva (autor «ysst»); la de Claude se queda en
 * «Informes». Los próximos emails de `/analizar-web` copian su estilo.
 */
function EditorEmail({
  t,
  email,
  refrescar,
  cerrar,
}: {
  t: Detalle
  email: Informe
  refrescar: Refrescar
  cerrar: () => void
}) {
  const inicial = partesEmail(email)
  const [asunto, setAsunto] = useState(inicial.asunto ?? '')
  const [cuerpo, setCuerpo] = useState(inicial.cuerpo)
  const [nota, setNota] = useState('')
  const [guardando, setGuardando] = useState(false)
  const sinCambios = asunto.trim() === (inicial.asunto ?? '').trim() && cuerpo.trim() === inicial.cuerpo.trim()

  async function guardar(e: React.FormEvent) {
    e.preventDefault()
    setGuardando(true)
    const r = await postApi(`/api/tickets/${t.id}/email-editado`, {
      asunto,
      cuerpo,
      nota: nota.trim() || null,
      base: email.version,
    })
    setGuardando(false)
    if (!r.ok) return avisarError(r, refrescar)
    toast.success('Tu versión está guardada', { description: 'Claude la usará como ejemplo en los próximos emails.' })
    cerrar()
    refrescar()
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-3">
      <p className="m-0 text-[13.5px] text-pretty text-tenue">
        Escríbelo como lo enviarías tú. Se guarda como versión nueva (la de Claude se queda en «Informes») y los próximos
        emails copiarán tu estilo.
      </p>
      <label className="flex flex-col gap-1.5 text-[13px] text-tenue">
        Asunto
        <Input
          value={asunto}
          onChange={(e) => setAsunto(e.target.value)}
          maxLength={LIMITES_EMAIL.asunto}
          required
          className="h-9 bg-lienzo text-base sm:text-sm"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-[13px] text-tenue">
        Email
        <Textarea
          value={cuerpo}
          onChange={(e) => setCuerpo(e.target.value)}
          maxLength={LIMITES_EMAIL.cuerpo}
          required
          rows={14}
          className="min-h-[16rem] bg-lienzo text-base leading-relaxed sm:text-sm"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-[13px] text-tenue">
        ¿Por qué lo cambias? (opcional)
        <Textarea
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          maxLength={LIMITES_EMAIL.nota}
          rows={2}
          placeholder="Ej.: más cercano, sin tecnicismos, quito la segunda mejora…"
          className="bg-lienzo text-base sm:text-sm"
        />
      </label>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" className="h-9" onClick={cerrar} disabled={guardando}>
          Cancelar
        </Button>
        <Button type="submit" className="h-9" disabled={guardando || sinCambios || !asunto.trim() || !cuerpo.trim()}>
          <CheckIcon aria-hidden />
          {guardando ? 'Guardando…' : 'Guardar mi versión'}
        </Button>
      </div>
    </form>
  )
}

/* ================================================================ Mover */

const TEXTO_MOVER: Partial<Record<Etapa, string>> = {
  interesado: 'Le interesa',
  web_ensenada: 'Ya la vio en videollamada',
  cliente: 'Es cliente',
  no_interesado: 'No interesado',
  descartado: 'Descartar',
}

function Movimientos({ t, refrescar }: { t: Detalle; refrescar: Refrescar }) {
  const destinos = movimientosManuales(t.etapa)
  const [moviendo, setMoviendo] = useState<Etapa | null>(null)
  if (destinos.length === 0) return null

  async function mover(a: Etapa, nota: string | null): Promise<boolean> {
    setMoviendo(a)
    const r = await postApi(`/api/tickets/${t.id}/mover`, { a, version: t.version, nota })
    setMoviendo(null)
    if (!r.ok) {
      avisarError(r, refrescar)
      return false
    }
    toast.success(`Movido a «${INFO_ETAPA[a].etiqueta}»`, {
      description: a === 'interesado' ? 'Claude tiene encargado el informe completo: copia el comando en «Ahora».' : undefined,
    })
    refrescar()
    return true
  }

  const avance = destinos.filter((a) => !CONFIRMAR[a])
  const cierres = destinos.filter((a) => CONFIRMAR[a])

  return (
    <section aria-label="Mover el ticket" className="flex flex-col gap-2.5">
      <h2 className={ROTULO}>Mover</h2>
      <div className="flex flex-wrap gap-2">
        {avance.map((a) => (
          <Button key={a} className="h-9" disabled={moviendo !== null} onClick={() => mover(a, null)}>
            {moviendo === a ? 'Moviendo…' : (TEXTO_MOVER[a] ?? INFO_ETAPA[a].etiqueta)}
          </Button>
        ))}
        {cierres.map((a) => (
          <Cierre key={a} a={a} ocupado={moviendo !== null} mover={mover} />
        ))}
      </div>
    </section>
  )
}

function Cierre({ a, ocupado, mover }: { a: Etapa; ocupado: boolean; mover: (a: Etapa, nota: string | null) => Promise<boolean> }) {
  const c = CONFIRMAR[a]!
  const [abierto, setAbierto] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [guardando, setGuardando] = useState(false)

  async function confirmar() {
    setGuardando(true)
    const ok = await mover(a, motivo.trim() || null)
    setGuardando(false)
    if (ok) setAbierto(false)
  }

  return (
    <AlertDialog open={abierto} onOpenChange={(v) => !guardando && setAbierto(v)}>
      <AlertDialogTrigger
        disabled={ocupado}
        render={<Button variant={c.peligro ? 'destructive' : 'outline'} className="h-9" />}
      >
        {TEXTO_MOVER[a]}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{c.titulo}</AlertDialogTitle>
          <AlertDialogDescription>{c.texto}</AlertDialogDescription>
        </AlertDialogHeader>
        <label className="flex flex-col gap-1.5 text-[13px] text-tenue">
          Motivo (opcional)
          <Textarea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            maxLength={500}
            rows={2}
            placeholder={a === 'cliente' ? 'Plan, fecha de arranque…' : 'Qué dijo o por qué se descarta'}
            className="text-base sm:text-sm"
          />
        </label>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={guardando}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant={c.peligro ? 'destructive' : 'default'}
            onClick={confirmar}
            disabled={guardando}
          >
            {guardando ? 'Guardando…' : c.accion}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/* ============================================================== Informes */

function Informes({ informes }: { informes: Informe[] }) {
  const tipos = TIPOS_INFORME.filter((tipo) => informes.some((i) => i.tipo === tipo))
  return (
    <section aria-label="Informes" className="flex flex-col gap-2.5">
      <h2 className={ROTULO}>Informes</h2>
      {tipos.length === 0 && <p className="m-0 text-[13.5px] text-apagado">Todavía ninguno. Los escribe Claude.</p>}
      {tipos.map((tipo) => {
        const versiones = informes.filter((i) => i.tipo === tipo).sort((a, b) => b.version - a.version)
        const [actual, ...antiguas] = versiones
        return (
          <details
            key={tipo}
            open={tipo !== 'email'}
            className="group rounded-[8px] border border-borde-suave bg-card [&_summary::-webkit-details-marker]:hidden"
          >
            <summary className="flex cursor-pointer list-none items-baseline gap-2 px-4 py-3 select-none">
              <span className="text-[14.5px] font-semibold">{ETIQUETA_INFORME[tipo]}</span>
              <span className={`${MONO} text-[11.5px] text-apagado`}>
                v{actual.version} · {fechaHora(actual.creadoAt)}
              </span>
              <span className="flex-1" />
              <ChevronRightIcon aria-hidden className="size-4 text-fantasma transition-transform duration-150 group-open:rotate-90" />
            </summary>
            <div className="border-t border-borde-suave px-4 pt-3 pb-4">
              <TextoInforme md={actual.contenidoMd} />
              <p className="mt-3 mb-0 text-[11.5px] text-fantasma">Por {etiquetaActor(actual.creadoPor)}</p>
              {antiguas.length > 0 && (
                <details className="mt-3">
                  <summary className="cursor-pointer text-[12.5px] text-tenue-2 hover:text-tinta">
                    {antiguas.length === 1 ? '1 versión anterior' : `${antiguas.length} versiones anteriores`}
                  </summary>
                  <div className="mt-2 flex flex-col gap-2">
                    {antiguas.map((v) => (
                      <details key={v.id} className="rounded-[6px] border border-borde-fila bg-lienzo px-3 py-2">
                        <summary className={`${MONO} cursor-pointer text-[12px] text-tenue-2`}>
                          v{v.version} · {fechaHora(v.creadoAt)} · {etiquetaActor(v.creadoPor)}
                        </summary>
                        <div className="mt-2">
                          <TextoInforme md={v.contenidoMd} />
                        </div>
                      </details>
                    ))}
                  </div>
                </details>
              )}
            </div>
          </details>
        )
      })}
    </section>
  )
}

/* ============================================================== Historial */

function Historial({ t }: { t: Detalle }) {
  const eventos = [...t.eventos].reverse()
  return (
    <section aria-label="Historial" className="flex flex-col gap-2.5">
      <h2 className={ROTULO}>Historial</h2>
      <ol className="m-0 flex list-none flex-col p-0">
        {eventos.map((e, i) => (
          <li key={e.id} className="relative flex gap-3 pb-3.5 last:pb-0">
            {/* Línea de tiempo: el punto de cada movimiento y el hilo que los une. */}
            {i < eventos.length - 1 && <span aria-hidden className="absolute top-3 bottom-0 left-[4px] w-px bg-borde-suave" />}
            <span
              aria-hidden
              className={cn('mt-[5px] size-[9px] flex-none rounded-full border', i === 0 ? 'border-tinta bg-tinta' : 'border-borde-fuerte bg-lienzo')}
            />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-[13.5px] text-tinta-2">
                {e.de ? (
                  <>
                    <span className="text-apagado">{INFO_ETAPA[e.de].etiqueta} → </span>
                    {INFO_ETAPA[e.a].etiqueta}
                  </>
                ) : (
                  `Creado en «${INFO_ETAPA[e.a].etiqueta}»`
                )}
              </span>
              <span className={`${MONO} text-[11.5px] text-apagado`}>
                {fechaHora(e.fecha)} · {etiquetaActor(e.actor)}
              </span>
              {e.nota && <span className="text-[13px] text-pretty text-tenue">{e.nota}</span>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

const TONO_ESTADO_TAREA = {
  pendiente: 'text-tenue-2',
  en_curso: 'text-enlace',
  hecho: 'text-verde-tinta',
  error: 'text-rojo-tinta',
} as const

function Tareas({ tareas }: { tareas: TareaResumen[] }) {
  return (
    <section aria-label="Tareas de Claude" className="flex flex-col gap-2.5">
      <h2 className={ROTULO}>Tareas de Claude</h2>
      <ul className="m-0 flex list-none flex-col divide-y divide-borde-fila rounded-[8px] border border-borde-suave bg-card p-0">
        {tareas.map((x) => (
          <li key={x.id} className="flex flex-col gap-0.5 px-3 py-2.5">
            <span className="flex items-baseline gap-2 text-[13.5px]">
              <span className="text-tinta-2">{ETIQUETA_TAREA[x.tipo]}</span>
              <span className={cn('text-[12.5px]', TONO_ESTADO_TAREA[x.estado])}>{ETIQUETA_ESTADO_TAREA[x.estado]}</span>
            </span>
            <span className={`${MONO} text-[11.5px] text-apagado`}>
              {fechaHora(x.creadoAt)}
              {x.intentos > 0 && ` · ${x.intentos} ${x.intentos === 1 ? 'intento' : 'intentos'}`}
              {x.tomadaPor && ` · ${etiquetaActor(x.tomadaPor)}`}
            </span>
            {x.error && <span className="text-[12.5px] text-pretty text-rojo-sub">{x.error}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}
