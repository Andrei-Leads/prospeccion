# Registro de cambios y decisiones

> Lo relevante que cambia o se decide en Prospección, con fecha. Lo más nuevo, arriba. Cada sesión añade aquí sus cambios y decisiones; el estado actual resumido está en [`contexto.md`](contexto.md).

## 27/12/2026

- **Nuevo — vigilancia con avisos en Slack** (Ysst: pagos con Stripe, emails con Zoho y poder crear webs desde el repo `kit`; aviso solo si algo se rompe, un mensaje diario a las 15:00 y una forma de probarlo a mano). Guía: `health/README.md`. Falta configurarla (secretos y Worker de Cloudflare) y el ensayo.
  - `health/features.json` (lista única), `health/gate.ts` (la puerta, en cada push) y `health/watcher/` (Worker de Cloudflare cada 5 minutos, base D1, página `status.andreileads.com` con «Test now»).
  - `GET /api/salud` en la app: sin login, protegida por `SALUD_CLAVE`; solo síes, noes y recuentos.
  - A las 14:30 el vigilante lanza la «Salud del workflow» de `kit`, que deja de avisar por email.
- **Decisión — la app sigue en Vercel**; en Cloudflare solo va el vigilante, para que una caída de Vercel no lo calle también.
- **Regla — la comprobación va antes que el código** en toda función nueva (`CLAUDE.md`).

## 16/12/2026

- **Stripe en live** (Ysst): endpoint live `we_1UnNTMPWbSNeoAknx6hdwbD5` (7 eventos) → producción, con su secreto y `STRIPE_MODO=live` en Vercel. **Portal de clientes live** configurado (Ysst: «Go ahead»): cancelar al final del mes pagado, sin prorrateo ni reembolso, motivo de baja; cambiar tarjeta; ver recibos; editar nombre, email, dirección, teléfono y NIF; sin pausa ni cambio de plan; página de acceso activada y privacidad andreileads.com/privacidad. Su enlace va en `ENLACE_PORTAL` (`planes.ts`).

- **Cambio — ficha del lead: guardar sin bajar** (Ysst: el primer bloque al final y «Guardar» / «Guardar y →» arriba de su tarjeta, para pulsarlos sin desplazarse). El resumen del lead (`BriefLead`) pasa del principio al final de la ficha, y los dos botones suben de abajo del todo a la cabecera de la tarjeta Canal · Notas · Próximo paso del panel de llamada. Sin cambios de lógica ni de atajos (⌘↵ sigue siendo «Guardar y →»).
- **Cambio — el botón «Aplazado» se llama «Contactado»** (Ysst: «Change "Aplazado" for "Contactado" in the app»). Solo cambia la etiqueta (ficha, tecla 7, «Hoy», avisos); el código guardado en `interacciones` sigue siendo `aplazado`, así que no hay migración y el historial y los números no cambian. El antiguo `contactado` sigue saliendo como «Contactado (antiguo)».
- **Cambio — tabla de `/llamar` en una sola pantalla** (Ysst: «Negocio is extended too much, I am not able to see the full data»). El subtítulo de Negocio (ciudad · dueño · a qué se dedica) iba en una línea sin cortar y la tabla, con ancho automático, se ensanchaba hasta sacar Etapa y Próximo paso por la derecha. Ahora la tabla usa `table-layout: fixed` con los % de cada columna, el nombre y el subtítulo se parten en varias líneas (se lee entero) y el teléfono no se parte. Ancho mínimo 900 px (sin web) / 1040 px (con web).
- **Cambio — títulos de la tabla de `/llamar` siempre visibles** (Ysst: que la lista se desplace y la fila Negocio, Teléfono, Reseñas… no se vaya arriba). La tabla se desplaza dentro de su tarjeta (alto = pantalla − 180 px, mínimo 320 px) y el `<thead>` es `sticky`.
- **Cambio — columna «Oficio de hoy» fija** (Ysst: que no se desplace con la página y, si tiene mucho contenido, que tenga su propio scroll). Clase `.lista-oficios` en `v2.css`: `sticky` arriba, alto máximo de la pantalla y scroll propio, solo a partir de 960 px (en móvil va encima de la lista).

## 16/12/2026

- **Prueba real del webhook de Stripe (sandbox, en producción con `STRIPE_MODO=test`):** pago de 19 € sin `client_reference_id` → `invoice.paid` y `checkout.session.completed` llegan y se procesan (`ok`); cliente en «Sin asignar» con su cobro. Fallo visto: la cuota quedó vacía, porque la forma nueva de la API (2026-11-18) no trae `recurring` en la línea de la factura y el precio del sandbox no está en `planes.ts`.
  - **Arreglo:** si no se sabe el intervalo, se deduce del largo del periodo de la línea (28–31 días = 1 mes; también 3, 6 y 12 meses; otro largo → no toca la cuota). Cuota del cliente de prueba puesta a 19 a mano.
  - Aviso: test y live comparten base; un pago de prueba con `client_reference_id` de un lead real le crea y cierra un ticket «Cliente».

## 15/12/2026

