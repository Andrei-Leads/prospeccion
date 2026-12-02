# Registro de cambios y decisiones

> Lo relevante que cambia o se decide en Prospección, con fecha. Lo más nuevo, arriba. Cada sesión añade aquí sus cambios y decisiones; el estado actual resumido está en [`contexto.md`](contexto.md).

## 2/12/2026

- **Cambio — migración `20261202000000_tickets.sql` aplicada en Supabase** (OK de Ysst, 21:25 h, por el conector). Comprobado: 4 tablas, funciones, `anon` sin acceso; el asesor de seguridad solo avisa de «RLS sin políticas» (es lo buscado).
- **Decisión:** «2 días laborables» = días completos; enviado el viernes → «Llamar» el miércoles (Ysst lo confirma).
- **Cambio — kanban de tickets construido** (PR #4):
  - Migración `supabase/migrations/20261202000000_tickets.sql` (solo añade): `tickets`, `ticket_eventos` (solo inserción), `tareas_claude` (cola con `SKIP LOCKED` y lease de 45 min, 3 intentos) e `informes` (versión nueva en cada ejecución). Todo movimiento pasa por funciones (`crear_ticket`, `mover_ticket`, `marcar_email_enviado`, `pasar_a_llamar`, `tomar_tarea`, `terminar_tarea`, `guardar_informe`, `crear_tarea`) en la misma transacción que su historial. Pruebas en `supabase/tests/tickets.sql` (Postgres 16 local).
  - App: `/tickets` (tablero de 8 columnas, alerta y contador de «pasó a Llamar»), `/tickets/[id]` (detalle, informes, historial, tareas), `/tickets/cerrados`, rutas `api/tickets/*`, botón «Nuevo ticket» en la ficha de los leads con web y `app/tickets/error.tsx`.
  - Skills `/analizar-web`, `/informe-completo` y `/construir-web` en `.claude/skills/`.
  - Decisiones de Ysst aplicadas: brief corto antes del interés y el informe completo y la web solo tras «Interesado»; «Llamar» automático a los 2 días laborables con alerta en la app; «Descartado» y «No interesado» definitivos (ticket cerrado, `no_llamar`, toque en `interacciones` con `no_interesado`/`perdido`, sin ticket ni email nuevos); versión de pegar (`/analizar-web <lead_key>` al portapapeles).
  - Por defecto (reversibles): alerta solo en la app (banner + contador); Claude solo redacta el email y Ysst lo envía desde su correo y pulsa «Marcar como enviado»; el paso a «Llamar» se aplica al cargar el tablero (`pasar_a_llamar`), sin pg_cron.
  - Tras la revisión de código: `terminar_tarea` exige el actor que tomó la tarea (una sesión con el lease caducado ya no termina la toma de otra); los 2 días laborables cuentan solo días **terminados** (enviado el viernes → «Llamar» el miércoles); un lead marcado «no llamar» desde la cola de llamadas cierra su ticket como «Descartado» (actor `sistema`) al cargar el tablero o al tomar o terminar una tarea, sin trigger en `leads` para no alterar tablas existentes; `mover_ticket` y la ruta `/mover` solo aceptan las etapas manuales (interesado, web enseñada, cliente, no interesado, descartado); las tareas de tickets cerrados ya no se quedan «pendiente»; `informe_completo` exige un informe `construccion` y cada tarea exige el informe de su propia toma; la ficha del lead no depende de las tablas de tickets.

- **Decisión:** este registro (`docs/LOG.md`) y `docs/contexto.md`. Cada sesión anota sus cambios y decisiones aquí y actualiza el contexto si cambia.
- **Decisión — kanban de leads con web** (plan aprobado, construcción en pausa hasta que Ysst vuelva a él):
  - Antes del interés, solo un brief corto para el email; el informe completo y la web, tras «Interesado».
  - Sin respuesta en 2 días laborables → «Llamar» automático con alerta.
  - «No interesado» y «Descartado», definitivos (cerrar, no borrar; `no_llamar`), con una página de descartados.
  - Arranque de Claude con la versión de pegar (`/analizar-web <lead_key>`); automatizar después.
- **Cambio — diseño por defecto de la app** (PR #1 y #2): skills de Impeccable y de Emil Kowalski (incluida `apple-design`), Motion 14.14.0 y shadcn/ui primero. Solo para apps, no para las webs de `kit`.
- **Decisión — regla de demos:** las webs se enseñan solo en videollamada; la URL se envía únicamente si el negocio la pide y no puede unirse a una llamada.
- **Incidente con un lead:** un lead amenazó con denunciar por una demo hecha sin pedirla. Se borraron todas las demos de prueba hechas para negocios.
- **Cambio — conector de Supabase** conectado en claude.ai. Las sesiones en la nube no pueden conectar por TCP a Postgres; usan el conector o solo escriben código.
- **Cambio — arreglo en Vercel** (`b951461`): `db.ts` usa el `POSTGRES_URL` de la integración Vercel–Supabase si falta `SUPABASE_DB_URL_TRANSACTION`.
- **Cambio — contraseña de la base cambiada:** actualizar `.env.local` del PC y Bitwarden.
- **Cambio — la app pasa a estar en línea** (`76b88b6`): Vercel + Supabase. Esquema inicial (`20261201000000_inicial.sql`: RLS sin políticas, permisos retirados a `anon` y `authenticated`), copia de datos, login con Supabase Auth, fichas, métricas y webs mejorables desde la base, sin imágenes.

## 1/12/2026

- **Decisión — Supabase (región UE) + Vercel con login** para sacar la app a la nube, en lugar del Postgres local en Docker. Previsión: unos 25.000 leads.
- **Decisión — base de datos:** cola de trabajo con `SKIP LOCKED`, historial de cambios y migraciones versionadas en `supabase/migrations/`.
- **Decisión — legal:** se explicó el riesgo del email en frío (LSSI, art. 21; recomendado llamar primero). Ysst acepta el riesgo para el flujo de webs mejorables.
- **Cambio** (`409efeb`): commit del estado de la app antes de migrar a Supabase.
