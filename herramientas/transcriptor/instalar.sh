#!/usr/bin/env bash
# Instala el transcriptor de notas de voz como servicio de usuario (arranca al iniciar sesión).
# Uso, desde la carpeta del repo prospeccion:  bash herramientas/transcriptor/instalar.sh
#
# Hace falta Python 3 con venv (en Kubuntu: sudo apt install python3-venv).
# La primera vez descarga el modelo de Whisper (~1,6 GB) a ~/.cache/huggingface.
set -euo pipefail

ORIGEN="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$ORIGEN/../.." && pwd)"
DESTINO="$HOME/.local/share/andrei-leads/transcriptor"
CONFIG_DIR="$HOME/.config/andrei-leads"
CONFIG="$CONFIG_DIR/transcriptor.env"
CA="$CONFIG_DIR/supabase-ca.crt"
UNIDAD="$HOME/.config/systemd/user/transcriptor.service"

command -v python3 >/dev/null || { echo "No encuentro python3."; exit 1; }
python3 -c 'import venv, ensurepip' 2>/dev/null || { echo "Falta venv: sudo apt install python3-venv"; exit 1; }

mkdir -p "$DESTINO" "$CONFIG_DIR" "$(dirname "$UNIDAD")"
cp "$ORIGEN/transcriptor.py" "$ORIGEN/requirements.txt" "$DESTINO/"
cp "$REPO/certs/prod-ca-2021.crt" "$CA"   # CA pública de Supabase (no es un secreto)

echo "Instalando faster-whisper en $DESTINO/venv…"
[ -d "$DESTINO/venv" ] || python3 -m venv "$DESTINO/venv"
"$DESTINO/venv/bin/pip" install -q --upgrade pip
"$DESTINO/venv/bin/pip" install -q -r "$DESTINO/requirements.txt"

# Configuración: se crea una vez. La URL de la base se copia de .env.local
# (la misma que usa la app en el PC) sin enseñarla en pantalla.
if [ ! -f "$CONFIG" ]; then
  umask 077
  URL=""
  if [ -f "$REPO/.env.local" ]; then
    URL="$(grep -E '^SUPABASE_DB_URL_TRANSACTION=' "$REPO/.env.local" | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' || true)"
  fi
  cat > "$CONFIG" <<CONF
TRANSCRIPTOR_DB_URL=$URL
TRANSCRIPTOR_CA=$CA
# TRANSCRIPTOR_MODELO=large-v3-turbo   (más rápido y peor: medium, small)
# TRANSCRIPTOR_HILOS=                  (vacío = todos los núcleos menos uno)
# TRANSCRIPTOR_DIAS_AUDIO=60
CONF
fi
chmod 600 "$CONFIG"

if ! grep -qE '^TRANSCRIPTOR_DB_URL=.+' "$CONFIG"; then
  echo
  echo "⚠️  Falta la URL de la base. Ábrela con:  nano $CONFIG"
  echo "    y pega en TRANSCRIPTOR_DB_URL= la misma que SUPABASE_DB_URL_TRANSACTION de .env.local."
  echo "    Después vuelve a ejecutar este script."
  exit 1
fi

cat > "$UNIDAD" <<UNIT
[Unit]
Description=Transcriptor de notas de voz (Andrei Leads): Whisper en este PC
After=network-online.target

[Service]
EnvironmentFile=$CONFIG
ExecStart=$DESTINO/venv/bin/python -I $DESTINO/transcriptor.py
# Prioridad baja: que no se note mientras trabajas.
Nice=10
Restart=on-failure
RestartSec=10

[Install]
WantedBy=default.target
UNIT

systemctl --user daemon-reload
systemctl --user enable --now transcriptor.service
systemctl --user restart transcriptor.service
echo
echo "✓ Instalado. La primera vez tarda unos minutos en descargar el modelo (~1,6 GB)."
echo "  Ver qué hace:   journalctl --user -u transcriptor -f"
echo "  Probar la velocidad con un audio:  $DESTINO/venv/bin/python -I $DESTINO/transcriptor.py --probar <archivo>"
