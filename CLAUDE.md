@AGENTS.md

# Contexto y registro

- Lee `docs/contexto.md` al empezar: es el estado actual del proyecto.
- **Cada sesión añade a `docs/LOG.md`** (con fecha, lo más nuevo arriba) los cambios y decisiones relevantes que haga o que tome Ysst, y **actualiza `docs/contexto.md`** cuando el contexto cambie.

# Vigilancia: la comprobación va antes que el código (Ysst, 27/12/2026)

- **Toda función nueva** (página, API, tarea programada o servicio de fuera) entra primero en `health/features.json`, con su test, y después se escribe. Cómo: `health/README.md`.
- Antes de cada push: `node health/gate.ts && node --test health/__tests__/*.test.ts`. En GitHub, `health.yml` lo repite y falla si falta algo.
- Una comprobación nunca escribe a un cliente, crea un lead ni guarda datos personales. Claude prepara los arreglos; Ysst los publica.

# Comandos de Claude para el kanban de tickets (v1, 2/12/2026)

Solo para leads **con** web. Ysst los pega en Claude Code; hablan con la base por el conector de Supabase (`execute_sql`, proyecto `drhqambskwkogfgnntiq`) y solo con las funciones de `supabase/migrations/20261202000000_tickets.sql`. Nunca escriben al negocio ni envían emails.

| Comando | Cuándo | Qué deja |
|---|---|---|
| `/analizar-web <lead_key>` | Ticket en «Nuevo» (lo copia el botón «Nuevo ticket» de la ficha del lead) | Brief corto + borrador de email; ticket en «Web analizada» |
| `/informe-completo <lead_key>` | Ticket en «Interesado» | Informe `construccion` (datos → `site.config` de kit, web antigua, mejoras, imágenes con permiso, template, preguntas) |
| `/construir-web <lead_key>` | Tras el informe completo | Web en local desde un template de kit (`seo.indexar: false`); pide OK antes de crear repo o desplegar; ticket en «Web construida» |

Están en `.claude/skills/<comando>/SKILL.md`; los encargos de los subagentes van dentro, para editarlos.

# Notas de los leads (4/12/2026; flujo por chat desde el 5/12/2026)

Ysst no graba en la app: pega en un chat de Claude el `lead_key`, el nombre o el teléfono del lead y graba un audio desde la web de Claude. Claude busca el lead en `leads` (por `lead_key`, `title` o `phone_normalizado`), confirma cuál es si hay dudas y guarda un resumen de lo dicho en `notas` por el conector de Supabase (`execute_sql`, proyecto `drhqambskwkogfgnntiq`):

```sql
INSERT INTO notas (lead_key, origen, texto, estado) VALUES ($1, 'texto', $2, 'lista');
```

Para resumir un lead, lee sus notas y sus toques:

```sql
SELECT creado_at, origen, estado, texto FROM notas WHERE lead_key = $1 ORDER BY creado_at;
SELECT fecha, resultado, notas, proxima_fecha FROM interacciones WHERE lead_key = $1 ORDER BY fecha;
```

Nunca escribas en `leads`. `notas_audio` ya no se usa.

# Diseño de la app (por defecto)

Esta app usa por defecto estas herramientas de diseño. **Si Ysst dice en una tarea que no se usen, no se usan.** Son solo para apps como esta; nunca para las webs de clientes del repo `kit`.

- **Componentes: shadcn/ui primero.** Antes de escribir un componente propio, busca si existe en shadcn y añádelo con `npx shadcn add <componente>` (estilo `base-nova`, iconos `lucide-react`, toasts con `sonner`).
- **Animación: Motion** (`motion`, versión fijada 14.14.0; importa desde `motion/react`). Animaciones cortas y con propósito; respeta `prefers-reduced-motion`. Para transiciones simples de un solo estado basta con CSS.
- **Skills del proyecto** (`.claude/skills/`):
  - `impeccable`: dirección de diseño, `critique`, `audit`, `polish`, `layout`, `typeset`… Las pantallas de esta app son modo *Operate*: precisión y contención, patrones conocidos.
  - `emil-design-eng`: detalles de interacción (hover, press, popovers, tooltips).
  - `animate`, `choreograph`, `review-animations`: crear, coordinar y revisar animaciones.
  - `mobile-native`: que la app se sienta nativa en el móvil.
  - `break-ui`: probar una pantalla con datos extremos.
  - `apple-design`: interfaces fluidas al estilo Apple (respuesta inmediata, gestos 1:1, muelles, movimiento interrumpible, profundidad, tipografía).
- **Comprobaciones automáticas:** `.claude/settings.json` ejecuta el detector de Impeccable tras cada edición y al terminar. La primera vez descarga su motor desde las releases de GitHub de Impeccable (verificado con `engine-checksums.txt`). Telemetría desactivada en `.impeccable/config.json`.
- **Dependencias nuevas:** pide confirmación antes de instalar nada y fija versiones publicadas hace más de 2 semanas.

## Origen de las skills de diseño (copiadas a mano, 2/12/2026)

| Skill | Repo | Commit |
|---|---|---|
| `impeccable` (+ `.claude/agents/impeccable-*`, hooks en `.claude/settings.json`) | pbakaus/impeccable (Apache 2.0), v4.13.0 | 4832897 |
| `emil-design-eng`, `animate`, `choreograph`, `review-animations`, `mobile-native`, `break-ui`, `apple-design` | emilkowalski/skills (MIT) | f2a50de |

Algunas skills de Emil mencionan otras que no están instaladas (`improve-animations`, `animation-performance`…); si hacen falta, se copian del mismo repo.
