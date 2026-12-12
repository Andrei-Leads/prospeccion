---
name: resumir-lead
description: Rellena el BRIEF de un lead (los seis campos que Ysst lee 5–10 min antes de llamar) a partir de sus notas de voz, sus toques y su ticket. Úsala solo cuando Ysst pegue «/resumir-lead <lead_key>» (lo copia el botón «Pedir resumen a Claude» de la ficha). No escribe al negocio ni toca `leads`.
argument-hint: <lead_key>
disable-model-invocation: true
---

# /resumir-lead <lead_key>

> **v1 (12/12/2026)**, rediseño v2 del CRM. Tabla `briefs` (migración `20261212010000_briefs.sql`).

Lead: `$ARGUMENTS`

Todo por el conector de Supabase (`execute_sql`, proyecto `drhqambskwkogfgnntiq`).

## 1. Leer

```sql
SELECT lead_key, title, ciudad, phone FROM leads WHERE lead_key = $1;
SELECT creado_at, origen, estado, texto FROM notas WHERE lead_key = $1 ORDER BY creado_at;
SELECT fecha, canal, resultado, notas, proxima_fecha, proxima_hora, proxima_accion, motivo
  FROM interacciones WHERE lead_key = $1 ORDER BY fecha;
SELECT id, pipeline, etapa, videollamada_at, oferta_enviada_at, seguimientos
  FROM tickets WHERE lead_key = $1 ORDER BY creado_at DESC LIMIT 1;
SELECT * FROM briefs WHERE lead_key = $1;
```

Si el lead no existe, dilo y para.

## 2. Escribir los seis campos

Frases cortas (≤ 120 caracteres; la base admite 300), en español, sin inventar: si no hay dato, `NULL`.

| Campo | Qué va | Ejemplo |
|---|---|---|
| `quien` | Con quién hablar, su papel, cuándo y por dónde | Vicente (dueño) · mejor por la mañana · prefiere WhatsApp |
| `ultimo` | Fecha, canal y en qué quedasteis | 10 dic, llamada: agendamos videollamada; le prometí la demo con sus fotos |
| `le_gusto` | Lo que le gustó o le importa | la sección de reseñas; quiere enlazar su Instagram |
| `objeciones` | Pegas y cómo responderlas («pega» → respuesta) | «lo tengo que hablar con mi socio» → invitar al socio a la videollamada |
| `objetivo` | Qué tiene que pasar en el próximo contacto | enseñar la demo y mandar la oferta el mismo día |
| `no_hacer` | Lo que no hay que hacer con este lead | llamar por la tarde (está en obra) |

Reglas de la casa: la demo solo se enseña en videollamada (nunca proponer mandar el enlace); un «no» es para siempre.

## 3. Guardar

```sql
INSERT INTO briefs (lead_key, quien, ultimo, le_gusto, objeciones, objetivo, no_hacer, actualizado_at, actualizado_por)
VALUES ($1, $2, $3, $4, $5, $6, $7, now(), 'claude:resumir-lead')
ON CONFLICT (lead_key) DO UPDATE SET
  quien = EXCLUDED.quien, ultimo = EXCLUDED.ultimo, le_gusto = EXCLUDED.le_gusto,
  objeciones = EXCLUDED.objeciones, objetivo = EXCLUDED.objetivo, no_hacer = EXCLUDED.no_hacer,
  actualizado_at = now(), actualizado_por = 'claude:resumir-lead';
```

Si Ysst había editado el brief a mano (`actualizado_por = 'ysst'`) y algo de lo suyo no sale en las notas, consérvalo.

## 4. Contestar

Los seis campos en una lista corta y «Recarga la ficha para verlo». Nada más.
