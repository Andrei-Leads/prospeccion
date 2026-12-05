# web · Ficha de negocio

Aplicación de prospección telefónica. Next.js 16 + shadcn/ui + Tailwind v4,
sobre la misma base de datos que el resto del proyecto.

El diseño viene de Claude Design (`Ficha de negocio dark.dc.html`). El prompt
que lo generó está en el vault: `04-sistema/prompt-claude-design-ficha-negocio`.

## Arrancar

```bash
cd web
npm install     # solo la primera vez
npm run dev     # http://localhost:3010
```

Postgres tiene que estar levantado (`docker compose up -d postgres` en la raíz).
Las credenciales se leen de `web/.env.local`, que apunta al puerto publicado en
`localhost`. **La app corre en el host, no dentro de Docker**, y no toca el CRM
viejo del puerto 8090.

> El puerto 3010 no es casualidad: el 3000 lo ocupa `pavimentos-albufera`.

```bash
npm test        # 32 pruebas: cálculo de horarios y orden de la tabla
npm run lint
npm run build
```

## Trabajar un solo oficio

`?nicho=` acota la cola entera, y las flechas ← → lo arrastran:

    /negocio/<leadKey>?nicho=fontaneria

Sin esto, el «siguiente» de después de guardar te sacaría del oficio que habías
elegido para hoy. La cola **se recalcula en cada carga**: al guardar, el lead
sale de `cola_llamadas` y el contador «43 / 118» salta un número. Es cosmético y
está aceptado — el orden es determinista, así que el siguiente sigue siendo un
lead del nicho sin tocar.

## Marcar desde el móvil

KDE Connect ya es el handler de `tel:` en este equipo y el móvil está vinculado:

```bash
xdg-mime query default x-scheme-handler/tel   # → org.kde.kdeconnect.handler.desktop
kdeconnect-cli -l                             # → el móvil, si está accesible
```

Así que un clic en el teléfono de la ficha puede bastar. Para saber cuál de las
cuatro vías funciona: **http://localhost:3010/prueba-kde**. La primera vez Chrome
pregunta si abre una aplicación externa — marca «recordar» y acepta.

`POST /api/marcar` es el plan de reserva. Valida el número contra E.164 y usa
`execFile`, nunca `exec`: un número con `;` dentro por un `exec` sería ejecución
de órdenes arbitrarias. La vía `share` necesita `KDECONNECT_DEVICE` en
`.env.local` (el id que lista `kdeconnect-cli -l`).

## 🔴 Los leads son intocables

Esta aplicación hace **SELECT** sobre `leads` y nada más. Lo único que escribe
es un **INSERT en `interacciones`** (`src/app/api/interaccion/route.ts`).

La única escritura sobre `leads` que ocurre al usarla es el disparador
`trg_interacciones_no_llamar`, que ya existía en el esquema y marca
`no_llamar` cuando se registra esa baja.

## Cómo está partido

| Fichero | Qué resuelve |
|---|---|
| `src/lib/horario.ts` | `¿abierto ahora?` · 6 estados · Europe/Madrid · horario partido · tramos que cruzan medianoche |
| `src/lib/fotos.ts` | Separa fotos propias / Street View / descartadas |
| `src/lib/resenas.ts` | Normaliza reseñas y detecta si el dueño responde |
| `src/lib/atributos.ts` | Parsea `leads.about` (TEXT con JSON dentro) |
| `src/lib/resultados.ts` | Los 16 resultados, sus grupos, cadencias y atajos |
| `src/lib/negocio.ts` | La consulta de la ficha |
| `src/lib/cola.ts` | Orden de la cola, el anterior/siguiente y el filtro por nicho |
| `src/components/ficha/` | La ficha de un negocio |
| `src/components/lista/` | La lista de llamadas |
| `src/lib/marcar.ts` | Las 4 vías de marcado, la elegida y cómo se recuerda |
| `src/app/prueba-kde/` | Banco de pruebas de las 4 vías, aislado de la ficha |
| `src/app/api/marcar/` | Las vías C y D, que se ejecutan en el host |
| `src/app/prueba-kde/` | 🧪 **Página desechable.** Prueba las 4 vías de mandar un número al móvil. Se borra en cuanto se sepa cuál funciona |
| `src/app/api/marcar/` | Marcar por KDE Connect desde el host. Plan de reserva si Chrome bloquea el `tel:` |

## Las dos pantallas

