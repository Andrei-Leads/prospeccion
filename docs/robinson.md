# Lista Robinson: comprobar los leads antes de llamar

> SOP. Desde el 13/12/2026, Andrei Leads está adherida a la Lista Robinson (Adigital) como empresa. Regla de Ysst: **ningún lead que figure en Robinson se llama ni sale en la app**, y todo lead nuevo se comprueba antes de poder llamarlo.

## Qué es (versión simple)

La Lista Robinson es una lista de personas que han dicho «no me llaméis para venderme nada». Antes de llamar en frío hay que mirar si el número está ahí (LOPDGDD, art. 23.4). Para un niño de 12 años: es la lista de los timbres que llevan el cartel «no llamar»; antes de llamar a un timbre, miras si tiene el cartel.

## Cómo funciona en la app

- **`robinson_consultas`** (migración `20261213000000_robinson.sql`) guarda cada consulta: lead, teléfono consultado, si figura, fecha y **la firma de Adigital** (`prueba`). Esa firma es la prueba ante la AEPD de que se miró. No se borra nunca.
- **Vista `robinson_estado`**: la última consulta de cada lead, con `mismo_telefono` (se hizo con su teléfono actual) y `vigente` (además, tiene menos de 30 días).
- **Qué sale en las listas de llamadas** (`/llamar`, Con web, «Siguiente», contadores del menú; `src/lib/seccion.ts`):

  | Estado | En las listas | En la ficha |
  |---|---|---|
  | Consultado, **no figura**, menos de 30 días | Sí | Normal |
  | Consultado, no figura, **más de 30 días** (caducado) | Sí (decisión de Ysst, 13/12/2026) | Aviso «Robinson caducado» |
  | **Figura** en Robinson (o ha figurado **alguna vez**) | **Nunca** (tampoco en «Hoy»; en los tickets no se ve el teléfono) | Sin botón de llamar: «En la Lista Robinson» |
  | **Nunca consultado** (p. ej. recién scrapeado) | **No** | Aviso «Robinson sin consultar» |

- `no_llamar` **no se toca**: es para siempre (lo pidió el negocio). Robinson puede cambiar (la persona se apunta o se borra), por eso va aparte.
- A Adigital solo viaja el **hash** del teléfono, nunca el número (`.claude/skills/analizar-web/robinson.mjs`, cliente oficial `adigital-org/slr-client`). Canal **04, llamadas**.
- Los emails tienen su propio flujo (`/analizar-web` y la casilla al enviar), canal 02.

## Puesta en marcha (una vez)

1. **Claves API.** En el panel de empresa de listarobinson.es, genera las claves de la API (clave y secreto).
2. **Guárdalas en Bitwarden** y añádelas a `.env.local` del repo `prospeccion` en tu PC **con `nano`** (nunca con `echo`):

   ```
   ROBINSON_API_KEY=<clave>
   ROBINSON_API_SECRET=<secreto>
   ```

   (Esto es contenido del archivo `.env.local`, no un comando.)
3. **Migración** `20261213000000_robinson.sql` aplicada en Supabase (solo añade; hecho el 13/12/2026).
4. **Primera comprobación de todos los leads** (siguiente apartado). Hasta entonces, **no se despliega** el código que filtra: sin consultas, las listas saldrían vacías.

## Desde el PC: `npm run robinson` (alternativa)

Desde la raíz del repo `prospeccion`, en tu PC (ahí la base funciona; las sesiones en la nube no llegan a Postgres):

1. **Ensayo** (no consulta nada, solo cuenta):

   ```bash
   npm run robinson
   ```

   Dice cuántos leads nuevos hay sin consultar, cuántos no tienen teléfono válido y cuánto cupo anual queda.
2. **De verdad:**

   ```bash
   npm run robinson -- --aplicar
   ```

   Va en tandas de 60 y guarda cada tanda al momento. Si se corta (red, error de Adigital), **vuelve a lanzar el mismo comando**: sigue por donde iba. Al final dice cuántos figuran: esos ya no salen en la app.

- **Primera vez (13/12/2026):** ~3.500 leads con teléfono, unos 60 envíos a la API, el 12 % del cupo anual.
- **Cada sesión de scraping:** el último paso, después de que los leads nuevos estén en Supabase, es `npm run robinson -- --aplicar`. Solo consulta lo que nunca se consultó (y los leads a los que les cambió el teléfono). Si se olvida, no pasa nada grave: los leads sin consultar no salen en las listas.

