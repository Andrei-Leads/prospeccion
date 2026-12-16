# App «Clientes» + Stripe (13/12/2026)

> Especificación de construcción. Diseño: canvas de Claude Design «Prospección CRM · rediseño v2» (https://claude.ai/artifact/N59P1qCk1NnUirgX7ET2up), filas «CLIENTES · …». Brief del diseño: `prompt-claude-design-clientes.md` (carpeta del proyecto).

## Decisiones de Ysst (13/12/2026)

- La app pasa a tener dos «apps» en la misma ventana: **CRM** (lo de siempre, mismas URL) y **Clientes** (`/clientes/…`). Selector arriba de la barra lateral (opción 1A), `Ctrl/⌘ 1` y `Ctrl/⌘ 2`.
- Cada app es una zona aislada: `src/app/(crm)/` y `src/app/(clientes)/`, cada una con su `layout.tsx`, su barra y su `error.tsx`. `src/lib/clientes/` no importa nada interno del CRM salvo `db.ts`; habla con el CRM solo por funciones SQL.
- Al darse de baja, la web se **despublica cuanto antes** (tarea visible hasta marcarla).
- Recordatorio de **factura** tras cada cobro (lista «Pendientes»), serie `2026-N`, sin saltar números; la última emitida fuera de la app es la **2026-61**.
- El **pago único** (web 100 €) cuenta como cliente (`pago_unico`, 0 € de MRR).
- **Sin SDK de Stripe ni clave de API**: el webhook trae todo lo necesario. La firma se comprueba con `node:crypto`.

## Variables de entorno (las pone Ysst en Vercel)

| Variable | Valor | Dónde |
|---|---|---|
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` del endpoint de ese entorno | Production (live) y Preview (sandbox) |
| `STRIPE_MODO` | `live` en Production, `test` en Preview | Ambos |

`STRIPE_MODO` decide qué datos se ven: la base es la misma para producción y vista previa, así que cada fila de Stripe guarda `livemode` y la app solo enseña las de su modo (los clientes manuales cuentan como `live`). Un evento cuyo `livemode` no coincide con su modo responde **200 `ignorado`** (un 400 haría que Stripe lo reintentara días y acabara desactivando el endpoint) y solo se avisa en el log: no se guarda en `stripe_eventos`, porque la base es compartida y una fila `ignorado` con ese `evt_…` haría que el despliegue de su modo lo tomara por ya procesado.

## Modelo de datos (migración `20261213100000_clientes.sql`, solo añade)

- `clientes`: un cliente por cliente de Stripe (o manual). `lead_key` (puede ser nulo), `asignacion` (`auto` | `manual` | `pendiente` | `sin_lead`), `nombre`, `livemode`, `origen` (`stripe` | `manual`), ids de Stripe (cliente, suscripción, precio, enlace de pago), `plan_nombre`, `cuota` (€/mes IVA incl.; nula en pago único), `estado` (`activo` | `cancela` | `impago` | `baja` | `pago_unico`), fechas (`alta_at`, `cancela_at`, `baja_at`, `proximo_cobro`, `impago_desde`, `proximo_reintento`), `metodo_pago`, contacto (nombre, email, teléfono, NIF, dirección), web (`web_dominio`, `web_url`, `web_repo`, `web_estado` `sin_publicar` | `publicada` | `despublicar` | `despublicada`, `web_despublicar_desde`, `web_despublicada_at`, `dominio_del_cliente`), `notas`.
- `cobros`: cada intento de cobro (pagado o fallido), con su id de factura o de sesión de Stripe (únicos), concepto, importe, fecha y `factura_id`.
- `facturas`: número `2026-62` (año + correlativo, únicos), fecha, cobro, cliente, total, base e IVA. `facturas_serie` guarda el último número emitido fuera de la app por año (2026 → 61).
- `stripe_eventos`: id `evt_…` (clave), tipo, `livemode`, recibido, procesado, resultado (`ok` | `error` | `ignorado`), error, repeticiones, `payload`.
- `cliente_eventos`: historial del cliente (alta, cobro, fallo, cancelación, baja, vinculación, notas, web), con su origen.
- Vista `clientes_resumen`: cliente + total cobrado + meses pagados + facturas pendientes.

## Eventos de Stripe

| Evento | Qué hace |
|---|---|
| `checkout.session.completed` y `checkout.session.async_payment_succeeded` | Crea o completa el cliente (por `customer`). Busca el lead: `client_reference_id` → teléfono exacto y único (`phone_normalizado`) → email exacto y único (`tickets.email_contacto`). Sin coincidencia segura: `asignacion = 'pendiente'` («Sin asignar»). Con lead: pasa su ticket a «Cliente» (ver abajo). Modo `payment` (pago único): registra el cobro y `estado = 'pago_unico'`. Con `payment_status = 'unpaid'` (pago asíncrono: SEPA, transferencia…) no crea cliente ni cambia su estado (solo una nota si ya existe; si no, `ignorado`): lo completa `async_payment_succeeded`. Las tarjetas son síncronas y llegan ya `paid`. |
| `checkout.session.async_payment_failed` | Solo una nota en el historial del cliente (si existe); el estado no cambia. |
| `invoice.paid` | Cobro pagado (clave: id de la factura de Stripe), `proximo_cobro`, quita el impago (vuelve a `cancela` si tenía una baja programada aún por llegar; si no, a `activo`). Si el cliente aún no existe (llega antes que el checkout), lo crea como pendiente. Cuota: ver abajo. |
| `invoice.payment_failed` | Cobro fallido (id de factura + intento), `proximo_reintento` y `estado = 'impago'` **solo si la factura es de la suscripción**: un pago suelto que falla no deja en impago a un suscrito. Un pago suelto fallido sin cliente se ignora (no se crea un cliente que nunca pagó). |
| `customer.subscription.updated` | `cancel_at_period_end` / `cancel_at` → `cancela`; `past_due`/`unpaid` → `impago`; `active` → `activo`. `cancela_at` se guarda sea cual sea el estado (una cancelación pedida en impago no se pierde). Plan, cuota y `proximo_cobro`. Una suscripción `incomplete` sin cliente no crea ninguno. |
| `customer.subscription.deleted` | `baja`, `baja_at`; si la web está publicada, `web_estado = 'despublicar'`. |
| Cualquier otro | `ignorado`. |

- **Idempotencia:** `insert … on conflict do nothing` sobre `stripe_eventos`; un repetido solo suma `repeticiones` y responde 200.
- **Errores:** el evento queda `error` y responde 500 para que Stripe lo reintente (hasta 3 días).
- **Ticket a «Cliente»** (actor `sistema`, en un SAVEPOINT: si falla, se anota en el historial y el cliente se guarda igual): ticket abierto Sin web → `cerrar_ticket_sin_web(…, 'cliente', …)`; abierto Con web → `mover_ticket_libre(…, 'cliente', 'sistema', …)`; sin ticket → `crear_ticket_sin_web` + cerrar como cliente.
- **Cuota (€/mes):** siempre mensual. De la factura: líneas recurrentes sin prorrateo, con el intervalo de `planes.ts` (mensual) o de `price.recurring` / `plan.interval` (forma antigua); anual → /12. Si de alguna línea no se sabe el intervalo (forma 2025+ con un precio que no está en `planes.ts`), la factura **no toca** la cuota. Descuentos: se resta lo que trae la línea en `discount_amounts` o `pretax_credit_amounts` (tipo `discount`; si vienen las dos, la mayor), así que el MRR es lo que de verdad se cobra (un descuento de un solo mes baja la cuota ese mes hasta la factura siguiente). `customer.subscription.updated` calcula a precio de lista y, si la suscripción tiene descuentos, no pisa la cuota que ya hay.
- **Sustituidos:** un cliente con `sustituido_por` es una baja que nunca revive. Si un evento casa con él (por su cliente de Stripe, suscripción o sesión), se aplica al que lo sustituye.
- Compatibilidad de versiones de la API de Stripe: la suscripción de una factura puede venir en `invoice.subscription` (antigua) o en `invoice.parent.subscription_details.subscription` (2025+); el fin de periodo, en `subscription.current_period_end` o en `items.data[0].current_period_end`.

## Pantallas

Fase 1: selector, barra de Clientes (y barra inferior del móvil), «Resumen», «Clientes ha fallado». Fase 2: lista y ficha de cliente. Fase 3: Cobros, Sin asignar, Impagos, Facturas, Webs, Ajustes, Añadir cliente. Fase 4: en el CRM, «Copiar enlace de pago», chip de cliente y ticket cerrado → Clientes.

## MRR y cifras

- **MRR** = suma de `cuota` de `activo` + `cancela` + `impago`. **En riesgo** = la de `cancela` + `impago`.
- **Clientes activos** = `activo` + `cancela` + `impago`.
- Los clientes «Sin asignar» (`asignacion = 'pendiente'`) no cuentan en MRR, activos ni bienvenida hasta vincularlos; su pago sale en rojo en «Últimos movimientos». «Cancela pronto»: cancelaciones en los próximos 31 días.
- **MRR a fin de mes** (gráfico de 12 meses, `serie-mrr.ts`): clientes con cuota cuyo `alta_at` ≤ fin de mes y sin `baja_at` antes de fin de mes, con las mismas exclusiones que la cifra (ni «Sin asignar» ni sustituidos).
- **Un solo cliente vigente por lead:** al vincular un cliente de Stripe a un lead (el webhook o Ysst a mano desde «Sin asignar»), el cliente manual del lead (o uno de pago único sin suscripción) queda sustituido (`sustituido_por`, baja con la fecha de su alta) y le pasa notas, web y contacto. Si no, la cuota contaría dos veces.