| Ruta | Qué es |
|---|---|
| `/` | **La lista de llamadas.** Eliges el oficio del día y ves a quién llamar |
| `/?nicho=fontaneria` | Ese oficio ya elegido |
| `/negocio/<leadKey>?nicho=fontaneria` | **La ficha**, con la cola acotada a ese oficio |

Con `?nicho=` la cola es **solo ese oficio**: el contador, las flechas ← →, los
atajos de teclado y «Guardar y →» se mueven dentro del gremio y no te sacan de
él a mitad de tanda. Sin el parámetro, la cola es la de siempre (674).

🔴 **El orden de la lista y el de las flechas es el mismo, y tiene que seguir
siéndolo.** Vive en una sola constante, `ORDEN_COLA` (`src/lib/cola.ts`), que
importa `lista.ts`. Si divergieran, pinchar la fila 5 y pulsar «siguiente» te
llevaría a un negocio que no es el 6 de la lista que acabas de mirar.
**La prueba es la igualdad**, no que el → siga cayendo en el oficio: la fila 1
de la lista tiene que ser el «ficha 1 / N» de la ficha.

### Ordenar la tabla: `?orden=`

Las cabeceras **Reseñas** y **Ahora mismo** son pulsables. Tres estados:

| Clic | `?orden=` | Qué hace |
|---|---|---|
| 1º | `resenas` / `abierto` | Lo mejor arriba (↓) |
| 2º | `-resenas` / `-abierto` | Al revés (↑) |
| 3º | *(sin parámetro)* | Se apaga y vuelve el orden de la cola (↕) |

⚠️ **El tercer estado no sobra.** El orden de la cola es la recomendación del
sistema —a quién conviene llamar antes—; sin forma de volver, un clic de
curiosidad te la quitaría para el resto de la tanda.

🔴 **El orden viaja en la URL y lo aplican las DOS pantallas**, con el mismo
módulo (`src/lib/orden.ts`). No es un adorno del cliente: si la tabla se
reordenara solo en el navegador, pinchar la fila 5 y pulsar «siguiente» te
llevaría al 6 de la cola, no al 6 de lo que estás mirando.

⚠️ **Se ordena en TypeScript, no en SQL**, porque «¿está abierto ahora?» no se
puede calcular en la base: sale de `open_hours` con el horario partido, la
medianoche y la hora de Madrid. Consecuencia asumida: una lista cargada a las
13:59 y una ficha abierta a las 14:01 pueden diferir en un negocio que acaba de
cerrar. Se corrige al recargar.

🔴 **La regla que comparten los dos criterios: el dato que falta nunca gana una
ordenación.** Un negocio sin reseñas tiene `review_rating = 0`, y eso no es una
nota mala: es que no hay dato. Si se ordenara como un cero, al pedir «peor
valorados primero» saldrían 124 negocios que pueden ser de los mejores
candidatos. Igual con «sin horario»: no es lo más cerrado, es que no se sabe.
Los dos van al final **en las dos direcciones**, y hay pruebas que lo fijan.

### Los tramos de la barra lateral

`MINIMO_OFICIO = 4` sale del diseño, que lo dice con todas las letras. **El
`MINIMO_TANDA = 50` es una calibración sobre las cuentas del 2026-08-30**, no
una regla derivada de nada: reproduce la agrupación del diseño con los datos de
hoy. Las cuentas se mueven con cada oleada — si la lista de arriba se queda en
uno o se llena de oficios flojos, ese número es lo primero que mirar.

⚠️ La cola se **recalcula en cada carga**, no se congela. Al guardar un toque el
lead sale de `cola_llamadas` y el contador «43 / 118» salta números. Es
cosmético y se acepta: el orden (`prioridad, lead_key`) es determinista, así que
el siguiente sigue siendo un lead del nicho sin tocar.

## Marcar desde el móvil (KDE Connect)

Este equipo ya tiene todo lo necesario, sin código:

```
xdg-mime query default x-scheme-handler/tel → org.kde.kdeconnect.handler.desktop
kdeconnect-cli -l                          → Phone 3a Lite (vinculado y accesible)
```

El botón del teléfono es un **botón partido**: el número marca por la vía **D**
(`kdeconnect-cli --share`) y la flechita de al lado abre las otras tres.

| | Vía | Cómo marca |
|---|---|---|
| **D** | `share` | `kdeconnect-cli --share` — **la de serie**, no pasa por el navegador |
| C | `handler` | `kdeconnect-handler` en el host — tampoco pasa por el navegador |
| A | `enlace` | `<a href="tel:">` — lo abre Chrome, que puede bloquearlo |
| B | `location` | `window.location` — mismo permiso de Chrome que A |

