-- Brief de cada lead (rediseño v2, 12/12/2026): lo que hay que leer 5–10 min
-- antes de llamar. Seis campos cortos; lo escribe Claude con /resumir-lead
-- (desde las notas de voz y los toques) o Ysst a mano con «Editar».
--
-- Aditiva: tabla nueva, no toca nada existente. Sin `leads` (nunca se escribe ahí).

create table public.briefs (
    lead_key        character varying primary key references public.leads (lead_key),
    quien           text,
    ultimo          text,
    le_gusto        text,
    objeciones      text,
    objetivo        text,
    no_hacer        text,
    actualizado_at  timestamptz not null default now(),
    actualizado_por text not null default 'ysst'
        constraint briefs_actualizado_por_check
        check (actualizado_por ~ '^(ysst|sistema|claude:[A-Za-z0-9_.:-]{1,200})$'),
    constraint briefs_largo_check check (
        coalesce(length(quien), 0) <= 300 and coalesce(length(ultimo), 0) <= 300
        and coalesce(length(le_gusto), 0) <= 300 and coalesce(length(objeciones), 0) <= 300
        and coalesce(length(objetivo), 0) <= 300 and coalesce(length(no_hacer), 0) <= 300)
);

alter table public.briefs enable row level security;
revoke all on public.briefs from anon, authenticated;
