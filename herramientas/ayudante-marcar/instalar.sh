#!/usr/bin/env bash
# Instala el ayudante de marcado como servicio de usuario (arranca al iniciar sesión).
# Uso, desde la carpeta del repo prospeccion:  bash herramientas/ayudante-marcar/instalar.sh
set -euo pipefail

ORIGEN="$(cd "$(dirname "$0")" && pwd)"
DESTINO="$HOME/.local/share/andrei-leads"
CONFIG="$HOME/.config/andrei-leads/ayudante-marcar.env"
UNIDAD="$HOME/.config/systemd/user/ayudante-marcar.service"

NODE="$(command -v node || true)"
[ -n "$NODE" ] || { echo "No encuentro node en el PATH."; exit 1; }
command -v kdeconnect-cli >/dev/null || echo "⚠️  No encuentro kdeconnect-cli: el ayudante arrancará, pero no podrá marcar."

mkdir -p "$DESTINO" "$(dirname "$CONFIG")" "$(dirname "$UNIDAD")"
cp "$ORIGEN/ayudante.mjs" "$DESTINO/ayudante-marcar.mjs"

# La clave se crea una sola vez; si ya existe, se conserva (no hay que volver a pegarla).
if [ ! -f "$CONFIG" ]; then
  CLAVE="$("$NODE" -e 'process.stdout.write(require("crypto").randomBytes(24).toString("hex"))')"
  umask 077
  cat > "$CONFIG" <<CONF
AYUDANTE_CLAVE=$CLAVE
# KDECONNECT_DEVICE=   (vacío = el primer móvil accesible)
# AYUDANTE_ORIGENES=https://tu-app.vercel.app
CONF
fi
chmod 600 "$CONFIG"

cat > "$UNIDAD" <<UNIT
[Unit]
Description=Ayudante de marcado (Andrei Leads): la app web manda números al móvil por KDE Connect

[Service]
EnvironmentFile=$CONFIG
ExecStart=$NODE $DESTINO/ayudante-marcar.mjs
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
UNIT

systemctl --user daemon-reload
systemctl --user enable --now ayudante-marcar.service
systemctl --user restart ayudante-marcar.service
sleep 1
systemctl --user --no-pager --lines=3 status ayudante-marcar.service || true

echo
echo "✓ Instalado. Clave del ayudante (pégala una vez en la app: flechita junto al número → «Clave del ayudante»):"
grep '^AYUDANTE_CLAVE=' "$CONFIG" | cut -d= -f2