**Por qué se puede elegir:** A y B dependen de que Chrome acepte saltar a una
aplicación externa, y eso puede cerrarse sin avisar. C y D no pasan por el
navegador. El desplegable es un escape para cuando la vía de turno deje de
sonar, no un ajuste que haya que tocar a diario — **la elección se recuerda**
(`localStorage`), así que se cambia una vez y no en cada ficha.

⚠️ Con A o B, la primera vez Chrome pregunta si abre una aplicación externa:
marca «recordar» y acepta.

### El handler de `tel:` del sistema, cambiado a propósito

El handler que trae KDE Connect (`kdeconnect-handler`) **abre una ventana para
elegir dispositivo en cada llamada**. Está sustituido por un script que nombra
el móvil por su id, así que ya no pregunta nada — y lo aprovecha cualquier
enlace `tel:` del escritorio, no solo esta app.

| | |
|---|---|
| Script | `~/.local/bin/marcar-en-movil` |
| Lanzador | `~/.local/share/applications/marcar-en-movil.desktop` |
| Comprobar | `xdg-mime query default x-scheme-handler/tel` → `marcar-en-movil.desktop` |
| **Deshacer** | `xdg-mime default org.kde.kdeconnect.handler.desktop x-scheme-handler/tel` |

### Si el PC va por los datos del móvil (hotspot)

Funciona, pero KDE Connect **no se descubre solo**: se encuentra por broadcast
UDP y el hotspot del teléfono no lo deja pasar. La red sí está bien (el móvil
responde y su puerto 1716 está abierto); lo que falla es solo el descubrimiento.

Se arregla dándole la IP a mano. Cuando estás enganchado al hotspot, **el móvil
es la puerta de enlace**, así que:

```bash
# Re-sincroniza la IP del móvil y reinicia el demonio
GW=$(ip route | awk '/^default/{print $3; exit}')
sed -i "/^customDevices=/d; /^\[General\]/a customDevices=$GW" ~/.config/kdeconnect/config
pkill -x kdeconnectd; kdeconnect-cli -l    # el -l lo vuelve a levantar por DBus
```

Está puesto en `~/.config/kdeconnect/config` como `customDevices=`.
**Compruébalo con `kdeconnect-cli -l`: tiene que decir «vinculado y accesible»**,
no solo «vinculado».

⚠️ **Android cambia la subred del hotspot de vez en cuando**, y entonces esa IP
se queda vieja y deja de alcanzarse. Es el mismo comando de arriba otra vez.

⚠️ **El id del móvil está escrito dentro del script.** Si cambias de teléfono o
lo vuelves a vincular, el id cambia: sácalo con `kdeconnect-cli -l` y edítalo.
Si falla, el script avisa por `notify-send` en vez de morir en silencio — que es
el fallo peor posible aquí: pulsas y no pasa nada, sin ninguna pista.

⚠️ **La vía A es un `<a>` y las demás un `<button>`.** No es purismo: el
navegador trata distinto seguir un enlace y que el código cambie `location`, y
si se unificaran se perdería justo la diferencia que la prueba quiere medir. Por
eso `BotonLlamar` cambia de etiqueta HTML según la vía, y por eso la vía elegida
se sirve con `useSyncExternalStore` — el servidor no tiene `localStorage`, así
que pinta siempre la D y React reconcilia al hidratar.

`/prueba-kde` se queda como banco de pruebas aislado: si un día deja de sonar el
móvil, ahí se ve cuál de las cuatro falla sin abrir un lead.

`/api/marcar` valida el número contra E.164 y usa `execFile`, nunca `exec`: con
`exec` un número con `;` dentro sería ejecución de órdenes arbitrarias.

### Desde la app en la nube (Vercel): el ayudante del PC

El servidor de Vercel no tiene KDE Connect, así que las vías C y D no existen
ahí. La pestaña de Chrome sí está en el PC: el botón (vía **E**, la de serie en
la nube) le pasa el número a un servicio pequeño que escucha en
`127.0.0.1:47160`, y él ejecuta `kdeconnect-cli --share`. Si el ayudante no
contesta, el botón prueba el enlace `tel:`.

Instalar (una vez, desde la carpeta del repo, en el PC):

```bash
bash herramientas/ayudante-marcar/instalar.sh
```

