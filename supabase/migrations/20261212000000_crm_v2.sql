-- 0007 · CRM v2: embudo medible y tickets para leads SIN web (12/12/2026)
--
-- Aprobado por Ysst el 12/12/2026 («Yes, additive migrations»). Todo es
-- aditivo: columnas nuevas con valor por defecto, más valores permitidos en
-- `tickets.etapa`, `lead_estado` con los mismos campos y funciones nuevas. Los
-- tickets CON web y sus funciones siguen igual.
--
-- 1. `interacciones`: hora del próximo paso (`proxima_hora`) y motivo de un
--    «no» (`motivo`). Códigos de resultado nuevos de la cola (el «Contactado»
--    de antes se parte en tres): `filtro` (habló, no con el dueño),
--    `aplazado` y `lo_pensara` (habló con el dueño). Canales nuevos:
--    `whatsapp`, `videollamada` y `email` (antes solo `llamada`).
-- 2. `tickets.pipeline` (`con_web` | `sin_web`). Etapas Sin web:
--    interesado → videollamada_agendada → demo_lista → videollamada_hecha →
--    oferta_enviada → seguimiento → cliente | perdido | en_pausa.
--    «Perdido» y «En pausa» cierran el ticket; «En pausa» deja un toque con
--    fecha para que el lead vuelva a «Hoy» ese día.
-- 3. Funciones Sin web: crear, agendar, confirmar, «No vino», mover, oferta,
--    seguimiento y cerrar. Cada una deja su fila en `ticket_eventos` y, si es
--    un contacto con el negocio, su toque en `interacciones` (cuenta en
--    «Números»).
--
-- Motivos de un «no» (lista fija, Números · «Por qué dicen que no»):
--   ya_tiene_web · no_ve_valor · sin_tiempo · precio · cierra · no_contactar · otro
-- «No quiere que le contactemos» (`no_contactar`) pone `leads.no_llamar`.

-- ───────────────────────── 1. interacciones ─────────────────────────

alter table public.interacciones
    add column proxima_hora time,
    add column motivo text
        constraint interacciones_motivo_check check (motivo is null or motivo in (
            'ya_tiene_web', 'no_ve_valor', 'sin_tiempo', 'precio', 'cierra', 'no_contactar', 'otro'));

