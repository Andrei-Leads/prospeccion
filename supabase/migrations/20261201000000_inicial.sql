-- 0001 · Esquema inicial en Supabase (01/12/2026)
--
-- Copia del esquema local (Postgres 16, docker) con estos cambios, decididos
-- con Ysst:
--   · Sin `raw_scrapes`: se queda en local.
--   · Sin imágenes ni URLs de imágenes: fuera `leads.thumbnail` y
--     `leads.images`. En su lugar `leads.n_fotos` (nº de fotos propias que
--     Google tenía en la ficha; la lista lo enseña).
--   · Tablas nuevas para lo que antes vivía en disco (`data/`):
--     `fichas`, `metricas_web`, `webs_mejorables` (jsonb).
--   · Seguridad: RLS activado en TODAS las tablas y SIN políticas, y todos los
--     permisos retirados a `anon` y `authenticated`. La API pública de
--     Supabase (Data API) no ve nada. La app entra por conexión Postgres
--     directa con el rol `postgres`, que no pasa por RLS.
--     ⚠️ Retirar permisos es imprescindible: TRUNCATE se salta RLS y los
--     permisos por defecto de Supabase lo conceden a `anon`.
--   · Vistas con `security_invoker = true` (si no, se saltan RLS).
--   · Funciones con `search_path` fijo.
--
-- El resto (columnas, vistas, códigos de resultado de `lead_estado`) es
-- idéntico al local a propósito: los 67 toques ya guardados usan códigos que
-- ya no salen como botón y tienen que seguir interpretándose igual.

-- ───────────────────────── Funciones ─────────────────────────

create function public.json_seguro(t text) returns jsonb
    language plpgsql immutable
    set search_path = ''
as $$
begin
    if t is null or btrim(t) = '' then return null; end if;
    return t::jsonb;
exception when others then
    return null;
end;
$$;

-- Al registrar un «NO LLAMAR», marca el lead para siempre.
create function public.marca_no_llamar() returns trigger
    language plpgsql
    set search_path = ''
as $$
begin
    if new.resultado = 'no_llamar' then
        update public.leads set no_llamar = true where lead_key = new.lead_key;
    end if;
    return new;
end;
$$;

-- ───────────────────────── Tablas ─────────────────────────

create table public.nichos (
    nicho  text primary key,
    tabla  text,
    activo boolean default true
);

create table public.categoria_nicho (
    category text primary key,
    nicho    text references public.nichos (nicho)
);

create table public.categorias_objetivo (
    category character varying primary key
);

create table public.leads (
    lead_key          character varying primary key,
    place_id          character varying,
    cid               character varying,
    title             character varying,
    category          character varying,
    address           character varying,
    complete_address  character varying,
    phone             character varying,
    phone_normalizado character varying,
    website           character varying,
    sin_web           boolean,
    review_count      bigint,
    review_rating     double precision,
    status            character varying,
    link              character varying,
    latitude          double precision,
    longitude         double precision,
    source_query      character varying,
    first_seen_at     timestamp without time zone,
    last_seen_at      timestamp without time zone,
    estado            character varying default 'nuevo',
    notas             character varying default '',
    n_fotos           integer,
    emails            text,
    open_hours        jsonb,
    plus_code         text,
    owner             text,
    about             text,
    descriptions      text,
    user_reviews      jsonb,
    reviews_link      text,
    nicho             text,
    ciudad            text,
    ciudad_real       text,
    codigo_postal     text,
    provincia         text,
    no_llamar         boolean default false,
    puntuacion        integer default 0
);

create index idx_leads_category   on public.leads (category);
create index idx_leads_ciudad     on public.leads (ciudad);
create index idx_leads_nicho      on public.leads (nicho);
create index idx_leads_puntuacion on public.leads (puntuacion desc);

create table public.interacciones (
    id             bigserial primary key,
    lead_key       text references public.leads (lead_key),
    fecha          timestamp without time zone default now(),
    canal          text,
    resultado      text,
    notas          text,
    proxima_accion text,
    proxima_fecha  date,
    creado_at      timestamp without time zone default now()
);

create index idx_interacciones_lead on public.interacciones (lead_key);
create index idx_interacciones_prox on public.interacciones (proxima_fecha);

create trigger trg_interacciones_no_llamar
    after insert or update on public.interacciones
    for each row execute function public.marca_no_llamar();

-- Lo que antes era data/fichas/<lead_key>.json (investigación previa).
create table public.fichas (
    lead_key      character varying primary key references public.leads (lead_key),
    datos         jsonb not null,
    actualizado_at timestamptz not null default now()
);

-- Lo que antes era data/metricas-web/<lead_key>.json (sin capturas).
create table public.metricas_web (
    lead_key      character varying primary key references public.leads (lead_key),
    datos         jsonb not null,
    actualizado_at timestamptz not null default now()
);

-- Lo que antes era data/webs-mejorables/<lead_key>.json (marca manual).
create table public.webs_mejorables (
    lead_key      character varying primary key references public.leads (lead_key),
    datos         jsonb not null,
    actualizado_at timestamptz not null default now()
);

-- ───────────────────────── Vistas ─────────────────────────