Lo copia a `~/.local/share/andrei-leads/`, crea la clave en
`~/.config/andrei-leads/ayudante-marcar.env` (permisos 600) y lo deja como
servicio de usuario que arranca al iniciar sesión. Luego, en la app web:
flechita junto al número → «Clave del ayudante» → pegar → «Guardar y probar».
Chrome pide una vez permiso para acceder a apps de este dispositivo: aceptar.

| | |
|---|---|
| Estado | `systemctl --user status ayudante-marcar` |
| Registro | `journalctl --user -u ayudante-marcar -n 20` |
| Probar sin la app | `curl -s -H "Authorization: Bearer $(grep -oP '(?<=AYUDANTE_CLAVE=).*' ~/.config/andrei-leads/ayudante-marcar.env)" 127.0.0.1:47160/estado` |
| Desinstalar | `systemctl --user disable --now ayudante-marcar` |

Seguridad: solo escucha en 127.0.0.1, exige la clave en cada petición (otra web
abierta en Chrome no puede hacer sonar el móvil), valida E.164 y usa `execFile`.

## Notas de voz (y escritas) en la ficha

Pestaña **🎙 Notas** de cada lead, con o sin web, y botón **🎙 Nota de voz** en
la barra de arriba (cambia a la pestaña y empieza a grabar). Tocar para
empezar, tocar para parar (máximo 5 min). El audio sube en cuanto paras; si
falla, queda un botón «Reintentar subida». También se pueden escribir.

**Solo tu voz, después de la llamada.** Grabar la llamada necesitaría el
consentimiento del otro.

La app **no transcribe**: guarda el audio (Opus a 24 kbps, ~180 KB/min) en
`notas_audio` y deja la nota «pendiente». La transcribe el PC con Whisper
(`faster-whisper`, modelo `large-v3-turbo`, en la CPU: gratis y sin mandar el
audio a nadie). La ficha pregunta cada 4 s y pinta el texto en cuanto llega. Si
el PC está apagado, la nota espera. El texto se puede corregir a mano. El audio
se borra a los 60 días; el texto se queda.

Instalar el transcriptor (una vez, desde la carpeta del repo, en el PC; hace
falta `sudo apt install python3-venv` si no está):

```bash
bash herramientas/transcriptor/instalar.sh
```

Crea un entorno de Python en `~/.local/share/andrei-leads/transcriptor/`, copia
la URL de la base de `.env.local` (`SUPABASE_DB_URL_TRANSACTION`) a
`~/.config/andrei-leads/transcriptor.env` (permisos 600, sin enseñarla) y lo
deja como servicio de usuario. La primera vez descarga el modelo (~1,6 GB).

| | |
|---|---|
| Estado | `systemctl --user status transcriptor` |
| Registro | `journalctl --user -u transcriptor -f` |
| Medir la velocidad | `~/.local/share/andrei-leads/transcriptor/venv/bin/python -I ~/.local/share/andrei-leads/transcriptor/transcriptor.py --probar nota.webm` |
| Modelo más rápido | `TRANSCRIPTOR_MODELO=medium` (o `small`) en el `.env`, y `systemctl --user restart transcriptor` |
| Desinstalar | `systemctl --user disable --now transcriptor` |

Para Claude: `SELECT creado_at, origen, texto FROM notas WHERE lead_key = '…' ORDER BY creado_at`
por el conector de Supabase (junto con `interacciones` para los toques).

## Tres decisiones que conviene conocer

**1. Elegir no guarda.** Pulsar un resultado lo *selecciona* y rellena la fecha
con su cadencia; «Guardar» es lo que escribe. En el mock del diseño, pulsar
sacaba un aviso que decía «Registrado» y a la vez había un botón «Guardar» sin
función: eran dos cosas incompatibles. Así las notas y la fecha viajan con el
toque, y una tecla suelta no puede escribir en la base mientras hablas.

**2. Los atajos cambian respecto a `app/crm.py`.** Los cinco de arriba llevan
1-5, el embudo 6-0, y los cuatro de «Descartar» **no llevan atajo ninguno**.
En el CRM viejo, 8, 9 y 0 eran «No le interesa», «Número erróneo» y «NO LLAMAR»:
tres pulsaciones destructivas a un dedo de distancia. Aquí van con el ratón y
con doble confirmación.

**3. El puesto en la cola se congela al cargar.** Registrar un toque le pone al
lead una fecha futura y lo saca de `cola_llamadas`. Si las flechas se
recalcularan, desaparecerían justo después de guardar, que es cuando hacen
falta.

## Lo que NO hace

- La vista de tabla / explorador de la base. Va aparte.
- Login: lo usa una sola persona en su portátil.
- Editar los datos de Google.
