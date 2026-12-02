# Contexto actual de Prospección

> Foto del estado del proyecto para el agente que trabaje aquí (local o en la nube). Se actualiza cuando cambia el contexto. El historial de cambios y decisiones está en [`LOG.md`](LOG.md).
>
> Última actualización: 2/12/2026.

## Negocio y objetivo

- **Andrei Leads:** agencia unipersonal de Ysst (webs + marketing para pymes locales, Almussafes, Valencia). Oferta de entrada: web gratis + 20 €/mes. Meta: 50 clientes en marzo de 2027.
- **Prospección** es la app interna para trabajar los leads (sacados de Google Maps): cola de llamadas, ficha de cada negocio, registro de toques y marca de «web mejorable».

## Dónde está la app

- **En línea:** Vercel + Supabase, proyecto `drhqambskwkogfgnntiq` (región UE). Login con Supabase Auth (`src/proxy.ts` + `/login`).
- **Conexión a la base:** `src/lib/db.ts` usa `SUPABASE_DB_URL_TRANSACTION` y, si falta, el `POSTGRES_URL` que crea la integración Vercel–Supabase (commit `b951461`).
- **Datos clave:** las llamadas se guardan en `public.interacciones`; la marca «web mejorable», en `public.webs_mejorables`.
- **Esquema:** solo con migraciones versionadas en `supabase/migrations/`, y con el OK de Ysst.
- **Sesiones en la nube:** no pueden conectar por TCP a Postgres (solo HTTPS). Desde la nube se escribe código; las pruebas con datos se hacen en el PC de Ysst o en Vercel. El conector de Supabase de claude.ai (`execute_sql`, `apply_migration`, `list_tables`) sí funciona.
- **Contraseña de la base cambiada el 2/12/2026:** hay que actualizarla en `.env.local` del PC y en Bitwarden.

## Incidente con un lead y regla de demos (2/12/2026)

- Un lead amenazó con denunciar por una demo hecha sin pedirla. Ysst **borró todas las demos de prueba** hechas para negocios.
- **Regla nueva:** la web se enseña solo en videollamada compartiendo pantalla. La URL se envía únicamente si el negocio la pide y no puede unirse a una llamada.
- Nada de fotos ni datos de un negocio sin su permiso.

## Kanban de leads con web (plan aprobado, construcción EN PAUSA)

Solo para leads que **tienen** web. Un «ticket» por lead, con estas etapas:

Nuevo → Analizando → Web analizada → Email enviado → (sin respuesta → **Llamar** / **Interesado** → Web construida → Web enseñada → Cliente) · Descartado · No interesado.

Decisiones de Ysst (2/12/2026):

1. Antes del interés, Claude solo hace un **brief corto** con lo más importante para el email. El **informe completo** (datos del negocio, web antigua, mejoras, fuentes de imágenes, template) y la web se hacen **solo tras «Interesado»**.
2. Sin respuesta tras **2 días laborables**, el ticket pasa solo a «Llamar», con una alerta.
3. **«No interesado» y «Descartado» son definitivos**: el ticket se cierra (no se borra), el lead queda con `no_llamar` y no se vuelve a contactar. Habrá una página con todos los descartados.
4. Para arrancar a Claude se empieza con la **versión de pegar**: «Nuevo» copia `/analizar-web <lead_key>` y Ysst lo pega en Claude Code. Se automatiza cuando la skill esté estable.

Modelo de datos propuesto (migración 0002, sin aplicar): `tickets`, `ticket_eventos` (historial), `tareas_claude` (cola con `SKIP LOCKED`) e `informes` (tabla, no Storage). Plan completo: Claude Doc «Leads with a website: kanban plan».

## Diseño de la app

Skills de diseño en `.claude/skills/` (Impeccable, las 7 de Emil Kowalski incluida `apple-design`) y Motion 14.14.0, con shadcn/ui primero. **Solo para apps como esta**, nunca para las webs de clientes del repo `kit`. Detalle en `CLAUDE.md`.

## Cómo trabajar con Ysst

- Español; respuestas cortas y tácticas, con números y un camino recomendado.
- Explicar cada cosa nueva (versión simple y técnica) y **esperar un OK explícito** antes de construirla. Nunca decidir arquitectura ni diseño por tu cuenta.
- Commit y push solo cuando lo pida.
- Nunca pedir ni escribir credenciales.