create view public.lead_estado with (security_invoker = true) as
 with toques as (
         select i.id, i.lead_key, i.fecha, i.resultado, i.proxima_accion, i.proxima_fecha,
                case i.resultado
                    when 'no_contesta' then 1
                    when 'buzon' then 1
                    when 'contactado' then 2
                    when 'pide_info' then 2
                    when 'interesado' then 3
                    when 'web_en_construccion' then 4
                    when 'meet_agendado' then 5
                    when 'meet_realizado' then 6
                    when 'cliente' then 7
                    when 'upsell_ofrecido' then 8
                    when 'upsell_vendido' then 9
                    when 'no_interesado' then -1
                    when 'perdido' then -1
                    when 'numero_erroneo' then -1
                    when 'no_llamar' then -2
                    else 1
                end as rango
           from public.interacciones i
        ), agregado as (
         select lead_key,
            count(*) as n_intentos,
            max(fecha) as ultima,
            max(rango) filter (where rango > 0) as rango_max,
            bool_or(rango = -2) as hay_no_llamar
           from toques
          group by lead_key
        ), ultimo as (
         select distinct on (lead_key) lead_key, fecha, resultado, rango
           from toques
          order by lead_key, fecha desc, id desc
        ), cita as (
         select distinct on (lead_key) lead_key, proxima_accion, proxima_fecha
           from toques
          where proxima_fecha is not null
          order by lead_key, fecha desc, id desc
        ), base as (
         select l.lead_key,
                case
                    when coalesce(l.no_llamar, false) or coalesce(a.hay_no_llamar, false) then 'no_llamar'
                    when u.rango = -1 then 'descartado'
                    when coalesce(a.n_intentos, 0) >= 6 and coalesce(a.rango_max, 0) <= 1 then 'descartado'
                    when a.rango_max is null then 'nuevo'
                    when a.rango_max = 1 then 'en_cadencia'
                    when a.rango_max = 2 then 'contactado'
                    when a.rango_max = 3 then 'interesado'
                    when a.rango_max = 4 then 'web_en_construccion'
                    when a.rango_max = 5 then 'meet_agendado'
                    when a.rango_max = 6 then 'meet_realizado'
                    when a.rango_max = 7 then 'cliente_20'
                    when a.rango_max = 8 then 'upsell_ofrecido'
                    when a.rango_max = 9 then 'upsell_vendido'
                    else 'nuevo'
                end as etapa,
            coalesce(a.n_intentos, 0) as n_intentos,
            a.ultima,
            c.proxima_fecha as proxima,
            u.resultado as ultimo_resultado,
            c.proxima_accion,
            a.rango_max
           from public.leads l
             left join agregado a on a.lead_key = l.lead_key::text
             left join ultimo u on u.lead_key = l.lead_key::text
             left join cita c on c.lead_key = l.lead_key::text
        )
 select lead_key, etapa, n_intentos, ultima, proxima, ultimo_resultado, proxima_accion,
    (proxima is not null and proxima < current_date
       and etapa <> all (array['descartado', 'no_llamar'])) as vencido,
    rango_max
   from base;

-- Igual que la local, pero con n_fotos en vez de thumbnail/images.
create view public.leads_cualificados with (security_invoker = true) as
 select l.*
   from public.leads l
  where l.sin_web = true
    and l.phone_normalizado is not null and l.phone_normalizado::text <> ''
    and (l.status is null or (l.status::text !~~* '%closed%' and l.status::text !~~* '%cerrado%'))
    and l.nicho is not null
    and coalesce(l.no_llamar, false) = false
  order by l.puntuacion desc nulls last, l.review_count desc nulls last;

create view public.cola_llamadas with (security_invoker = true) as
 select q.*,
    e.etapa, e.n_intentos, e.ultima, e.proxima, e.ultimo_resultado, e.proxima_accion,
    case
        when e.proxima is not null then 1
        when e.n_intentos = 0 then 2
        else 3
    end as prioridad
   from public.leads_cualificados q
     join public.lead_estado e on e.lead_key::text = q.lead_key::text
  where e.etapa <> all (array['descartado', 'no_llamar'])
    and (e.proxima is null or e.proxima <= current_date)
    and (e.n_intentos < 6 or e.etapa <> all (array['nuevo', 'en_cadencia']))
  order by
    case
        when e.proxima is not null then 1
        when e.n_intentos = 0 then 2
        else 3
    end,
    e.proxima, q.puntuacion desc nulls last, e.n_intentos, q.review_count desc nulls last;

create view public.webs_pendientes with (security_invoker = true) as
 select l.lead_key, l.title, l.phone, l.phone_normalizado, l.nicho, l.ciudad_real, l.link,
    e.etapa, e.ultima, e.proxima
   from public.leads l
     join public.lead_estado e on e.lead_key::text = l.lead_key::text
  where e.rango_max >= 3 and e.rango_max <= 5
    and e.etapa <> all (array['descartado', 'no_llamar'])
    and not exists (
        select 1 from public.interacciones i
         where i.lead_key = l.lead_key::text and i.resultado = 'web_entregada')
  order by e.proxima, e.ultima;

-- ───────────────────────── Seguridad ─────────────────────────

alter table public.nichos              enable row level security;
alter table public.categoria_nicho     enable row level security;
alter table public.categorias_objetivo enable row level security;
alter table public.leads               enable row level security;
alter table public.interacciones       enable row level security;
alter table public.fichas              enable row level security;
alter table public.metricas_web        enable row level security;
alter table public.webs_mejorables     enable row level security;

revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

-- Y lo mismo para lo que se cree después en `public` con el rol postgres.
alter default privileges for role postgres in schema public revoke all on tables    from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from public, anon, authenticated;
