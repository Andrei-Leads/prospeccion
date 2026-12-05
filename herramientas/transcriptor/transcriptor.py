#!/usr/bin/env python3
"""
Transcriptor de notas de voz (Andrei Leads, 04/12/2026).

Corre en el PC de Ysst como servicio de usuario. Cada pocos segundos mira en
Supabase si hay notas de voz «pendientes» (tabla `notas`, migración 0004), baja
su audio de `notas_audio`, lo transcribe con Whisper (faster-whisper,
large-v3-turbo, en la CPU, gratis y sin mandar nada a nadie) y escribe el texto
en la nota. La ficha de la app lo pinta en cuanto llega.

Además, una vez por hora borra el audio de las notas de más de 60 días (el
texto se queda para siempre).

Uso:
  transcriptor.py                  # servicio (lo arranca systemd, ver instalar.sh)
  transcriptor.py --probar a.webm  # transcribe un archivo local y dice cuánto tarda

Variables (en ~/.config/andrei-leads/transcriptor.env):
  TRANSCRIPTOR_DB_URL   obligatoria: la misma URL que SUPABASE_DB_URL_TRANSACTION
  TRANSCRIPTOR_CA       certificado de Supabase (instalar.sh lo copia)
  TRANSCRIPTOR_MODELO   por defecto large-v3-turbo (más rápido y peor: small, medium)
  TRANSCRIPTOR_HILOS    hilos de CPU; por defecto, todos menos uno
  TRANSCRIPTOR_CADA     segundos entre vueltas; por defecto 5
  TRANSCRIPTOR_DIAS_AUDIO  días que se guarda el audio; por defecto 60
"""

from __future__ import annotations

import argparse
import logging
import os
import sys
import tempfile
import time
from urllib.parse import urlsplit, urlunsplit

log = logging.getLogger("transcriptor")

MODELO = os.environ.get("TRANSCRIPTOR_MODELO", "large-v3-turbo")
HILOS = int(os.environ.get("TRANSCRIPTOR_HILOS", str(max(1, (os.cpu_count() or 2) - 1))))
CADA = float(os.environ.get("TRANSCRIPTOR_CADA", "5"))
DIAS_AUDIO = int(os.environ.get("TRANSCRIPTOR_DIAS_AUDIO", "60"))
MAX_INTENTOS = 3
EXTENSION = {"audio/webm": ".webm", "audio/ogg": ".ogg", "audio/mp4": ".m4a", "audio/x-m4a": ".m4a", "audio/mpeg": ".mp3", "audio/wav": ".wav"}

_modelo = None


def modelo():
    """Se carga una vez (la primera vez descarga ~1,6 GB a ~/.cache/huggingface)."""
    global _modelo
    if _modelo is None:
        from faster_whisper import WhisperModel

        log.info("Cargando Whisper %s en la CPU (%d hilos)…", MODELO, HILOS)
        t = time.monotonic()
        _modelo = WhisperModel(MODELO, device="cpu", compute_type="int8", cpu_threads=HILOS)
        log.info("Modelo listo en %.0f s", time.monotonic() - t)
    return _modelo


def transcribir(ruta: str, pista: str | None = None) -> str:
    segmentos, _info = modelo().transcribe(
        ruta,
        language="es",
        beam_size=5,
        vad_filter=True,  # quita los silencios: más rápido y sin frases inventadas
        # El nombre del negocio como pista: ayuda a escribir bien nombres propios.
        initial_prompt=f"Nota sobre el negocio {pista}." if pista else None,
        condition_on_previous_text=False,
    )
    return " ".join(s.text.strip() for s in segmentos).strip()


# ─────────────────────────────── Base de datos ───────────────────────────────


def conectar():
    import psycopg

    cruda = os.environ.get("TRANSCRIPTOR_DB_URL", "").strip()
    if not cruda:
        sys.exit("Falta TRANSCRIPTOR_DB_URL en ~/.config/andrei-leads/transcriptor.env")
    partes = urlsplit(cruda)
    url = urlunsplit(partes._replace(query=""))  # fuera ?sslmode=… de la URL: lo ponemos abajo
    ca = os.environ.get("TRANSCRIPTOR_CA", "")
    ssl = {"sslmode": "verify-full", "sslrootcert": ca} if ca and os.path.exists(ca) else {"sslmode": "require"}
    # prepare_threshold=None: el pooler de Supabase en modo transacción no admite sentencias preparadas.
    return psycopg.connect(url, autocommit=True, prepare_threshold=None, connect_timeout=15, **ssl)