-- Mismas columnas que 0001; solo cambian los rangos (códigos nuevos).
create or replace view public.lead_estado with (security_invoker = true) as
 with toques as (
         select i.id, i.lead_key, i.fecha, i.resultado, i.proxima_accion, i.proxima_fecha,
                case i.resultado
                    when 'no_contesta' then 1
                    when 'buzon' then 1
                    when 'filtro' then 1
                    when 'contactado' then 2
                    when 'pide_info' then 2
                    when 'aplazado' then 2
                    when 'lo_pensara' then 2
                    when 'interesado' then 3
                    when 'web_en_construccion' then 4
                    when 'meet_agendado' then 5
                    when 'no_vino' then 5
                    when 'meet_realizado' then 6
                    when 'oferta_enviada' then 6
                    when 'seguimiento' then 6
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

-- ───────────────────────── 2. tickets ─────────────────────────

alter table public.tickets
    add column pipeline text not null default 'con_web'
        constraint tickets_pipeline_check check (pipeline in ('con_web', 'sin_web')),
    add column videollamada_at         timestamptz,
    add column videollamada_plataforma text
        constraint tickets_plataforma_check check (videollamada_plataforma is null
            or videollamada_plataforma in ('meet', 'zoom', 'whatsapp')),
    add column videollamada_enlace     text,
    add column confirmado_at           timestamptz,
    add column recordatorio_at         timestamptz,
    add column no_vino                 integer not null default 0,
    add column videollamada_hecha_at   timestamptz,
    add column oferta_alta             numeric(10, 2),
    add column oferta_cuota            numeric(10, 2),
    add column oferta_notas            text,
    add column oferta_canal            text
        constraint tickets_oferta_canal_check check (oferta_canal is null
            or oferta_canal in ('whatsapp', 'email')),
    add column oferta_enviada_at       timestamptz,
    add column seguimientos            integer not null default 0,
    add column ultimo_seguimiento_at   timestamptz,
    add column motivo_perdida          text
        constraint tickets_motivo_perdida_check check (motivo_perdida is null or motivo_perdida in (
            'ya_tiene_web', 'no_ve_valor', 'sin_tiempo', 'precio', 'cierra', 'no_contactar', 'otro')),
    add column pausa_hasta             date,
    add column cliente_alta            numeric(10, 2),
    add column cliente_cuota           numeric(10, 2),
    add column cliente_inicio          date;

alter table public.tickets drop constraint tickets_etapa_check;
alter table public.tickets drop constraint tickets_cierre_check;

alter table public.tickets alter column abierto set expression as
    (etapa not in ('cliente', 'descartado', 'no_interesado', 'perdido', 'en_pausa'));

alter table public.tickets
    add constraint tickets_etapa_check check (
        (pipeline = 'con_web' and etapa in (
            'nuevo', 'analizando', 'web_analizada', 'email_enviado', 'llamar',
            'interesado', 'web_construida', 'web_ensenada',
            'cliente', 'descartado', 'no_interesado'))
     or (pipeline = 'sin_web' and etapa in (
            'interesado', 'videollamada_agendada', 'demo_lista', 'videollamada_hecha',
            'oferta_enviada', 'seguimiento', 'cliente', 'perdido', 'en_pausa'))),
    add constraint tickets_cierre_check check (
        (etapa in ('cliente', 'descartado', 'no_interesado', 'perdido', 'en_pausa')) = (cerrado_at is not null)),
    add constraint tickets_perdido_check check (etapa <> 'perdido' or motivo_perdida is not null),
    add constraint tickets_pausa_check check (etapa <> 'en_pausa' or pausa_hasta is not null);

create index idx_tickets_pipeline on public.tickets (pipeline, etapa) where abierto;

-- ───────────────────────── 3. Funciones Sin web ─────────────────────────

create function public.etapa_sin_web_abierta(p_etapa text) returns boolean
    language sql immutable
    set search_path = ''
as $$
    select coalesce(p_etapa in ('interesado', 'videollamada_agendada', 'demo_lista',
                                'videollamada_hecha', 'oferta_enviada', 'seguimiento'), false);
$$;

-- Bloquea un ticket Sin web abierto y comprueba la versión.
create function public.sw_bloquear(p_ticket_id bigint, p_version_esperada integer) returns public.tickets
    language plpgsql
    set search_path = ''
as $$
declare
    t public.tickets;
begin
    select * into t from public.tickets where id = p_ticket_id for update;
    if not found then
        raise exception using errcode = 'TK006', message = 'El ticket no existe.';
    end if;
    if t.pipeline <> 'sin_web' then
        raise exception using errcode = 'TK002', message = 'Este ticket es de un lead con web.';
    end if;
    if not t.abierto then
        raise exception using errcode = 'TK002', message = 'El ticket está cerrado.';
    end if;
    if p_version_esperada is null or t.version <> p_version_esperada then
        raise exception using errcode = 'TK001',
            message = 'Este ticket ha cambiado desde que lo abriste. Recarga y vuelve a intentarlo.';
    end if;
    return t;
end;
$$;

-- Cambio de etapa + historial. Quien llama ya tiene el ticket bloqueado.
create function public.sw_aplicar(p_t public.tickets, p_a text, p_actor text, p_nota text default null)
returns public.tickets
    language plpgsql
    set search_path = ''
as $$
declare
    t public.tickets;
    v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
begin
    if not public.actor_valido(p_actor) then
        raise exception using errcode = 'TK012', message = 'Actor inválido.';
    end if;
    update public.tickets
       set etapa = p_a,
           version = version + 1,
           actualizado_at = now(),
           cerrado_at = case when p_a in ('cliente', 'perdido', 'en_pausa') then now() end,
           motivo_cierre = case when p_a in ('cliente', 'perdido', 'en_pausa') then coalesce(v_nota, p_a) end,
           videollamada_hecha_at = case when p_a = 'videollamada_hecha' and p_t.etapa <> 'videollamada_hecha'
                                        then now() else videollamada_hecha_at end
     where id = p_t.id
    returning * into t;
    if p_a <> p_t.etapa or v_nota is not null then
        insert into public.ticket_eventos (ticket_id, de, a, actor, nota)
        values (t.id, p_t.etapa, p_a, p_actor, v_nota);
    end if;
    return t;
end;
$$;

-- «Interesado» en la cola: crea el ticket Sin web.
create function public.crear_ticket_sin_web(p_lead_key text, p_actor text default 'ysst') returns public.tickets
    language plpgsql
    set search_path = ''
as $$
declare
    l public.leads;
    t public.tickets;
begin
    if not public.actor_valido(p_actor) then
        raise exception using errcode = 'TK012', message = 'Actor inválido.';
    end if;
    select * into l from public.leads where lead_key = p_lead_key for update;
    if not found then
        raise exception using errcode = 'TK006', message = 'El lead no existe.';
    end if;
    if coalesce(l.no_llamar, false) then
        raise exception using errcode = 'TK003',
            message = 'Este lead está marcado como «no llamar»: no puede tener ticket.';
    end if;
    if exists (select 1 from public.tickets k where k.lead_key = p_lead_key and k.abierto) then
        raise exception using errcode = 'TK005', message = 'Este lead ya tiene un ticket abierto.';
    end if;
    if exists (select 1 from public.tickets k where k.lead_key = p_lead_key and k.etapa = 'cliente') then
        raise exception using errcode = 'TK002', message = 'Este lead ya es cliente.';
    end if;
    insert into public.tickets (lead_key, pipeline, etapa) values (p_lead_key, 'sin_web', 'interesado')
    returning * into t;
    insert into public.ticket_eventos (ticket_id, de, a, actor) values (t.id, null, 'interesado', p_actor);
    return t;
end;
$$;

-- Agendar (o cambiar) la videollamada. Desde «Interesado» pasa a «Videollamada agendada».
create function public.agendar_videollamada(
    p_ticket_id bigint, p_version_esperada integer, p_at timestamptz, p_plataforma text,
    p_enlace text default null, p_actor text default 'ysst'
) returns public.tickets
    language plpgsql
    set search_path = ''
as $$
declare
    t public.tickets;
begin
    t := public.sw_bloquear(p_ticket_id, p_version_esperada);
    if p_at is null or p_plataforma not in ('meet', 'zoom', 'whatsapp') then
        raise exception using errcode = 'TK012', message = 'Falta la fecha o la plataforma.';
    end if;
    if t.etapa not in ('interesado', 'videollamada_agendada', 'demo_lista') then
        raise exception using errcode = 'TK002', message = 'En esta etapa no se agenda la videollamada.';
    end if;
    update public.tickets
       set videollamada_at = p_at, videollamada_plataforma = p_plataforma,
           videollamada_enlace = nullif(btrim(coalesce(p_enlace, '')), ''),
           confirmado_at = null, recordatorio_at = null
     where id = t.id
    returning * into t;
    insert into public.interacciones (lead_key, canal, resultado, notas)
    values (t.lead_key, 'llamada', 'meet_agendado', format('Ticket #%s · videollamada %s', t.id,
            to_char(p_at at time zone 'Europe/Madrid', 'DD/MM/YYYY HH24:MI')));
    return public.sw_aplicar(t, case when t.etapa = 'interesado' then 'videollamada_agendada' else t.etapa end,
                             p_actor, format('Videollamada %s', to_char(p_at at time zone 'Europe/Madrid', 'DD/MM HH24:MI')));
end;
$$;

-- Casillas «Confirmado por WhatsApp» y «Recordatorio el día antes». Sin versión: no cambian la etapa.
create function public.marcar_casilla_videollamada(p_ticket_id bigint, p_casilla text, p_valor boolean)
returns public.tickets
    language plpgsql
    set search_path = ''
as $$
declare
    t public.tickets;
begin
    if p_casilla not in ('confirmado', 'recordatorio') then
        raise exception using errcode = 'TK012', message = 'Casilla desconocida.';
    end if;
    update public.tickets
       set confirmado_at   = case when p_casilla = 'confirmado'
                                  then case when p_valor then coalesce(confirmado_at, now()) end else confirmado_at end,
           recordatorio_at = case when p_casilla = 'recordatorio'
                                  then case when p_valor then coalesce(recordatorio_at, now()) end else recordatorio_at end
     where id = p_ticket_id and pipeline = 'sin_web' and abierto
    returning * into t;
    if not found then
        raise exception using errcode = 'TK006', message = 'El ticket no existe o está cerrado.';
    end if;
    return t;
end;
$$;

-- «No vino»: suma uno, pide fecha nueva y deja el ticket en su etapa.
create function public.marcar_no_vino(
    p_ticket_id bigint, p_version_esperada integer, p_nueva timestamptz, p_actor text default 'ysst'
) returns public.tickets
    language plpgsql
    set search_path = ''
as $$
declare
    t public.tickets;
begin
    t := public.sw_bloquear(p_ticket_id, p_version_esperada);
    if t.etapa not in ('videollamada_agendada', 'demo_lista') then
        raise exception using errcode = 'TK002', message = '«No vino» solo vale con una videollamada agendada.';
    end if;
    if p_nueva is null then
        raise exception using errcode = 'TK012', message = 'Falta la fecha nueva.';
    end if;
    update public.tickets
       set no_vino = no_vino + 1, videollamada_at = p_nueva, confirmado_at = null, recordatorio_at = null
     where id = t.id
    returning * into t;
    insert into public.interacciones (lead_key, canal, resultado, notas)
    values (t.lead_key, 'videollamada', 'no_vino', format('Ticket #%s · No vino', t.id));
    return public.sw_aplicar(t, t.etapa, p_actor,
                             format('No vino ×%s · nueva fecha %s', t.no_vino,
                                    to_char(p_nueva at time zone 'Europe/Madrid', 'DD/MM HH24:MI')));
end;
$$;

-- Mover entre etapas abiertas Sin web (botones «Mover» y arrastrar).
create function public.mover_ticket_sin_web(
    p_ticket_id bigint, p_version_esperada integer, p_a text, p_actor text default 'ysst', p_nota text default null
) returns public.tickets
    language plpgsql
    set search_path = ''
as $$
declare
    t public.tickets;
begin
    t := public.sw_bloquear(p_ticket_id, p_version_esperada);
    if not public.etapa_sin_web_abierta(p_a) or p_a = t.etapa then
        raise exception using errcode = 'TK002', message = format('No se puede mover a «%s».', coalesce(p_a, '(vacío)'));
    end if;
    if p_a = 'videollamada_hecha' then
        insert into public.interacciones (lead_key, canal, resultado, notas)
        values (t.lead_key, 'videollamada', 'meet_realizado', format('Ticket #%s · videollamada hecha', t.id));
    end if;
    return public.sw_aplicar(t, p_a, p_actor, p_nota);
end;
$$;

-- «Oferta enviada»: guarda la oferta y pasa a «Oferta enviada».
create function public.enviar_oferta(
    p_ticket_id bigint, p_version_esperada integer, p_alta numeric, p_cuota numeric,
    p_notas text, p_canal text, p_actor text default 'ysst'
) returns public.tickets
    language plpgsql
    set search_path = ''
as $$
declare
    t public.tickets;
begin
    t := public.sw_bloquear(p_ticket_id, p_version_esperada);
    if t.etapa not in ('demo_lista', 'videollamada_hecha') then
        raise exception using errcode = 'TK002', message = 'La oferta se envía después de la videollamada.';
    end if;
    if p_alta is null or p_alta < 0 or p_cuota is null or p_cuota < 0 or p_canal not in ('whatsapp', 'email') then
        raise exception using errcode = 'TK012', message = 'Revisa el alta, la cuota y el canal.';
    end if;
    update public.tickets
       set oferta_alta = p_alta, oferta_cuota = p_cuota, oferta_notas = nullif(btrim(coalesce(p_notas, '')), ''),
           oferta_canal = p_canal, oferta_enviada_at = now(), seguimientos = 0, ultimo_seguimiento_at = null,
           videollamada_hecha_at = coalesce(videollamada_hecha_at, now())
     where id = t.id
    returning * into t;
    insert into public.interacciones (lead_key, canal, resultado, notas)
    values (t.lead_key, p_canal, 'oferta_enviada',
            format('Ticket #%s · alta %s € · %s €/mes', t.id, p_alta, p_cuota));
    return public.sw_aplicar(t, 'oferta_enviada', p_actor,
                             format('Oferta: alta %s € · %s €/mes', p_alta, p_cuota));
end;
$$;

-- «Hice seguimiento»: marca el punto de hoy (+2, +5, +10 días desde la oferta).
create function public.registrar_seguimiento(
    p_ticket_id bigint, p_version_esperada integer, p_canal text default 'whatsapp', p_actor text default 'ysst'
) returns public.tickets
    language plpgsql
    set search_path = ''
as $$
declare
    t public.tickets;
begin
    t := public.sw_bloquear(p_ticket_id, p_version_esperada);
    if t.etapa not in ('oferta_enviada', 'seguimiento') then
        raise exception using errcode = 'TK002', message = 'Solo hay seguimiento con una oferta enviada.';
    end if;
    if p_canal not in ('llamada', 'whatsapp', 'videollamada', 'email') then
        raise exception using errcode = 'TK012', message = 'Canal desconocido.';
    end if;
    update public.tickets
       set seguimientos = seguimientos + 1, ultimo_seguimiento_at = now()
     where id = t.id
    returning * into t;
    insert into public.interacciones (lead_key, canal, resultado, notas)
    values (t.lead_key, p_canal, 'seguimiento', format('Ticket #%s · seguimiento %s.º', t.id, t.seguimientos));
    return public.sw_aplicar(t, t.etapa, p_actor, format('Seguimiento %s.º', t.seguimientos));
end;
$$;

-- Cerrar: «Cliente», «Perdido» (motivo obligatorio) o «En pausa» (fecha obligatoria).
create function public.cerrar_ticket_sin_web(
    p_ticket_id bigint, p_version_esperada integer, p_a text,
    p_motivo text default null, p_nota text default null, p_pausa_hasta date default null,
    p_alta numeric default null, p_cuota numeric default null, p_inicio date default null,
    p_actor text default 'ysst'
) returns public.tickets
    language plpgsql
    set search_path = ''
as $$
declare
    t public.tickets;
    v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
begin
    t := public.sw_bloquear(p_ticket_id, p_version_esperada);
    if p_a not in ('cliente', 'perdido', 'en_pausa') then
        raise exception using errcode = 'TK002', message = 'Cierre desconocido.';
    end if;
    if p_a = 'perdido' and (p_motivo is null or p_motivo not in (
            'ya_tiene_web', 'no_ve_valor', 'sin_tiempo', 'precio', 'cierra', 'no_contactar', 'otro')) then
        raise exception using errcode = 'TK012', message = 'Falta por qué dice que no.';
    end if;
    if p_a = 'en_pausa' and (p_pausa_hasta is null or p_pausa_hasta <= current_date) then
        raise exception using errcode = 'TK012', message = 'Falta una fecha futura para volver a contactar.';
    end if;

    update public.tickets
       set motivo_perdida = case when p_a = 'perdido' then p_motivo end,
           pausa_hasta    = case when p_a = 'en_pausa' then p_pausa_hasta end,
           cliente_alta   = case when p_a = 'cliente' then coalesce(p_alta, oferta_alta) end,
           cliente_cuota  = case when p_a = 'cliente' then coalesce(p_cuota, oferta_cuota) end,
           cliente_inicio = case when p_a = 'cliente' then p_inicio end
     where id = t.id
    returning * into t;

    if p_a = 'perdido' then
        insert into public.interacciones (lead_key, canal, resultado, motivo, notas)
        values (t.lead_key, 'ticket', 'perdido', p_motivo, concat_ws(' · ', format('Ticket #%s', t.id), v_nota));
        if p_motivo = 'no_contactar' then
            update public.leads set no_llamar = true where lead_key = t.lead_key;
        end if;
    elsif p_a = 'en_pausa' then
        insert into public.interacciones (lead_key, canal, resultado, notas, proxima_accion, proxima_fecha)
        values (t.lead_key, 'ticket', 'aplazado', concat_ws(' · ', format('Ticket #%s en pausa', t.id), v_nota),
                'Volver a contactar', p_pausa_hasta);
    else
        insert into public.interacciones (lead_key, canal, resultado, notas)
        values (t.lead_key, 'ticket', 'cliente', concat_ws(' · ', format('Ticket #%s', t.id), v_nota));
    end if;

    return public.sw_aplicar(t, p_a, p_actor, v_nota);
end;
$$;

-- Lead marcado «no llamar» fuera del tablero: los tickets Sin web se cierran
-- como «Perdido · No quiere que le contactemos» (no existe «descartado» en
-- Sin web); los Con web, como siempre.
create or replace function public.cerrar_tickets_no_llamar() returns integer
    language plpgsql
    set search_path = ''
as $$
declare
    r record;
    t public.tickets;
    n integer := 0;
begin
    for r in
        select k.id, k.pipeline
          from public.tickets k
          join public.leads l on l.lead_key = k.lead_key
         where k.abierto and coalesce(l.no_llamar, false)
         order by k.id
           for update of k skip locked
    loop
        if r.pipeline = 'sin_web' then
            update public.tickets set motivo_perdida = 'no_contactar' where id = r.id returning * into t;
            perform public.sw_aplicar(t, 'perdido', 'sistema', 'Lead marcado «no llamar» fuera del tablero.');
        else
            perform public.aplicar_movimiento(r.id, 'descartado', 'sistema',
                                              'Lead marcado «no llamar» fuera del tablero.');
        end if;
        n := n + 1;
    end loop;
    return n;
end;
$$;

revoke execute on function public.etapa_sin_web_abierta(text) from public, anon, authenticated;
revoke execute on function public.sw_bloquear(bigint, integer) from public, anon, authenticated;
revoke execute on function public.sw_aplicar(public.tickets, text, text, text) from public, anon, authenticated;
revoke execute on function public.crear_ticket_sin_web(text, text) from public, anon, authenticated;
revoke execute on function public.agendar_videollamada(bigint, integer, timestamptz, text, text, text)
    from public, anon, authenticated;
revoke execute on function public.marcar_casilla_videollamada(bigint, text, boolean) from public, anon, authenticated;
revoke execute on function public.marcar_no_vino(bigint, integer, timestamptz, text) from public, anon, authenticated;
revoke execute on function public.mover_ticket_sin_web(bigint, integer, text, text, text) from public, anon, authenticated;
revoke execute on function public.enviar_oferta(bigint, integer, numeric, numeric, text, text, text)
    from public, anon, authenticated;
revoke execute on function public.registrar_seguimiento(bigint, integer, text, text) from public, anon, authenticated;
revoke execute on function public.cerrar_ticket_sin_web(bigint, integer, text, text, text, date, numeric, numeric, date, text)
    from public, anon, authenticated;
