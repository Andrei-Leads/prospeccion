---
name: construir-web
description: Construye la web de un lead interesado a partir de su informe de construcción, con un template de kit, siguiendo docs/nuevo-cliente.md y el CLIENTE-REAL.md del template; guarda dónde está y pasa el ticket a «Web construida». Úsala solo cuando Ysst pegue «/construir-web <lead_key>». Pide permiso antes de crear cualquier repo o desplegar.
argument-hint: <lead_key>
disable-model-invocation: true
---

# /construir-web <lead_key>

> **v1 corta (2/12/2026).** Cambiará tras las primeras pruebas con Ysst.

Lead: `$ARGUMENTS`

## Qué hace

Toma el último informe `construccion` del ticket, copia el template recomendado de `kit`, rellena su `site.config.ts` con los datos del informe, la compila y la deja lista para **enseñarla en una videollamada**. Guarda dónde está (informe `web`) y termina la tarea `construir`, que pasa el ticket a «Web construida».

## Reglas que no se rompen

- **Solo con el ticket en `interesado`** y con un informe `construccion` guardado. Si falta, para: primero `/informe-completo <lead_key>`.
- **Si el lead tiene `no_llamar` o el ticket está cerrado, para.**
- **Pregunta a Ysst antes de crear cualquier repo** (en GitHub o donde sea) **y antes de desplegar** (Vercel u otro). Sin su sí, la web se queda en local.
- **La web no es pública** hasta que el negocio lo pida: `seo.indexar: false` (la web sale con `noindex`), repo privado si se crea, y si se despliega, con la protección de despliegues de Vercel activada. **Se enseña solo en videollamada**; la URL se manda únicamente si el negocio la pide y no puede conectarse.
- **Ninguna foto del negocio sin su «sí» expreso** registrado en el informe (columna «Permiso» = «sí (fecha, canal, quién)»). Sin permiso, el hueco usa la foto de ejemplo del template, **nunca** en `/trabajos`.
- **No inventes datos.** Lo marcado «preguntar en la llamada» que siga sin respuesta se deja con un valor provisional evidente (p. ej. `B00000000`), anotado en la cabecera de `site.config.ts` y en el `CLIENTE-REAL.md` de la web. Precios, solo validados por el negocio.
- **Nunca toques `kit`** (ni el template ni core): se trabaja en la copia.
- **Nunca contactes con el negocio.**
- Comandos que hablan con GitHub (`gh`, `git push`, `pnpm install` desde GitHub Packages): avisa a Ysst antes. Nunca escribas tokens en archivos ni en comandos.

## Cómo se habla con la base

Igual que en `/analizar-web`: conector de Supabase (`execute_sql`, proyecto **`drhqambskwkogfgnntiq`**), nunca `psql` ni TCP desde la nube; `lead_key` validado con `^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$`; textos con `$md$ … $md$`, JSON con `$json$ … $json$::jsonb`; actor `claude:${CLAUDE_SESSION_ID}` (si no se sustituye, `claude:construir-<AAAAMMDD-HHMM>-<6 al azar>`). Ante un error `TK0xx`, para y explícalo en una frase.

## Dónde se puede hacer

La copia necesita `kit` clonado y `pnpm install` de `@andrei-leads/core` desde GitHub Packages (token en `~/.npmrc` del PC de Ysst). **En una sesión en la nube normalmente no hay ese token**: allí prepara la copia y el `site.config.ts`, y deja la instalación y la compilación para el PC de Ysst, diciéndolo claramente.

## Pasos

### 1. Comprobar ticket e informe

```sql
select l.lead_key, l.title, l.no_llamar, t.id as ticket_id, t.etapa, t.abierto, t.version
  from public.leads l
  join public.tickets t on t.lead_key = l.lead_key and t.abierto
 where l.lead_key = '<lead_key>';

select version, contenido_md, datos, creado_at from public.informes
 where ticket_id = <ticket_id> and tipo = 'construccion'
 order by version desc limit 1;

select id, tipo, estado from public.tareas_claude where ticket_id = <ticket_id> order by id;
```

Para si: no hay ticket abierto, `no_llamar`, etapa distinta de `interesado`, o no hay informe `construccion`.

### 2. Confirmar con Ysst antes de empezar

Enséñale en 4 líneas: template que recomienda el informe, campos aún sin respuesta, fotos con permiso (y cuántas sin él), y la carpeta propuesta: **`andrei-leads-tech/webs/clientes/web-<cliente>`** (datos reales; `demos/` es solo para datos ficticios). Espera su OK (puede cambiar el template o la carpeta). Pregunta también si ya tiene las respuestas de la llamada que falten.