TOMAR = """
UPDATE notas SET estado = 'transcribiendo', tomada_at = now(), intentos = intentos + 1
 WHERE id = (
   SELECT id FROM notas
    WHERE origen = 'voz'
      AND (estado = 'pendiente' OR (estado = 'transcribiendo' AND tomada_at < now() - interval '15 minutes'))
    ORDER BY creado_at
    LIMIT 1
    FOR UPDATE SKIP LOCKED)
RETURNING id, intentos, lead_key
"""


def una_vuelta(con) -> bool:
    """Transcribe una nota si la hay. Devuelve True si había trabajo."""
    fila = con.execute(TOMAR).fetchone()
    if not fila:
        return False
    nota_id, intentos, lead_key = fila

    if intentos > MAX_INTENTOS:
        con.execute(
            "UPDATE notas SET estado = 'error', error = 'Demasiados intentos' WHERE id = %s",
            (nota_id,),
        )
        return True

    audio = con.execute(
        """SELECT a.tipo, a.datos, l.title FROM notas_audio a
             JOIN notas n ON n.id = a.nota_id JOIN leads l ON l.lead_key = n.lead_key
            WHERE a.nota_id = %s""",
        (nota_id,),
    ).fetchone()
    if not audio:
        con.execute("UPDATE notas SET estado = 'error', error = 'Sin audio' WHERE id = %s", (nota_id,))
        return True
    tipo, datos, titulo = audio

    try:
        with tempfile.NamedTemporaryFile(suffix=EXTENSION.get(tipo, ".webm")) as f:
            f.write(datos)
            f.flush()
            t = time.monotonic()
            texto = transcribir(f.name, titulo)
            log.info("Nota %s (%s, %d KB) en %.1f s", nota_id, lead_key, len(datos) // 1024, time.monotonic() - t)
        con.execute(
            """UPDATE notas SET texto = %s, estado = 'lista', transcrito_at = now(), error = NULL
                WHERE id = %s AND estado = 'transcribiendo'""",
            (texto or "(No se ha reconocido voz en el audio.)", nota_id),
        )
    except Exception as e:  # noqa: BLE001 — cualquier fallo de un audio no debe tumbar el servicio
        log.exception("Nota %s: fallo al transcribir", nota_id)
        con.execute(
            "UPDATE notas SET estado = %s, error = %s WHERE id = %s",
            ("error" if intentos >= MAX_INTENTOS else "pendiente", str(e)[:300], nota_id),
        )
    return True


def limpiar_audio(con) -> None:
    n = con.execute(
        """DELETE FROM notas_audio a USING notas n
            WHERE n.id = a.nota_id AND n.estado = 'lista'
              AND a.creado_at < now() - make_interval(days => %s)""",
        (DIAS_AUDIO,),
    ).rowcount
    if n:
        log.info("Borrado el audio de %d notas de más de %d días (el texto se queda)", n, DIAS_AUDIO)


def servicio() -> None:
    modelo()  # cargar ya, para que la primera nota no espere a la descarga
    con = None
    ultima_limpieza = 0.0
    espera = CADA
    while True:
        try:
            if con is None or con.closed:
                con = conectar()
                log.info("Conectado a la base")
            if time.monotonic() - ultima_limpieza > 3600:
                limpiar_audio(con)
                ultima_limpieza = time.monotonic()
            while una_vuelta(con):
                pass
            espera = CADA
        except Exception:  # noqa: BLE001 — red caída, base reiniciada…: reconectar con espera creciente
            log.exception("Error con la base; reintento en %.0f s", espera)
            try:
                if con is not None:
                    con.close()
            except Exception:  # noqa: BLE001
                pass
            con = None
            espera = min(espera * 2, 300)
        time.sleep(espera)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("--probar", metavar="AUDIO", help="transcribe un archivo local y sale")
    a = p.parse_args()
    if a.probar:
        t = time.monotonic()
        modelo()
        carga = time.monotonic() - t
        t = time.monotonic()
        texto = transcribir(a.probar)
        print(f"\n{texto}\n\nModelo cargado en {carga:.0f} s · transcrito en {time.monotonic() - t:.1f} s")
        return
    servicio()


if __name__ == "__main__":
    main()
