-- 0003 · Arrastrar tarjetas en el tablero de tickets (03/12/2026)
--
-- Ysst quiere mover a mano un ticket de cualquier columna abierta a cualquier
-- otra (por ejemplo, de «Analizando» a «Web construida») arrastrando la
-- tarjeta. `mover_ticket` (0002) solo acepta las etapas manuales y los saltos
-- de `transicion_permitida`, a propósito: esta migración AÑADE un camino
-- aparte para el tablero y no toca nada de lo que ya existe (ni tablas, ni
-- funciones, ni la lista de transiciones).
--
-- Reglas del movimiento libre:
--   · Abierta → cualquier otra abierta. Y abierta → cierre («Cliente», «No
--     interesado», «Descartado»): la app pide confirmación antes.
--   · Un ticket cerrado NUNCA se reabre (TK002), como en 0002.
--   · Lead en «no llamar»: solo se puede cerrar (TK003), como en 0002.
--   · Misma versión que vio la pantalla (TK001) y el mismo historial en
--     `ticket_eventos`, en la misma transacción.
--   · Mismos efectos que el movimiento normal: «Email enviado» pone
--     `email_enviado_at = now()` (arranca la espera de 2 días laborables para
--     «Llamar»), «Interesado» encarga el informe completo, los cierres
--     definitivos marcan `no_llamar` y apuntan el toque en `interacciones`, y
--     cerrar cancela lo que quede en la cola.
--   · La cola de Claude sigue al ticket:
--       - Llevarlo a «Nuevo» o «Analizando» deja encargado un `analizar`
--         (si no hay ya uno pendiente o en curso). Desde «Analizando», al
--         terminarlo, pasa a «Web analizada» como siempre.
--       - Las tareas que ya no encajan en la etapa nueva (las mismas reglas
--         que `crear_tarea`: `analizar` solo en «Nuevo»/«Analizando»;
--         `informe_completo` y `construir`, solo de «Interesado» en adelante)
--         se cancelan (`error`, con el motivo). Si una sesión de Claude la
--         tenía en curso, al terminar recibe TK008 y no mueve nada.

-- Espejo en `src/lib/tickets.ts` (`tareaEncaja`).
create function public.tarea_encaja(p_tipo text, p_etapa text) returns boolean
    language sql immutable
    set search_path = ''
as $$
    select case p_tipo
        when 'analizar'         then p_etapa in ('nuevo', 'analizando')
        when 'informe_completo' then p_etapa in ('interesado', 'web_construida', 'web_ensenada')
        when 'construir'        then p_etapa in ('interesado', 'web_construida', 'web_ensenada')
        else false
    end;
$$;

-- Movimiento libre desde el tablero. Mismo contrato que `mover_ticket`
-- (versión esperada, actor, nota) y mismos errores.
create function public.mover_ticket_libre(
    p_ticket_id bigint, p_a text, p_actor text, p_version_esperada integer, p_nota text default null
) returns public.tickets
    language plpgsql
    set search_path = ''
as $$
declare
    t      public.tickets;
    v_de   text;
    v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
begin
    if not public.actor_valido(p_actor) then
        raise exception using errcode = 'TK012', message = format('Actor inválido: %s.', coalesce(p_actor, '(vacío)'));
    end if;
    if p_a is null or p_a not in (
            'nuevo', 'analizando', 'web_analizada', 'email_enviado', 'llamar',
            'interesado', 'web_construida', 'web_ensenada',
            'cliente', 'descartado', 'no_interesado') then
        raise exception using errcode = 'TK012', message = format('Etapa desconocida: %s.', coalesce(p_a, '(vacío)'));
    end if;

    select * into t from public.tickets where id = p_ticket_id for update;
    if not found then
        raise exception using errcode = 'TK006', message = 'El ticket no existe.';
    end if;
    if p_version_esperada is null or t.version <> p_version_esperada then
        raise exception using errcode = 'TK001',
            message = 'Este ticket ha cambiado desde que lo abriste. Recarga y vuelve a intentarlo.';
    end if;
    if not t.abierto then
        raise exception using errcode = 'TK002',
            message = 'El ticket está cerrado y no se puede reabrir.';
    end if;
    if t.etapa = p_a then
        raise exception using errcode = 'TK002', message = 'El ticket ya está en esa columna.';
    end if;
    -- Lead en «no llamar»: solo se puede cerrar.
    if p_a not in ('no_interesado', 'descartado') and public.lead_no_llamar(t.lead_key) then
        raise exception using errcode = 'TK003',
            message = 'Este lead está marcado como «no llamar»: su ticket solo se puede cerrar.';
    end if;
    v_de := t.etapa;

    -- Igual que `aplicar_movimiento` (0002). Si cambia allí, cambia aquí.
    update public.tickets
       set etapa            = p_a,
           version          = version + 1,
           actualizado_at   = now(),
           cerrado_at       = case when p_a in ('cliente', 'descartado', 'no_interesado') then now() end,
           motivo_cierre    = case when p_a in ('cliente', 'descartado', 'no_interesado')
                                   then coalesce(v_nota, p_a) end,
           email_enviado_at = case when p_a = 'email_enviado' then now() else email_enviado_at end,
           aviso_visto      = true
     where id = p_ticket_id
    returning * into t;

    insert into public.ticket_eventos (ticket_id, de, a, actor, nota)
    values (t.id, v_de, p_a, p_actor, coalesce(v_nota, 'Movido a mano en el tablero.'));

    -- Cierres definitivos: no llamar nunca más y toque en el histórico.
    if p_a in ('no_interesado', 'descartado') then
        update public.leads set no_llamar = true where lead_key = t.lead_key;
        insert into public.interacciones (lead_key, canal, resultado, notas)
        values (t.lead_key, 'ticket',
                case p_a when 'no_interesado' then 'no_interesado' else 'perdido' end,
                concat_ws(' · ', format('Ticket #%s', t.id), v_nota));
    end if;

    -- Cola de Claude: cerrado → se cancela todo; abierto → lo que no encaje.
    -- SKIP LOCKED como en 0002: lo que esté bloqueado lo resuelve después
    -- `terminar_tarea` o el paso 2 de `tomar_tarea`.
    update public.tareas_claude
       set estado = 'error',
           error  = case when not t.abierto then 'Ticket cerrado.'
                         else format('Cancelada: el ticket se movió a mano a «%s».', p_a) end
     where id in (select c.id from public.tareas_claude c
                   where c.ticket_id = t.id and c.estado in ('pendiente', 'en_curso')
                     and (not t.abierto or not public.tarea_encaja(c.tipo, p_a))
                   for update skip locked);

    if p_a in ('nuevo', 'analizando') then
        insert into public.tareas_claude (ticket_id, tipo)
        values (t.id, 'analizar')
        on conflict (ticket_id, tipo) where estado in ('pendiente', 'en_curso') do nothing;
    elsif p_a = 'interesado' then
        insert into public.tareas_claude (ticket_id, tipo)
        values (t.id, 'informe_completo')
        on conflict (ticket_id, tipo) where estado in ('pendiente', 'en_curso') do nothing;
    end if;

    return t;
end;
$$;

revoke execute on function
    public.tarea_encaja(text, text),
    public.mover_ticket_libre(bigint, text, text, integer, text)
    from public, anon, authenticated;
