# Contexto actual de Prospección

> Foto del estado del proyecto para el agente que trabaje aquí (local o en la nube). Se actualiza cuando cambia el contexto. El historial de cambios y decisiones está en [`LOG.md`](LOG.md).
>
> Última actualización: 21/12/2026.

## Negocio y objetivo

- **Andrei Leads:** agencia unipersonal de Ysst (webs + marketing para pymes locales, Almussafes, Valencia). Oferta de entrada: web gratis + 20 €/mes. Meta: 50 clientes en marzo de 2027.
- **Prospección** es la app interna para trabajar los leads (sacados de Google Maps): cola de llamadas, ficha de cada negocio, registro de toques y marca de «web mejorable».

## Dónde está la app

- **En línea:** Vercel + Supabase, proyecto `drhqambskwkogfgnntiq` (región UE). Login con Supabase Auth (`src/proxy.ts` + `/login`).
- **Conexión a la base:** `src/lib/db.ts` usa `SUPABASE_DB_URL_TRANSACTION` y, si falta, el `POSTGRES_URL` que crea la integración Vercel–Supabase (commit `b951461`).
- **Datos clave:** las llamadas se guardan en `public.interacciones`; la marca «web mejorable», en `public.webs_mejorables`. Desde el 9/12/2026, un lead marcado «web mejorable» sale de la cola sin web (lista y «siguiente»), y con el orden «Ahora mismo» (abiertos primero) las flechas de la ficha saltan los que no están abiertos.
- **Lista Robinson (13/12/2026):** Andrei Leads está adherida como empresa. Cada consulta de teléfono se guarda en `robinson_consultas` (con la firma de Adigital como prueba). En las listas de llamadas solo salen los leads consultados que **no** figuran; los que figuran y los nunca consultados no salen, y una consulta de más de 30 días solo da un aviso en la ficha. Se consulta con `npm run robinson -- --aplicar` en el PC: la primera vez, toda la base; después, como último paso de cada scraping. SOP: [`robinson.md`](robinson.md).
- **Esquema:** solo con migraciones versionadas en `supabase/migrations/`, y con el OK de Ysst.
- **Sesiones en la nube:** no pueden conectar por TCP a Postgres (solo HTTPS). Desde la nube se escribe código; las pruebas con datos se hacen en el PC de Ysst o en Vercel. El conector de Supabase de claude.ai (`execute_sql`, `apply_migration`, `list_tables`) sí funciona.
- **Tema:** claro u oscuro según el dispositivo, con botón sol/luna junto a «Salir» (3/12/2026). Colores solo como tokens de `src/app/globals.css` (bloque oscuro en `@theme` y claro en `.light`); nada de hexadecimales en los componentes.
- **Marcar al móvil desde la nube:** el servidor de Vercel no tiene KDE Connect; el botón usa el ayudante del PC (`herramientas/ayudante-marcar/`, `127.0.0.1:47160`, vía E). Instalación y clave en el README («Desde la app en la nube»).
- **Contraseña de la base cambiada el 2/12/2026:** hay que actualizarla en `.env.local` del PC y en Bitwarden.

## Incidente con un lead y regla de demos (2/12/2026)

- Un lead amenazó con denunciar por una demo hecha sin pedirla. Ysst **borró todas las demos de prueba** hechas para negocios.
- **Regla nueva:** la web se enseña solo en videollamada compartiendo pantalla. La URL se envía únicamente si el negocio la pide y no puede unirse a una llamada.
- Nada de fotos ni datos de un negocio sin su permiso.

## Kanban de leads con web (construido en un PR; migración SIN aplicar)

Solo para leads que **tienen** web (`sin_web = false` y `website` no vacío). Los leads sin web siguen en la cola de llamadas de siempre, sin cambios. Un «ticket» por lead, con estas etapas:

Nuevo → Analizando → Web analizada → Email enviado → (sin respuesta → **Llamar** / **Interesado** → Web construida → Web enseñada → Cliente) · Descartado · No interesado.

Decisiones de Ysst (2/12/2026):

