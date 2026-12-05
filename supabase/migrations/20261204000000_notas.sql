-- 0004 · Notas de los leads, escritas o de voz (04/12/2026; aplicada el 05/12/2026)
--
-- Para cualquier lead (con o sin web). Ysst graba una nota de voz en la ficha
-- (o la escribe) y queda guardada en el lead. Las de voz se transcriben gratis
-- en su PC con Whisper (`herramientas/transcriptor/`), que escribe el texto
-- aquí mismo. Claude lee las notas con una consulta (ver CLAUDE.md).
--
-- Decisiones de Ysst (04/12/2026):
--   1. Nada de pago: transcripción con Whisper (faster-whisper,
--      large-v3-turbo) en el PC. Si el PC está apagado, la nota espera en
--      «pendiente».
--   2. Solo la voz de Ysst después de la llamada; nunca se graba la llamada.
--
-- Por defecto (reversible): el audio vive en `notas_audio` (bytea, en esta
-- misma base, sin claves nuevas) y se borra a los 60 días; el texto se queda
-- para siempre. ~90 KB por nota de 30 s → ~200 MB como mucho con 50 notas al
-- día (la base ocupa 28 MB de 500).
--
-- No toca ninguna tabla ni vista existente.
-- Reglas de la casa: RLS activado y SIN políticas, permisos retirados a
-- `anon` y `authenticated`.

create table public.notas (
    id             bigint generated always as identity primary key,
    lead_key       character varying not null references public.leads (lead_key),
    creado_at      timestamptz not null default now(),
    origen         text not null
        constraint notas_origen_check check (origen in ('voz', 'texto')),
    -- La transcripción (voz) o lo escrito (texto). Null mientras se transcribe.
    texto          text,
    -- 'lista' para las escritas; las de voz pasan pendiente → transcribiendo → lista | error.
    estado         text not null default 'lista'
        constraint notas_estado_check check (estado in ('pendiente', 'transcribiendo', 'lista', 'error')),
    duracion_s     numeric(6, 1),
    intentos       integer not null default 0,
    error          text,
    tomada_at      timestamptz,
    transcrito_at  timestamptz,
    -- Si Ysst corrige la transcripción a mano.
    editado_at     timestamptz,
    constraint notas_texto_check check (estado <> 'lista' or coalesce(btrim(texto), '') <> '')
);

create index notas_lead_idx on public.notas (lead_key, creado_at desc);
create index notas_pendientes_idx on public.notas (creado_at) where estado in ('pendiente', 'transcribiendo');

-- El audio aparte, para que leer las notas no arrastre los bytes.
create table public.notas_audio (
    nota_id    bigint primary key references public.notas (id) on delete cascade,
    tipo       text not null,   -- MIME: audio/webm, audio/mp4…
    datos      bytea not null,
    creado_at  timestamptz not null default now()
);

alter table public.notas       enable row level security;
alter table public.notas_audio enable row level security;
revoke all on public.notas, public.notas_audio from anon, authenticated;