## Desde la nube: Edge Function `robinson` (14/12/2026, la forma habitual)

Ysst prefiere que lo haga Claude desde la nube. Las sesiones en la nube no llegan a Postgres por TCP, así que la consulta la hace una **Edge Function de Supabase** (`supabase/functions/robinson/index.ts`): la misma selección, el mismo hash y el mismo tope de cupo que `scripts/robinson.ts`, y escribe en `robinson_consultas` desde dentro de Supabase.

- **Claves:** en Supabase → Edge Functions → Secrets (`ROBINSON_API_KEY`, `ROBINSON_API_SECRET`). No en el entorno de la nube.
- **Lanzarla** (Claude, desde la sesión), con la clave anon del proyecto (`get_publishable_keys`):

  ```bash
  curl -sS -X POST https://drhqambskwkogfgnntiq.supabase.co/functions/v1/robinson \
    -H "Authorization: Bearer <anon>" -H 'Content-Type: application/json' \
    -d '{"ensayo": true}'      # o {"limite": 1} para probar, {"limite": 1200} de verdad, {"renovar": 300}
  ```

  Responde con `nuevos_sin_consultar`, `consultados`, `figuran` y `quedan`. Repite hasta `quedan: 0` (hasta 1.200 por llamada, para no pasar del tiempo máximo de la función).
- **Es idempotente:** solo consulta lo no consultado, así que lanzarla de más no gasta cupo. Por eso basta la clave anon.
- **Después de cada scraping:** Ysst dice «comprueba Robinson» en un thread y Claude la lanza.

## Renovar consultas caducadas (opcional)

Una consulta vale 1 mes. Por decisión de Ysst, una consulta caducada **no** saca al lead de las listas: la ficha avisa. Para renovar las de los próximos a llamar sin gastar el cupo en toda la base:

```bash
npm run robinson -- --renovar 300 --aplicar
```

Renueva hasta 300 caducados: primero los que tienen compromiso (próxima fecha), después por puntuación. Sin descartados ni «no llamar».

## Cupo

- Tarifa **bonificada**: gratis hasta **30.000 consultas al año** (listarobinson.es/empresas, 13/12/2026). La siguiente (microempresa) cuesta 1.900 €/año por 50.000.
- El script cuenta las consultas de los últimos 365 días y **se niega a pasarse**. Si cambias de tarifa: `ROBINSON_CUPO_ANUAL=50000` en `.env.local`.
- Consultar toda la base cada mes serían ~42.000 al año: por eso no se hace.

## Si un lead figura en Robinson

- No se le llama **nunca más** (Ysst, 14/12/2026): aunque una consulta posterior diga que ya no figura o cambie de teléfono, sigue fuera. Desaparece de las listas solo; no hay que hacer nada. `--renovar` no gasta cupo en ellos.
- Si **él** te pide que le llames o te escribe (consentimiento), es otra cosa: queda apuntado en su ticket o en `interacciones` y puedes contestarle.
- No se le manda email en frío sin mirar su email aparte (canal 02, flujo de `/analizar-web`).

## Prueba ante la AEPD

Si alguien pregunta «¿consultasteis Robinson antes de llamarme?»:

```sql
SELECT consultado_at, valor, figura, prueba
  FROM robinson_consultas
 WHERE lead_key = $1
 ORDER BY consultado_at;
```

(Por el conector de Supabase, proyecto `drhqambskwkogfgnntiq`.) La `prueba` es la firma que devuelve Adigital para esa consulta.

## Ojo: Robinson no es todo

- Robinson es sobre todo de **personas**: el móvil de un autónomo puede estar; el fijo de una SL casi nunca.
- «No figura en Robinson» es obligatorio pero **no basta por sí solo** para llamar en frío a una persona física: la Ley General de Telecomunicaciones (Ley 11/2022, art. 66.1.b) da derecho a no recibir llamadas comerciales no deseadas. Ante una duda concreta, asesor.
- Un «no me llames» en una llamada = resultado «NO LLAMAR» (`no_llamar` para siempre), aunque no esté en Robinson.