1. Antes del interés, Claude solo hace un **brief corto** con lo más importante para el email. El **informe completo** (datos del negocio, web antigua, mejoras, fuentes de imágenes, template) y la web se hacen **solo tras «Interesado»**.
2. Sin respuesta tras **2 días laborables completos** (lunes a viernes, sin festivos), el ticket pasa solo a «Llamar», con una alerta. Enviado el viernes → «Llamar» el miércoles.
3. **«No interesado» y «Descartado» son definitivos**: el ticket se cierra (no se borra), el lead queda con `no_llamar`, se apunta en `interacciones` y no se vuelve a contactar. Página `/tickets/cerrados`.
4. Para arrancar a Claude se empieza con la **versión de pegar**: el botón «Nuevo ticket» de la ficha del lead crea el ticket y copia `/analizar-web <lead_key>`; Ysst lo pega en Claude Code. Se automatiza cuando la skill esté estable (la cola `tareas_claude` ya está lista).

Por defecto (reversibles): alerta solo en la app; Claude solo redacta el email y Ysst lo envía con «Enviar» en la página del ticket (Zoho Mail API, desde el 8/12/2026) o desde Zoho y pulsa «Marcar como enviado»; el paso a «Llamar» se aplica al cargar el tablero, sin pg_cron.

**Estado:** construido (PR #4). Migración `20261202000000_tickets.sql` **aplicada en Supabase** el 2/12/2026. «2 días laborables» = días completos (enviado el viernes → «Llamar» el miércoles).

- Base: `tickets`, `ticket_eventos` (historial, solo inserción), `tareas_claude` (cola con `SKIP LOCKED`, lease de 45 min, 3 intentos; solo termina una tarea quien la tomó) e `informes` (`brief`, `email`, `construccion`, `web`; versión nueva en cada ejecución). Todo cambio de etapa, solo con sus funciones.
- Ysst pone a mano solo: Interesado, Web enseñada, Cliente, No interesado y Descartado («Email enviado» con su botón). Las demás etapas las pone la cola de Claude o el sistema.
- **Arrastre en el tablero (3/12/2026, migración `20261203000000_tickets_mover_libre.sql`, aplicada en Supabase el 3/12/2026):** además, Ysst puede arrastrar una tarjeta de cualquier columna abierta a cualquier otra (o usar su menú «Mover a…»), con `mover_ticket_libre`. Los cierres piden confirmación y nunca se reabren; mismos efectos que el movimiento normal, y la cola de Claude sigue al ticket (encarga `analizar` en «Nuevo»/«Analizando», cancela lo que ya no encaja).
- Un lead marcado «no llamar» desde la cola de llamadas cierra su ticket como «Descartado» la próxima vez que carga el tablero o que Claude toma o termina una tarea.
- App: `/tickets`, `/tickets/[id]`, `/tickets/cerrados`, `src/lib/tickets*.ts`, `src/components/tickets/`. Skills: `/analizar-web`, `/informe-completo`, `/construir-web` (ver `CLAUDE.md`). `/analizar-web` va por la **v3** (3/12/2026): 6 subagentes, competencia desde nuestra base y hallazgos etiquetados dueño/técnico; necesita el secreto `PAGESPEED_API_KEY` en el entorno. Desde la v3.1 busca el email de contacto y lo consulta en la Lista Robinson (`robinson.mjs`; necesita `ROBINSON_API_KEY` y `ROBINSON_API_SECRET`). Desde la v3.2 (7/12/2026) lo guarda también en el ticket (`tickets.email_contacto` + `email_estado`, función `guardar_email_contacto`): es de donde se lee el destinatario al enviar; Ysst lo corrige en la página del ticket. **«Enviar» (8/12/2026):** `POST /api/tickets/[id]/enviar-email` envía el último borrador tal cual (texto plano, sin firma de Zoho: exige la línea de baja y añade al final el pie de protección de datos `PIE_PROTECCION_DATOS`, RGPD art. 14, desde el 15/12/2026) por la API de Zoho Mail (`src/lib/zoho.ts`; variables `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN` en Vercel, permiso `ZohoMail.messages.CREATE`) y mueve el ticket con `registrar_email_enviado` (migración 0006, deja nota en el historial). Casilla obligatoria «comprobado en la Lista Robinson» si el email no está `apto`; al marcarla, queda `apto`. Fila bloqueada con `FOR UPDATE NOWAIT`: un doble clic no envía dos veces. **Estilo de Ysst en los emails:** Ysst reescribe el borrador en el ticket («Editar», antes o después de enviarlo, con nota opcional de por qué) y se guarda como versión nueva del informe `email` con autor `ysst`; la skill lee `.claude/skills/analizar-web/estilo-emails.md` y los últimos 8 pares «Claude → Ysst» antes de escribir, y cada 5 ediciones propone reglas nuevas para ese archivo (solo con OK de Ysst).

## Notas de los leads (5/12/2026)

Sin grabación en la app (se probó y se quitó). Ysst pega el lead en un chat de Claude y graba un audio desde la web de Claude; Claude guarda el resumen en la tabla `notas` por el conector de Supabase y la lee para resumir un lead (consultas en `CLAUDE.md`). Tablas `notas` y `notas_audio` creadas (migración 0004).

## Rediseño v2 (12/12/2026, en rama, sin pasar a `main`)

Rama `claude/project-thread-tc5p8a`: diseño del canvas https://claude.ai/artifact/N59P1qCk1NnUirgX7ET2up. «Hoy» en `/`, cola en `/llamar`, tickets Sin web (`tickets.pipeline = 'sin_web'`, etapas Interesado → Videollamada agendada → Demo lista → Videollamada hecha → Oferta enviada → Seguimiento → Cliente / Perdido / En pausa), brief por lead (tabla `briefs`, skill `/resumir-lead`) y «Números» (`/numeros`). Las migraciones `crm_v2`, `briefs` y `motivo_no_responde` ya están aplicadas en Supabase (producción incluida): solo añaden. Detalle en el LOG del 12/12/2026.

## App «Clientes» (13/12/2026, en rama)

Rama `claude/project-thread-m1zgqe` (PR a `main` pendiente de revisión de Ysst). Especificación en [`clientes.md`](clientes.md). Hecho: migración `20261213100000_clientes.sql` (**aplicada en Supabase el 13/12/2026**; solo añade), webhook de Stripe (`/api/stripe/webhook`, sin SDK, firma con `node:crypto`), `src/lib/clientes/`, y todas las pantallas del canvas: grupos `(crm)` y `(clientes)`, selector de apps (Alt+1 / Alt+2), Resumen, Clientes, ficha, Cobros, Sin asignar, Impagos, Facturas pendientes/emitidas, Webs y Ajustes; en el CRM, chip de cliente y «Copiar enlace de pago» (`client_reference_id=<lead_key>`) en la ficha del lead.

Para que funcione: variables `STRIPE_WEBHOOK_SECRET` y `STRIPE_MODO` (`live` en Production, `test` en Preview) en Vercel, y el endpoint del webhook en Stripe. En live desde el 16/12/2026 (endpoint y portal de clientes configurados). Pendiente: `motivo_fallo` no se rellena; el id del precio live de 100 € de la web.

## Paso a cliente (21/12/2026, propuesta)

Cuando un ticket llega a **Cliente** (a mano o por el webhook de Stripe), su web tiene que pasar de demo a web real: `seo.indexar: true` y `seo.url` definitivo, repo **privado**, proyecto en **Vercel Pro**, arreglo del **falso 404** (`ensureStatic = "navigation"`), core y `next` al día, nada ficticio y comprobaciones del paso 12 de `kit/docs/nuevo-cliente.md`. Lista completa, quién hace cada paso y disparador propuesto en [`paso-a-cliente.md`](paso-a-cliente.md).

Ysst quiere que se haga **solo** al pasar a Cliente. Propuesta recomendada (sin confirmar, no construida): trigger en `tickets` → tarea `paso_a_cliente` en `tareas_claude` → Edge Function → tarea programada de Claude Code con disparador por API. Si quedan datos ficticios o fotos de ejemplo, Claude no indexa y avisa.

## Diseño de la app

Skills de diseño en `.claude/skills/` (Impeccable, las 7 de Emil Kowalski incluida `apple-design`) y Motion 14.14.0, con shadcn/ui primero. **Solo para apps como esta**, nunca para las webs de clientes del repo `kit`. Detalle en `CLAUDE.md`.

## Cómo trabajar con Ysst

- Español; respuestas cortas y tácticas, con números y un camino recomendado.
- Explicar cada cosa nueva (versión simple y técnica) y **esperar un OK explícito** antes de construirla. Nunca decidir arquitectura ni diseño por tu cuenta.
- Commit y push solo cuando lo pida.
- Nunca pedir ni escribir credenciales.