- **Cambio — pie de protección de datos en los emails de prospección** (Ysst: «Yes, go ahead», tras ver el pie de otro email en frío). RGPD art. 14: en el primer email a quien no nos dio sus datos hay que decir quién los trata, de dónde salen, para qué, la base legal (interés legítimo, art. 19 LOPDGDD) y cómo ejercer los derechos. No cambia el riesgo de LSSI art. 21 (email comercial no pedido), que sigue asumido.
  - `PIE_PROTECCION_DATOS` en `src/lib/tickets.ts`; `textoParaEnviar` lo añade al final de cada email que sale por «Enviar» (no se repite si el borrador ya lo trae). La ventana de «Enviar» avisa de que se añade. El borrador de `/analizar-web` no lo lleva; si Claude envía desde el chat, lo pega.
  - Identidad en el pie: solo «Andrei Leads» + email; nombre y NIE solo en la página de privacidad (Ysst, 15/12/2026: «sin mis datos personales» en el email). (repo `web-andreileads`, PR #1). Derechos en una línea corta al final, «Sus derechos: responda a este email · andreileads.com/privacidad», sin la AEPD (Ysst).
  - Firma de Zoho: Ysst pidió añadir el pie también ahí, para los emails que envíe a mano desde Zoho.

## 14/12/2026

- **Cambio — Robinson desde la nube** (Ysst: «If you can do it from the web, we'll keep doing it like this»): Edge Function `robinson` desplegada en Supabase (`supabase/functions/robinson/index.ts`, `verify_jwt`, idempotente). Claves en los secretos de Edge Functions. Ensayo probado: 3.489 teléfonos por consultar, cupo 0/30.000. `tsconfig` y ESLint ignoran `supabase/functions` (es Deno).
  - **Primera comprobación hecha (14/12/2026, 16:50):** 3.489 teléfonos consultados (todos con firma de Adigital), **363 figuran en Robinson** (10,4 %): 77 sin web y 286 con web. 9 de ellos ya se habían llamado antes; ninguno tiene ticket abierto. Cupo usado: 3.489 de 30.000. La primera prueba falló por el secreto mal copiado en Supabase (firma 403); Ysst lo corrigió.
  - **«Una vez en Robinson, nunca más»** (Ysst: «no quiero poder llamarlos»): las listas, «Hoy» y la ficha miran si el lead ha figurado **alguna vez** (no solo la última consulta); los tickets (Con web y Sin web) no traen el teléfono de esos leads, así que no hay botón de llamar; `--renovar` no los vuelve a consultar. Comprobado en la base: la cola sin web pasa de 644 a 582 (62 en Robinson) y ninguno de los 363 pasa el filtro.
  - Nota: la PR #20 se fusionó en la rama de la #19 cuando esta ya estaba en `main`, así que el código de Robinson no llegó a `main`; va en una PR nueva (rama `claude/project-thread-av91aj`, rehecha desde `main`).

## 13/12/2026

- **Base de datos:** migración `20261213100000_clientes.sql` aplicada en Supabase (producción incluida; Ysst: «Go ahead with all»). Solo añade tablas, vista y funciones. Serie de facturas: la siguiente es la 2026-62 (live y test).

- **Código — webhook de Stripe y «Clientes», arreglos de la revisión** (`docs/clientes.md`; migración sin cambios):
  - Vincular a mano un cliente de Stripe desde «Sin asignar» sustituye al cliente manual (o de pago único) del lead, como ya hacía el webhook: un solo cliente vigente y una sola cuota en el MRR.
  - El gráfico «MRR a fin de mes» excluye «Sin asignar» y sustituidos, como la cifra del MRR.
  - Cuota siempre mensual: la factura usa el intervalo del precio (o `planes.ts`) y resta los descuentos de la línea; si no sabe el intervalo, no toca la cuota. Una suscripción con descuento no la devuelve al precio de lista.
  - Una cancelación pedida en impago se guarda; al pagar, vuelve a «cancela». Un pago suelto fallido ya no deja en impago a un suscrito.
  - Evento del otro modo (live/test): 200 `ignorado` en vez de 400 (Stripe no lo reintenta días ni desactiva el endpoint); no se guarda.
  - Pagos asíncronos: un checkout `unpaid` no crea cliente ni alta; lo completa `async_payment_succeeded`; `async_payment_failed` solo deja una nota.
  - Un evento que casa con un cliente sustituido se aplica al que lo sustituye (antes podía violar `clientes_sustituido_check` y dar 500 en bucle).

- **Código — app «Clientes», repaso de calidad** (todas las pantallas a 1440 y 390, claro y oscuro, casos extremos y teclado):
  - Los cobros de un cliente «Sin asignar» ya no salen en «Facturas pendientes» ni en su contador ni en «Para hacer» hasta vincularlos (en «Cobros» ya tenían «Vincular»; así está en el canvas).
  - «Webs»: tras «Despublicar», primero las de clientes que cancelan o no pagan.
  - Ficha del lead (CRM): `md:hidden` / `max-md:hidden` no podían con el `display` en línea; en escritorio salían la cabecera y la barra «Resultado» del móvil, y en el móvil la columna de resultado siempre abierta. Ahora con `!`.
  - Diálogos de Clientes (añadir, factura, ficha): al cerrarlos, el foco vuelve al botón que los abrió.
  - «Para hacer»: un nombre muy largo se corta con «…» en escritorio. «Impagos»: el botón ya no toca el borde. Ficha del cliente: «Dueño» en lugar de «Nombre», como en el canvas.

- **Código — app «Clientes», fase 1 (frontend)** en la rama `claude/project-thread-m1zgqe`, sobre el backend ya hecho (`docs/clientes.md`). Diseño del canvas de Claude Design, filas «CLIENTES · …».
  - Dos zonas aisladas con grupos de rutas: `src/app/(crm)/` (las páginas de siempre, mismas URL) y `src/app/(clientes)/` (`/clientes/…`), cada una con su `layout.tsx` (su barra lateral) y su `error.tsx` («Algo ha fallado en Clientes / en el CRM», con «Reintentar» y el enlace a la otra app). El layout raíz se queda con proveedores, avisos, buscador y login.
  - Selector de apps arriba de la barra (opción 1A) en las dos apps y en la hoja «Más» del móvil. Cada app vuelve a su última página (en este navegador). **Atajos Alt+1 / Alt+2** (⌥1 / ⌥2 en Mac) en lugar de Ctrl/⌘+1/2, que Chrome reserva para las pestañas; no saltan con el foco en un campo de texto. Punto rojo: en el CRM, lo urgente de Clientes; en Clientes, lo vencido de «Hoy».
  - Barra de Clientes (abierta, contraída y barra inferior del móvil) con contadores de `/api/clientes/menu` (nuevo). Pantallas de fase 2 y 3 provisionales («En construcción»).
  - «Resumen» (`/clientes`): cifras, «Para hacer» (una acción por fila, lo rojo primero), MRR de 12 meses, últimos movimientos, salud de Stripe y primeros pasos sin clientes. «Marcar despublicada» por acción de servidor; «Copiar enlace para cambiar tarjeta» usa `ENLACE_PORTAL` de `src/lib/clientes/planes.ts` (**vacío: hay que poner el enlace del portal de clientes de Stripe**); el mensaje de bienvenida se edita en el mismo archivo.
  - `consultas.ts`: `contadoresMenu()` devuelve también `activos`; en `paraHacer()`, el impago trae `intentos` y «Cancela pronto» el `leadKey` (para «Llamar» → ficha del lead).

- **Cambio — Lista Robinson para las llamadas** (Ysst: ya adherido a la Lista Robinson como empresa; quiere comprobar todos los leads, que los que figuren no salgan en la app ni se puedan llamar, y que cada scraping nuevo lo tenga en cuenta, con SOP). Rama `claude/project-thread-av91aj`, montada sobre la del rediseño v2 (`claude/project-thread-tc5p8a`, PR 19) porque toca los mismos archivos.
  - **Datos (listarobinson.es/empresas):** una consulta vale 1 mes; tarifa bonificada gratis hasta 30.000 consultas al año. 3.622 leads, 3.489 con teléfono.
  - **Decisiones de Ysst:** nada programado (sin cron): un comando que lanza él, ahora con toda la base y luego en cada sesión de scraping. Con la consulta caducada (más de 30 días), el lead **sigue** en las listas y la ficha avisa (opción «Only warn, don't hide»).
  - **Migración `20261213000000_robinson.sql` (aplicada en Supabase el 13/12/2026, OK de Ysst en la tarjeta):** tabla `robinson_consultas` (lead, canal, valor consultado, `figura`, sectores, firma de Adigital, fecha), vista `robinson_estado` (última consulta, `mismo_telefono`, `vigente`) y función `robinson_permite_llamar`. Solo añade; `leads` y `no_llamar` no se tocan (Robinson puede cambiar; «no llamar» es para siempre).
  - **App:** `FUENTE_SIN_WEB` y `FUENTE_CON_WEB` (`src/lib/seccion.ts`) exigen una consulta del teléfono actual que diga que no figura: afecta a listas, «siguiente» y contadores. «Hoy» quita los que figuran. En la ficha, «En la Lista Robinson» sustituye al botón de llamar; si está caducado o sin consultar, aviso encima del botón.
  - **Script `scripts/robinson.ts`** (`npm run robinson`): ensayo por defecto; `--aplicar` consulta los leads nunca consultados con su teléfono actual; `--renovar N` además renueva N caducados (compromisos primero, luego puntuación). Tandas de 60, guarda cada tanda, se puede relanzar, y se niega a pasar del cupo anual (`ROBINSON_CUPO_ANUAL`, 30.000 por defecto). `robinson.mjs` exporta ahora `consultarRobinson` (el CLI de `/analizar-web` funciona igual).
  - **Probado:** migración y consultas en un Postgres 16 local (consultado/libre, figura, caducado, teléfono cambiado, sin consultar); el script entero contra esa base con la API de Adigital simulada (ensayo, 132 consultas en 3 tandas, relanzar sin pendientes); tipos, lint, 80 pruebas y `next build`. **Sin probar:** la API real de Adigital (faltan las claves).
  - **Orden para ponerlo en marcha:** claves en `.env.local` → aplicar la migración → `npm run robinson -- --aplicar` → desplegar. Si se despliega antes de consultar, las listas salen vacías.
  - SOP: `docs/robinson.md`.

## 12/12/2026

- **Código — rediseño v2 implementado en la rama `claude/project-thread-tc5p8a`** (Ysst: «Implement everything in a new branch… then create a new deployment in vercel»; pasa a `main` solo cuando Ysst lo vea bien en la vista previa). Textos tal cual el canvas. Opciones elegidas por Claude, cambiables: «Hoy» 2A (lista) y brief 4A (siempre abierto).
  - Tokens `f-*` y Geist en toda la app (`src/app/v2.css`), menú lateral, buscador, «Hoy» en `/` (la cola pasa a `/llamar`), ficha nueva (brief + línea de tiempo + panel de llamada con canal, motivo del «no» y próximo paso), tablero y página de ticket **Sin web** (`/tickets/sin-web`, `/tickets/[id]`), diálogos Cliente / Perdido / En pausa y «Números» (`/numeros`, embudo del mes frente al anterior; qué cuenta cada paso, en `src/lib/numeros.ts`).
  - «Interesado» en un lead sin web crea su ticket Sin web en la misma operación y abre «Agendar».
  - Brief: tabla `briefs` (lo escribe `/resumir-lead <lead_key>` o Ysst a mano).
  - **Migraciones aplicadas en Supabase** (Ysst: «Yes, additive migrations»): `20261212000000_crm_v2` (columna `pipeline` en tickets, etapas Sin web, funciones, canales y motivos en `interacciones`), `20261212010000_briefs`, `20261212020000_motivo_no_responde`. Solo añaden; lo existente sigue funcionando.
  - También: tablero Con web y «Cerrados» (Sin web + Con web) con el estilo nuevo, «Webs a mejorar», `/buscar` y login. Pendiente: la página de detalle de un ticket Con web sigue con el diseño anterior.

- **Diseño — prototipo del rediseño v2 en un canvas de Claude Design** (Ysst: brief «Prospección CRM, new design (v2)»; nada cambia aún en el código): https://claude.ai/artifact/N59P1qCk1NnUirgX7ET2up
  - 34 artboards con los entregables del §12: sidebar (expandida, contraída, barra inferior del móvil), «Hoy» A/B/móvil/vacío, cola (oficios, tabla, agotado, sin oficio), ficha A (brief fijo + línea de tiempo) y B (brief plegable + pestaña Web + resultado armado + atajos), estados del panel de llamada, ficha en el móvil y hoja «Resultado», tableros Sin web/Con web (panel lateral, arrastre, aviso «Llamar»), página del ticket (Demo lista, oferta, email + diálogo Robinson), diálogos de cierre, «Cerrados», «Números», búsqueda, «Webs a mejorar» + /buscar, login, tema claro y hoja de componentes.
  - Colores solo con los tokens del brief (`f-*`, `naranja`, `estrella`) en una hoja de estilos compartida; iconos lucide en lugar de los emoji de la ficha.
  - Decisiones de diseño a revisar: «Próximo paso» sustituye a la columna «Compromiso» en la cola; el selector de oficio es una columna secundaria dentro de la página; el brief, la línea de tiempo y el panel de llamada son piezas compartidas (ficha, ticket, panel lateral).
  - **Pantallas que faltaban** (Ysst: «Follow-up for Claude Design: missing screens»), 45 artboards en total:
    - Ticket Sin web: «Ahora: agendar la videollamada» (fecha, hora, plataforma, enlace opcional, «Agendar») y, tras agendar, el WhatsApp de confirmación con «Copiar mensaje de confirmación»; «Ahora: construir la demo» (`/construir-web`, «Confirmado por WhatsApp», «Recordatorio el día antes»); «Ahora: seguimiento» con los puntos +2, +5 y +10, «Aceptó», «Rechazó», «Hice seguimiento» y «¿Cerrar el expediente?» tras el tercero sin respuesta.
    - Ticket Con web: editor del email («Asunto», «Email», «¿Por qué lo cambias? (opcional)», «Guardar mi versión»).
    - «Informes» con «2 versiones anteriores» abierto (solo «Ver»; no se añadió «Restaurar» porque no está en el brief).
    - Ficha: pestañas «Fotos» (con fotos, «Descargando… (hasta 1 min)», foto rota, aviso ámbar sin fotos, Street View), «Reseñas» («💬 Respuesta del propietario», vacía) y «Horario» (hoy/mañana, «🏷️ Atributos de Google», vacía).
    - Cola Sin web: fila con la etapa «Contactado (antiguo)».

## 9/12/2026

- **Cambio — «siguiente» salta los «web mejorable» y, con «abiertos primero», los cerrados** (Ysst: llamando carpintería metálica con «Ahora mismo» activado, tras marcar «Buzón» y pasar al siguiente le salían negocios ya marcados «web mejorable»):
  - **Causa 1:** la marca «🌐 Web mejorable» no sacaba al lead de la cola: los 8 marcados son de la sección sin web (Google dice que no tienen web, pero Ysst se la encontró), y 7 seguían en `cola_llamadas`.
  - **Causa 2:** «Ahora mismo» no es un filtro, es un orden: los abiertos van arriba y debajo siguen los cerrados y los sin horario. «Siguiente» era la fila de debajo, abierta o no.
  - **Arreglo:** la sección sin web (lista, contadores de oficios, flechas de la ficha y portada) excluye los leads que están en `webs_mejorables` (`FUENTE_SIN_WEB` en `src/lib/seccion.ts`; quitar la marca los devuelve; siguen en `/webs-mejorables`). Con `?orden=abierto`, las flechas ← → y «guardar y siguiente» saltan a quien esté abierto ahora (`soloAbiertos`, `estaAbierto`, `vecino` en `src/lib/orden.ts`); si no queda ninguno abierto, no hay siguiente. La lista sigue mostrando los cerrados abajo. Sin cambios en el esquema. La sección con web no cambia (ahí los marcados van delante a propósito).
  - Carpintería metálica: 131 → 124 en cola.

## 8/12/2026

- **Cambio — botón «Enviar» en la página del ticket** (Ysst: enviar el email desde donde lo edita, sin volver al chat; plan explicado y aprobado por Ysst antes de construir):
  - **Cómo:** `POST /api/tickets/[id]/enviar-email` con la fila del ticket bloqueada (`FOR UPDATE NOWAIT`): comprueba versión, etapa «Web analizada», «no llamar», email de contacto, Robinson, asunto y línea de baja; envía por la API de Zoho Mail (`src/lib/zoho.ts`, desde «Andrei · Andrei Leads <andrei@andreileads.com>», cuenta 8727552000000002002, texto plano, sin correcciones) y mueve el ticket a «Email enviado» en la misma transacción. Si Zoho falla, nada cambia; si Zoho envía y el movimiento falla, avisa de pulsar «Marcar como enviado» (nunca envía dos veces).
  - **Robinson:** la base no lo consulta; si el email no está `apto`, la ventana pide marcar «He comprobado este email en la Lista Robinson» y se guarda como `apto`. `en_robinson` bloquea el botón.
  - **Firma:** la API de Zoho no añade la firma; el borrador lleva la suya, y sin la línea de baja («contesta «no»…») no se envía.
  - **Migración `20261208000000_tickets_email_desde_app.sql` (aplicada en Supabase el 8/12/2026, OK de Ysst):** solo añade `registrar_email_enviado` (como `marcar_email_enviado`, con nota en el historial).
  - **Claves:** `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN` en Vercel (Self Client en api-console.zoho.eu, permiso `ZohoMail.messages.CREATE`) y en Bitwarden. Sin ellas, el botón responde que falta configurarlo.
  - «Marcar como enviado» se queda para los emails enviados a mano desde Zoho.
  - Probado: tipos, lint, build, pruebas unitarias y la transacción contra un Postgres 16 local con un Zoho falso (Robinson, versión vieja, Zoho caído, doble clic → un solo envío, enviado sin marcar). **Sin probar:** el envío real por Zoho y la ventana en el navegador (el login no se salta en local).

## 7/12/2026

- **Cambio — email de contacto en el ticket** (Ysst: al enviar los emails desde el chat, Claude no encontraba la dirección de Tecnoterrazas, VH y Milímetro; opción elegida por Ysst: «columna en el ticket»):
  - **Causa:** `leads.emails` está vacío en toda la base (el scraper no lo trae) y la dirección que encuentra `/analizar-web` (v3.1+) solo vivía en `informes.datos -> 'email_contacto'` del brief. Los tickets 1–8 se analizaron antes de la v3.1.
  - **Migración `20261207000000_tickets_email_contacto.sql` (aplicada en Supabase el 7/12/2026, OK de Ysst en la tarjeta):** columnas `email_contacto`, `email_estado` (apto / sin_email / en_robinson / sin_consultar), `email_fuente`, `email_actualizado_at/_por` en `tickets` y función `guardar_email_contacto`. Solo añade; no sube `version`. Nombre, teléfono y web no se copian: se leen del lead por `lead_key`.
  - **`/analizar-web` v3.2:** guarda el email también en el ticket (paso 6). Quien envía el email lo lee de `tickets.email_contacto`.
  - **App:** el email sale bajo el nombre del negocio en `/tickets/[id]` (copiar, estado, fuente, «Cambiar»/«Añadir»); ruta `POST /api/tickets/[id]/email-contacto`. Lo escrito a mano queda «Robinson sin comprobar».
  - **Relleno:** tickets 1, 2, 3, 5, 6, 7, 8 y 9 con el email de su web (todos `sin_consultar`: Robinson sin mirar).

## 5/12/2026

- **Decisión — fuera las notas de voz de la app** (Ysst, tras probarla: prefiere el chat). Se quitan la pestaña «🎙 Notas», el botón, las rutas `/api/notas` y `herramientas/transcriptor/` (revert del PR 14). **Flujo nuevo:** Ysst pega el lead (id, nombre o teléfono) en un chat de Claude, graba un audio desde la web de Claude y Claude guarda el resumen en `notas` por el conector de Supabase (instrucciones en `CLAUDE.md`). Las tablas `notas` y `notas_audio` siguen en Supabase (migración 0004 aplicada el 5/12).

## 4/12/2026

- **Cambio — notas de voz (y escritas) en la ficha de cada lead** (petición de Ysst: dejar registro de 50 llamadas al día y que Claude lo pueda resumir; OK de Ysst a Whisper en el PC, nada de pago):
  - **Sin fichas nuevas:** los 3.622 leads (847 sin web) ya tienen ficha; las notas valen para todos. Leads que no vengan del scraper («crear lead a mano»): más adelante.
  - **Migración `20261204000000_notas.sql` (aplicada en Supabase el 5/12/2026 con OK de Ysst):** `notas` (texto, origen voz/texto, estado pendiente → transcribiendo → lista | error) y `notas_audio` (bytea, borrado a los 60 días). El audio en la propia base y no en Storage: sin claves nuevas en Vercel ni en el PC; ~90 KB por nota de 30 s (la base ocupa 28 MB de 500).
  - **App:** pestaña «🎙 Notas» y botón «🎙 Nota de voz» en la barra de la ficha. `MediaRecorder` Opus 24 kbps (mp4 en Safari), tocar para empezar/parar, máximo 5 min, «Reintentar subida» si falla, refresco cada 4 s mientras hay pendientes, corregir y borrar (doble pulsación). Rutas `/api/notas`, `/api/notas/[id]` y `/api/notas/[id]/audio`. Si la migración no está aplicada, la ficha sale igual y la pestaña lo dice.
  - **Transcriptor:** `herramientas/transcriptor/` (Python, faster-whisper 1.2.1 + `large-v3-turbo` int8 en la CPU, servicio systemd de usuario, `instalar.sh`). Toma las notas con `FOR UPDATE SKIP LOCKED`, recupera las atascadas a los 15 min, 3 intentos, nombre del negocio como pista. PyAV fijado a 18.0.0 (con la 19, faster-whisper 1.2.1 falla).
  - **Regla:** solo la voz de Ysst tras la llamada; nunca grabar la llamada (consentimiento).
  - Probado: tipos y lint; migración y funciones de `lib/notas.ts` contra un Postgres 16 local; el transcriptor de punta a punta contra esa base (nota pendiente → lista) con el modelo `tiny` y un audio webm/Opus. **Sin probar:** la grabación en el navegador (el login no se salta en local) y la velocidad de `large-v3-turbo` en el PC de Ysst.

- **Cambio — resultado «Núm. no existe»** (PR 13, fusionado): botón nuevo en la ficha; reutiliza el código `numero_erroneo`, que `lead_estado` ya trata como descartado (sale de la cola sin `no_llamar`). Sin migración.

- **Cambio — mandar el número al móvil también desde la app en la nube** (Ysst: en Vercel no funcionaba; OK de Ysst al ayudante del PC):
  - **Causa:** la vía D ejecuta `kdeconnect-cli` en el servidor; en Vercel el servidor está en Irlanda y no tiene KDE Connect, así que desde la migración a Supabase la nube solo ofrecía el enlace `tel:`, que en el PC de Ysst no llegaba al móvil (aceptado el aviso de Chrome, tampoco). El PR 9 (dub1, buscador) no tocó esto.
  - **Arreglo:** `herramientas/ayudante-marcar/` — servicio Node sin dependencias en `127.0.0.1:47160` (servicio de usuario systemd, `instalar.sh`). El navegador le pasa el número y él ejecuta `kdeconnect-cli --share`. Clave obligatoria (Bearer, en `~/.config/andrei-leads/ayudante-marcar.env` y en el `localStorage` del navegador), E.164, `execFile`, CORS con `Access-Control-Allow-Private-Network`.
  - Vía **E** «Ayudante del PC» en `lib/marcar.ts` (la de serie en la nube) + `lib/ayudante.ts`; en la nube vuelve la flechita con E y A y un campo «Clave del ayudante». Si el ayudante no contesta, se prueba el `tel:`.
  - Probado: el ayudante con un `kdeconnect-cli` falso (clave mala 401, número con `;` 400, envío correcto) y una petición entre orígenes desde Chromium (preflight + 200). **Sin probar** en el PC de Ysst ni con el móvil real.

## 3/12/2026

- **Cambio — `/analizar-web` v3.1: email de contacto + Lista Robinson** (petición de Ysst: que Claude busque a qué email escribir y lo compruebe en Robinson):
  - Paso 3a.5: candidatos desde `leads.emails`, la ficha y la web (contacto, aviso legal, privacidad); MX comprobado por DNS sobre HTTPS (MX nulo = no recibe correo, como en DAGO); se prefiere el genérico del propio dominio.
  - Nuevo `.claude/skills/analizar-web/robinson.mjs` (sin dependencias): hash SHA-256 de «02» + email normalizado y llamada firmada (AWS SigV4) a `api.listarobinson.es/v1/api/user`, según el cliente oficial `adigital-org/slr-client`. Solo viaja el hash. Hashes comprobados contra los tests oficiales; la llamada real está **sin probar** hasta tener claves.
  - Estados en `datos.email_contacto` del brief: `apto`, `sin_email`, `en_robinson`, `sin_consultar`; si no es `apto`, el borrador empieza con «⚠️ NO ENVIAR…». Se guarda la firma de Adigital (prueba de la consulta; vale 1 mes).
  - **Falta (Ysst):** registrar Andrei Leads en listarobinson.es/empresas (tarifa bonificada gratis hasta 30.000 consultas/año), generar las claves API y ponerlas en el entorno como `ROBINSON_API_KEY` y `ROBINSON_API_SECRET`.
  - DAGO (ticket 2): `info@aluminiosdavidgomez.es` sale en su web, pero el dominio tiene MX nulo: el correo rebotaría.

- **Cambio — los emails aprenden el estilo de Ysst** (petición de Ysst: darles su toque personal y que los siguientes salgan con su estilo; OK de Ysst al diseño, editar antes y después de enviar):
  - **App:** botón «Editar» en el borrador del ticket («Web analizada») y «Editar el email enviado» en «Email enviado» y «Llamar». Asunto, texto y «¿Por qué lo cambias?» (opcional). Se guarda como **versión nueva** del informe `email` con `creado_por = 'ysst'` (el original de Claude no se toca) y `datos` = `{asunto, editado_de, original_claude, nota, etapa, autor}`. «Copiar email» copia ya la versión de Ysst.
  - Ruta `POST /api/tickets/[id]/email-editado` (`guardar_informe`, que ya rechaza tickets cerrados y leads «no llamar»); si hay una versión más nueva que la de la pantalla, 409 y recarga; sin cambios, no guarda. **Sin migración.** Lógica pura (`partesEmail`, `componerEmailMd`, `validarEdicionEmail`) en `lib/tickets.ts` con pruebas. `input` de shadcn añadido (sin el paquete `cn` que mete el CLI).
  - **Skill `/analizar-web` v3:** el paso 5 lee `estilo-emails.md` (reglas de voz, estructura y palabras; empieza vacío) y los últimos 8 pares «borrador de Claude → versión final de Ysst» con sus notas; el archivo manda sobre los ejemplos y las reglas fijas (sin demos, sin precios, remitente, baja) siempre se cumplen. Cada 5 ediciones nuevas propone cambios al archivo; solo se editan con OK de Ysst.
  - Probado: pruebas unitarias, `next build`, las consultas SQL de la ruta y de la skill contra un Postgres 16 local (dos ediciones seguidas, notas encadenadas, «no llamar» rechazado) y la consulta de la skill contra Supabase (solo lectura; 0 filas, aún no hay ediciones). **Sin probar en el navegador** (el login de Supabase no se salta en local): revisarlo en la vista previa de Vercel.

- **Cambio — buscar un lead por el teléfono que te llama** (petición de Ysst: un lead devuelve la llamada y hay que tener su ficha delante al instante; OK de Ysst al plan y a medir la velocidad con subagentes):
  - Botón de teléfono siempre visible (abajo a la derecha; en el móvil, redondo y grande) y tecla `/` en el ordenador. Se pega o teclea el número en cualquier formato (`+34 635 48 90 12`, `0034…`, `635.48.90.12`, sin prefijo o un trozo de ≥ 4 cifras).
  - **Sin migración:** `phone_normalizado` ya es siempre `34` + 9 dígitos (3.489 de 3.622 leads; los 4 extranjeros usan los dígitos de `phone`). Buscar en la base tarda ~2 ms sin índice (medido con EXPLAIN); un índice no compensa a este tamaño.
  - **Velocidad (lo que midieron los dos subagentes):** el índice de teléfonos (`GET /api/telefonos`, ~100 KB comprimido, `private, no-cache` + `ETag`; si no cambió, 304 sin cuerpo) se descarga en segundo plano al abrir la app y al volver a ella, y la búsqueda es local (< 1 ms). Número completo con un solo lead → abre la ficha solo, sin pulsar nada. Si un trozo deja un único candidato, su ficha se precarga entera (`router.prefetch` completo) y el toque es instantáneo (47 ms frente a 395 ms sin precarga, en local). `negocio/[leadKey]/loading.tsx` pinta un esqueleto al instante. Número que no está en el índice → `GET /api/telefonos?tel=` (respaldo en la base). 94 números son de más de un lead (cadenas, sedes): se listan.
  - En el móvil la app no es adaptable y el navegador la aleja: el botón y el panel van en una capa que sigue a la pantalla real (`visualViewport`), siempre en la esquina y a tamaño de dedo.
  - `/buscar?tel=…`: redirige a la ficha en la misma petición (para atajos del móvil).
  - Ficha más rápida para todos: `getNegocio` y el ticket salen en paralelo con el resto de consultas (un viaje menos a la base); pool de `pg` a 6 conexiones (la ficha lanza 7 consultas a la vez) y 5 min de inactividad en vez de 10 s (cada conexión nueva paga TCP + TLS + SCRAM).
  - **`vercel.json` con `regions: ["dub1"]`:** la base está en `eu-west-1` (Irlanda) y las funciones probablemente en `iad1` (EE. UU., la región por defecto): ~80 ms por cada viaje a la base. Es el mayor ahorro de todos y afecta a toda la app; Ysst decide al fusionar.
  - Lógica pura en `lib/telefono.ts` con pruebas (`telefono.test.ts`). Probado con Playwright (iPhone 13 y escritorio) contra un Postgres 16 local con 3.600 leads inventados: pegado completo, número compartido, trozo con precarga, número desconocido, extranjero y `/`.
  - Pendiente (no hecho, para no chocar con otros hilos): `puestoEnCola` trae las 651 filas de `cola_llamadas` (~29 ms) solo para saber el anterior y el siguiente; se podría calcular en SQL o cargar después.

- **Cambio — `/analizar-web` v2** (lluvia de ideas con Ysst sobre qué analizar en una web existente; OK de Ysst para escribirla, axe-core incluido):
  - De 4 a **6 subagentes**: A negocio + ficha de Google (categorías, fotos, respuestas a reseñas, publicaciones), B técnica (+ PageSpeed/CrUX, cabeceras, CMS, si mide con GA4/píxel, cookies y terceros **medidos** antes de aceptar, dominio por RDAP, SPF/DMARC por DNS sobre HTTPS), C diseño y conversión (+ test de 5 segundos, vista previa al compartir por WhatsApp, accesibilidad con axe-core), D imágenes (+ peso, formato, tamaño servido), **E competencia local** y **F presencia fuera de la web** (directorios, redes, Wayback).
  - **Decisión:** la competencia sale de **nuestra base** (`leads` del mismo nicho a ≤ 15 km, por reseñas), no de Google Maps en vivo (bloqueos o API de pago).
  - Cada hallazgo lleva `para` (`dueño`/`técnico`), `gravedad` y `evidencia`. Brief y email solo con los de «dueño»; todo va en `datos.hallazgos` del brief para `/informe-completo`. Sin cambios en la base.
  - Sin conectores nuevos ni paquetes instalados: Playwright de la nube, `curl`, `openssl`, `jq`; axe-core se descarga fijado (4.10.2) a la carpeta temporal. Solo comprobaciones pasivas (nada de escáneres de vulnerabilidades; ≤ 30 páginas por web).
  - **Falta (Ysst):** clave gratuita de PageSpeed Insights como secreto `PAGESPEED_API_KEY` del entorno (sin clave, la API da 429). Probado en la nube: script de Playwright + axe y consulta de competencia; `web.archive.org/cdx` corta la conexión, se usa `archive.org/wayback/available`.

- **Cambio — tema claro con conmutador** (petición de Ysst: «la app de prospección en claro, con un botón»):
  - **Decisión de Ysst:** sigue el tema del dispositivo (claro de día, oscuro si el sistema lo está) y un botón sol/luna junto a «Salir» (abajo a la derecha, en todas las páginas, también en el login) lo sobrescribe; se recuerda en ese navegador (`localStorage`, clave `tema`). Si al pulsar se vuelve al tema del dispositivo, queda otra vez en automático.
  - `next-themes` (ya estaba en `package.json`; sin dependencias nuevas) pone `.light` o `.dark` en `<html>` antes de pintar, sin parpadeo. Componentes en `src/components/tema/`.
  - `globals.css`: la paleta pasa de `@theme inline` a `@theme` (las clases usan `var(--color-…)` y el tema cambia en tiempo de ejecución). Oscuro = los mismos valores de siempre; claro = bloque `.light` en papel cálido con el mismo significado (verde = adelante, ámbar/naranja = mira antes, rojo = no llames). Sombras con `var(--sombra)`.
  - Los ~120 hexadecimales sueltos de los componentes (sobre todo la lista) pasan a tokens con nombre (`sobre-tinta`, `sobre-color`, `tinta-3`, `tenue-3`, `lateral`, `f-hoja`…), con el mismo valor en oscuro. **Regla:** ningún color escrito a mano en un componente; todo color nuevo va en los dos bloques de `globals.css`.
  - Probado en local contra una base Postgres 16 con datos inventados: lista, ficha, tablero, ticket, webs mejorables y con web, en claro y oscuro (escritorio y 390 px); el botón cambia, se recuerda al recargar y vuelve a «sistema».

- **Cambio — arrastrar tarjetas en el tablero** (petición de Ysst: mover a mano un ticket entre columnas, p. ej. de «Analizando» a «Web construida»):
  - Migración `supabase/migrations/20261203000000_tickets_mover_libre.sql` (solo añade): `mover_ticket_libre` y `tarea_encaja`. No toca tablas ni funciones de 0002. **Aplicada en Supabase el 3/12/2026** (OK de Ysst, 06:50 h, por el conector); comprobado: funciones con `search_path` fijo, sin permisos para `anon`/`authenticated`, y un movimiento de prueba en una transacción deshecha. Pruebas en `supabase/tests/tickets_mover_libre.sql` (Postgres 16 local, pasan junto a las de 0002).
  - Reglas: de cualquier columna abierta a cualquier otra; los cierres («Cliente», «No interesado», «Descartado») piden confirmación; un cerrado nunca se reabre; lead en «no llamar» solo se cierra; misma versión que vio la pantalla e historial en `ticket_eventos` (nota «Movido a mano en el tablero.» si no hay otra).
  - Mismos efectos que el movimiento normal: «Email enviado» pone `email_enviado_at = ahora` (arranca los 2 días laborables para «Llamar»); «Llamar» a mano, sin alerta; «Interesado» encarga el informe completo; los cierres definitivos ponen `no_llamar` y apuntan el toque en `interacciones`. La cola de Claude sigue al ticket: «Nuevo»/«Analizando» encargan un `analizar`, y las tareas que ya no encajan en la etapa nueva se cancelan («Cancelada: el ticket se movió a mano a …»).
  - App: ruta `POST /api/tickets/[id]/mover-libre`; tablero con arrastre propio (eventos de puntero, sin librería nueva): ratón directo, pulsación larga en el móvil, desplazamiento automático en los bordes, soltar también en las pastillas de etapas, barra de cierres abajo, Esc cancela; menú «Mover a…» en cada tarjeta para teclado. Movimiento optimista: si la base lo rechaza (otra pestaña, Claude o «Llamar» automático lo movieron), vuelve a su sitio y recarga. `dropdown-menu` de shadcn añadido (sin el paquete `cn` que el CLI metía por error). `CONFIRMAR` pasa a `components/tickets/comun.ts`.
  - Probado en local contra una copia de la base (Postgres 16) con Playwright: escritorio (ratón, pastilla, Esc, cierre con confirmación y motivo, menú con teclado, conflicto de versión) y móvil (iPhone 13: deslizar no arrastra, pulsación larga + arrastre, autodesplazamiento, toque abre el ticket).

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
