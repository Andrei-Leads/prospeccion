# Registro de cambios y decisiones

> Lo relevante que cambia o se decide en Prospección, con fecha. Lo más nuevo, arriba. Cada sesión añade aquí sus cambios y decisiones; el estado actual resumido está en [`contexto.md`](contexto.md).

## 2/12/2026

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