### 3. Tomar la tarea

```sql
select * from public.tomar_tarea('construir', '<actor>', <ticket_id>);
```

Si devuelve 0 filas y no hay ninguna `construir` en curso (la cola no la crea sola), créala con el OK del paso 2 y tómala:

```sql
select id from public.crear_tarea(<ticket_id>, 'construir');
select * from public.tomar_tarea('construir', '<actor>', <ticket_id>);
```

Si algo falla y no puedes terminar: `select * from public.terminar_tarea(<tarea_id>, '<actor>', false, 'Motivo');` (siempre con tu mismo actor: solo quien tomó la tarea puede terminarla; un `TK008` significa que tu toma caducó a los 45 minutos y otra sesión la tiene, así que para sin guardar nada más).

### 4. Construir siguiendo `kit`

Lee y sigue, en este orden:

1. `kit/docs/nuevo-cliente.md`, **pasos 1 a 7** (copiar, desconectar de `kit`, instalar core, compilar, rellenar `site.config.ts`, fotos, ver en local). Los pasos 8 en adelante (repo, Vercel) solo con el paso 5 de esta skill.
2. `CLIENTE-REAL.md` del template (viaja en la copia): marca cada casilla.

Rellena `site.config.ts` **de la web** (nunca el del template) con `datos.site_config` del informe y lo que Ysst haya respondido. Además:

- `seo.indexar: false`.
- `analitica: { vercel: false }` salvo que Ysst diga otra cosa.
- Fotos: solo las de permiso «sí»; JPG en `public/fotos/` con `origen` correcto y `alt` que describa lo que se ve. El resto, fotos de ejemplo del template.
- En la cabecera de `site.config.ts`: «Web para enseñar en videollamada. Datos provisionales: …».

Comprueba: `pnpm build` sin errores, `pnpm lint` limpio, y míralo en local en móvil y escritorio. Si es en la nube sin token, para aquí y deja dicho qué falta.

### 5. Repo y despliegue (solo con el sí de Ysst)

Pregunta por separado, y no hagas nada sin un sí explícito:

1. **¿Commit local?** (`git init` ya está; el commit no sale de la máquina).
2. **¿Repo en GitHub?** Siempre **privado**, `Andrei-Leads/web-<cliente>`.
3. **¿Desplegar?** Recomendación por defecto: **no**; enseñarla desde `pnpm dev` o `pnpm start` en local durante la videollamada. Si Ysst quiere desplegar: Vercel con la protección de despliegues activada, `seo.indexar: false`, y sin mandar la URL a nadie.

### 6. Guardar el enlace y terminar

```sql
select id, version from public.guardar_informe(
  <ticket_id>, 'web', $md$<informe>$md$, $json$<datos>$json$::jsonb, '<actor>');

select * from public.terminar_tarea(<tarea_id>, '<actor>', true);
select etapa, version from public.tickets where id = <ticket_id>;
```

Informe `web` (corto):

```markdown
# Web construida · <nombre>

- **Dónde está:** <ruta local> · <repo privado o «sin repo»> · <URL protegida o «sin desplegar»>
- **Template:** <nicho>/<nicho>-<n> · **core:** ^x.y.z · **Commit:** <hash o «sin commit»>
- **Datos provisionales:** <lista> · **Fotos del negocio usadas:** <n, todas con permiso> · **Huecos con foto de ejemplo:** <n>
- **Se enseña solo en videollamada.** No mandar la URL salvo que el negocio la pida y no pueda conectarse.
- **Pendiente:** <lo que falte>
```

`datos`: `{"skill": "construir-web", "version_skill": "v1", "ruta": "...", "repo": null, "url": null, "template": "...", "core": "...", "commit": null, "provisionales": ["..."], "fotos_cliente": 0}`.

`terminar_tarea` exige el informe `web` guardado en esta toma y pasa el ticket a «Web construida» con tu actor. **No llames a `mover_ticket`**. Comprueba que la etapa es `web_construida`.

Si la web no se pudo compilar (por ejemplo, en la nube sin token), **no** guardes el informe `web` ni termines la tarea con éxito: libérala con `terminar_tarea(<tarea_id>, '<actor>', false, 'Falta compilar en el PC')` y explícaselo a Ysst.

### 7. Respuesta a Ysst

Dónde está la web, cómo abrirla en local para la videollamada (carpeta y comando), qué datos son provisionales y qué falta. Recuérdale que, tras la videollamada, pulse «Ya la vio en videollamada» en el detalle del ticket (`/tickets/<id>`); el ticket pasa a «Web enseñada».
