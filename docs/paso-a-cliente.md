# Paso a cliente: poner en marcha la web de un lead que paga

> Qué hay que hacer con la web de un lead cuando pasa a **Cliente** en el CRM, y cómo se dispara solo. Escrito el 21/12/2026 a petición de Ysst («cada vez que una demo pasa a cliente, que se haga solo»). La lista sale de `kit/docs/nuevo-cliente.md` («Antes de un cliente real», pasos 9–13) y del «falso 404» (`kit/AGENTS.md` §11).
>
> **Estado:** la lista está acordada como objetivo; el **disparador** (sección 3) es una **propuesta sin confirmar**. No se construye nada hasta el OK de Ysst.

## 1. Cuándo empieza

Un lead es cliente cuando su ticket llega a la etapa `cliente`, por cualquiera de estos caminos:

- Ysst mueve el ticket a «Cliente» (botón, arrastre o «Mover a…») en Con web o Sin web.
- El webhook de Stripe cobra el primer pago con `client_reference_id = <lead_key>` y cierra el ticket como «Cliente» (`docs/clientes.md`).

En los dos casos queda una fila en `clientes` con `lead_key`, y es ahí donde se apunta la web (`web_repo`, `web_url`, `web_dominio`, `web_estado`).

## 2. Lista de puesta en marcha

Cada paso dice **quién** lo hace: **Claude** (automático) o **Ysst** (necesita su cuenta, su dinero o al cliente).

### Una sola vez (antes del primer cliente)

- [ ] **Ysst:** pasar el equipo de Vercel a **Pro** (~20 $/mes). Hobby no admite uso comercial ni despliega repos privados de una organización. Es un pago: Claude no lo hace.
- [ ] **Ysst:** crear la tarea programada «Paso a cliente» en claude.ai/code/routines con su disparador por API y guardar el token donde diga la sección 3.

### Por cada cliente

1. **Claude — localizar la web.** `clientes.web_repo` / `web_url`; si están vacíos, el repo `Andrei-Leads/web-<cliente>` de la demo. Sin demo, se para y avisa: primero hay que construirla (`/construir-web` o `/web`).
2. **Claude — comprobar que no hay nada ficticio** (bloqueante): `site.config.ts` sin datos inventados, precios solo validados por el cliente, ninguna foto de `public/ejemplo/` ni de IA en `/trabajos`, casillas de `CLIENTE-REAL.md` resueltas. Si algo falla, **no indexa**: deja el resto hecho y lista lo que falta para Ysst.
3. **Claude — poner la web al día:** core a la última versión publicada (`docs/actualizar-cliente.md` de kit), `next` 16.4.6 y el arreglo del **falso 404** (`export const ensureStatic = "navigation"` en `app/servicios/[slug]/page.tsx` y `app/trabajos/[slug]/page.tsx`, y `app/not-found.tsx` propio).
4. **Claude — SEO:** en `site.config.ts` de la web, `seo.indexar: true` y `seo.url` = dominio definitivo (el del cliente si lo tiene; si no, el `.vercel.app` fijo del proyecto).
5. **Claude — repo privado:** cambiar `Andrei-Leads/web-<cliente>` a **Private** (solo con Vercel Pro activo: si no, deja de desplegar).
6. **Claude — Vercel:** el proyecto en el equipo Pro, `NPM_RC` en Production y Preview, despliegue de producción con el commit nuevo.
7. **Ysst / cliente — dominio** (si el cliente tiene o quiere uno): Claude lo añade al proyecto y escribe los registros DNS; el cambio en el proveedor del dominio lo hace Ysst o el cliente. Al estar activo, Claude repite el paso 4 con ese dominio.
8. **Claude — comprobaciones** (`nuevo-cliente.md` paso 12): 200 en todas las rutas; `/no-existe` y `/servicios/no-existe` dan **404 dos veces seguidas** (falso 404); `index, follow`; `robots.txt` con `Allow: /` y `Sitemap:`; sitemap con una URL por página; un solo `<h1>`; `tel:` y `wa.me/` con el número correcto; capturas a 1280 y 375 px.
9. **Claude — CRM:** `clientes.web_url`, `web_repo`, `web_dominio` y `web_estado = 'publicada'`, más una nota en el historial del ticket con lo hecho y lo pendiente.
10. **Ysst — Google:** dar de alta el dominio en Search Console y enviar el sitemap; poner la URL en la ficha de Google Business del cliente (con su acceso).
11. **Claude — informe:** un mensaje con la URL, el resultado de cada paso y la lista de lo que queda para Ysst.

Abierto (decide Ysst): **analítica** en webs de clientes. `nuevo-cliente.md` la pide para el plan Básico; el 19/12/2026 se decidió no ponerla en las webs del workflow automático `/web`.

## 3. Disparador (propuesta, sin confirmar)

**Recomendado: Supabase avisa a una tarea programada de Claude Code con disparador por API.**

Versión simple: cuando un ticket pasa a «Cliente», la base de datos llama a un timbre; el timbre despierta a un Claude en la nube que hace la lista de arriba y deja el resultado en el CRM.

Cómo funciona:

1. **Migración** (con OK de Ysst): `tareas_claude.tipo` admite `paso_a_cliente`, y un trigger en `tickets` encola esa tarea cuando `etapa` pasa a `cliente`. Así sirve para los tres caminos (botón, arrastre y Stripe) sin tocar cada uno. El índice único que ya existe impide dos tareas a la vez para el mismo ticket.
2. **Edge Function `paso-a-cliente`** (como `robinson`): la llama un *database webhook* de Supabase al insertar la tarea. Hace un `POST` a `https://api.anthropic.com/v1/claude_code/routines/<id>/fire` con el token de la tarea programada (secreto de Edge Functions, nunca en el repo) y el texto `paso_a_cliente <lead_key> tarea <id>`.
3. **Tarea programada «Paso a cliente»** en claude.ai: repos `kit` y `prospeccion`, conectores de Supabase y Vercel, y el prompt de la skill `.claude/skills/paso-a-cliente/SKILL.md` (que se escribirá con esta lista). Toma la tarea (`SKIP LOCKED`), hace la lista y la termina con su informe.
4. **Red de seguridad:** si el `POST` falla, la tarea queda `pendiente` y una ejecución diaria de la misma tarea programada recoge las que sigan pendientes.

Por qué esta: un solo punto para todos los caminos, reutiliza la cola `tareas_claude` (la «opción B» del 2/12/2026) y el patrón de Edge Function de Robinson, y no necesita clave de pago de la API (usa la suscripción de Claude).

Límites conocidos: el disparo por API de las tareas programadas es **experimental** (puede cambiar la forma de la petición) y no tiene clave de idempotencia; la idempotencia la pone la cola. El acceso de la nube a cada `web-<cliente>` hay que resolverlo al construir (añadir el repo a la tarea o usar un token de GitHub como secreto del entorno).
