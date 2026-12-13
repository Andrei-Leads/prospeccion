-- Motivo «No responde» (lienzo «Dialogos», 12/12/2026): faltaba en la lista
-- fija de 0007. Aditiva: amplía dos checks y la función de cierre.

alter table public.interacciones drop constraint interacciones_motivo_check;
alter table public.interacciones add constraint interacciones_motivo_check
    check (motivo is null or motivo in ('ya_tiene_web', 'no_ve_valor', 'sin_tiempo', 'precio', 'cierra', 'no_responde', 'no_contactar', 'otro'));

alter table public.tickets drop constraint tickets_motivo_perdida_check;
alter table public.tickets add constraint tickets_motivo_perdida_check
    check (motivo_perdida is null or motivo_perdida in ('ya_tiene_web', 'no_ve_valor', 'sin_tiempo', 'precio', 'cierra', 'no_responde', 'no_contactar', 'otro'));

create or replace function public.cerrar_ticket_sin_web(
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
            'ya_tiene_web', 'no_ve_valor', 'sin_tiempo', 'precio', 'cierra', 'no_responde', 'no_contactar', 'otro')) then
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

revoke execute on function public.cerrar_ticket_sin_web(bigint, integer, text, text, text, date, numeric, numeric, date, text)
    from public, anon, authenticated;
