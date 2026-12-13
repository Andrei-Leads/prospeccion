-- Lista Robinson para las llamadas (13/12/2026, petición de Ysst: ningún lead
-- que figure en Robinson debe poder llamarse ni salir en las listas).
--
-- Aditiva: una tabla nueva, una vista y una función. No toca `leads`
-- (intocables, ver src/lib/db.ts) ni `no_llamar`: «no llamar» es para siempre
-- (lo pidió el negocio), mientras que Robinson puede cambiar (la persona se
-- apunta o se borra) y cada consulta caduca al mes.
--
-- Quién escribe: solo `scripts/robinson.ts` (lo lanza Ysst en su PC). La app
-- solo lee.

create table public.robinson_consultas (
    id            bigserial primary key,
    lead_key      text not null references public.leads (lead_key),
    canal         text not null constraint robinson_canal_check check (canal in ('telefono', 'email')),
    -- El valor que se consultó, tal cual se normalizó para el hash (p. ej.
    -- «+34612345678»). Si el teléfono del lead cambia, la consulta deja de valer.
    valor         text not null,
    figura        boolean not null,
    sectores      jsonb not null default '[]'::jsonb,
    -- Firma de Adigital de esa consulta: la prueba ante la AEPD de que se miró.
    prueba        text,
    consultado_at timestamptz not null default now()
);

create index idx_robinson_lead on public.robinson_consultas (lead_key, canal, consultado_at desc);
create index idx_robinson_fecha on public.robinson_consultas (consultado_at);

-- Última consulta de teléfono de cada lead:
--   · `mismo_telefono`: se hizo sobre el teléfono que tiene ahora el lead.
--   · `vigente`: además, tiene menos de 30 días (Adigital: «la consulta tiene
--     validez de un mes»).
-- Decisión de Ysst (13/12/2026): una consulta caducada NO saca al lead de las
-- listas; la ficha avisa. Lo que saca: figurar, o no haberse consultado nunca.
create view public.robinson_estado with (security_invoker = true) as
select distinct on (r.lead_key)
       r.lead_key,
       r.figura,
       r.consultado_at,
       (r.valor = '+' || l.phone_normalizado) as mismo_telefono,
       (r.consultado_at > now() - interval '30 days'
        and r.valor = '+' || l.phone_normalizado) as vigente
  from public.robinson_consultas r
  join public.leads l on l.lead_key = r.lead_key
 where r.canal = 'telefono'
 order by r.lead_key, r.consultado_at desc, r.id desc;

-- ¿Sale en las listas de llamadas? Con una consulta sobre su teléfono actual
-- que dice que no figura (aunque tenga más de 30 días). Sin consulta: no.
create function public.robinson_permite_llamar(p_lead_key text) returns boolean
    language sql stable
    set search_path = ''
as $$
    select coalesce((select e.mismo_telefono and not e.figura
                       from public.robinson_estado e
                      where e.lead_key = p_lead_key), false);
$$;

alter table public.robinson_consultas enable row level security;
revoke all on public.robinson_consultas, public.robinson_estado from anon, authenticated;
revoke all on sequence public.robinson_consultas_id_seq from anon, authenticated;
revoke execute on function public.robinson_permite_llamar(text) from public, anon, authenticated;
