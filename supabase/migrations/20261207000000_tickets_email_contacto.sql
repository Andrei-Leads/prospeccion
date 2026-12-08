-- 0005 · Email de contacto en el ticket (07/12/2026)
--
-- Problema (Ysst, 07/12/2026): al enviar el email desde el chat, Claude no
-- encontraba la dirección. `leads.emails` está vacío en toda la base (el
-- scraper no la trae) y la que encuentra `/analizar-web` (v3.1+) solo vivía
-- dentro de `informes.datos -> 'email_contacto'` del brief.
--
-- Decisión de Ysst (07/12/2026, opción «columna en el ticket»): el ticket
-- guarda su email de contacto. Nombre, teléfono y web no se copian: el ticket
-- ya está enlazado al lead (`lead_key`) y se leen de `leads`.
--
--   · `/analizar-web` lo rellena con `guardar_email_contacto` (paso 3a.5).
--   · Ysst lo corrige a mano desde la página del ticket (estado
--     `sin_consultar`: Robinson hay que mirarlo otra vez).
--   · Quien envía el email lo lee de `tickets.email_contacto`.
--
-- Solo AÑADE: columnas que admiten null y una función. No toca ninguna fila,
-- función ni vista existente, y no sube `version` (no es un movimiento: una
-- pestaña abierta no da 409 por esto).

alter table public.tickets
    add column email_contacto text
        constraint tickets_email_contacto_check
        check (email_contacto is null or email_contacto ~* '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$'),
    add column email_estado text
        constraint tickets_email_estado_check
        check (email_estado is null or email_estado in ('apto', 'sin_email', 'en_robinson', 'sin_consultar')),
    add column email_fuente text,
    add column email_actualizado_at timestamptz,
    add column email_actualizado_por text
        constraint tickets_email_actualizado_por_check
        check (email_actualizado_por is null or email_actualizado_por ~ '^(ysst|sistema|claude:[A-Za-z0-9_.:-]{1,200})$');

-- Guarda (o borra, con p_email null y estado `sin_email`) el email de contacto.
-- Estados, los mismos que `/analizar-web`:
--   apto           email con MX y fuera de la Lista Robinson → se puede enviar
--   sin_email      no hay ninguno válido → toca llamar
--   en_robinson    figura en la lista → NO se envía
--   sin_consultar  hay email pero Robinson no se miró → mirarlo antes de enviar
create function public.guardar_email_contacto(
    p_ticket_id bigint, p_email text, p_estado text, p_fuente text, p_actor text
) returns public.tickets
    language plpgsql
    set search_path = ''
as $$
declare
    t public.tickets;
    e text := lower(nullif(btrim(coalesce(p_email, '')), ''));
begin
    if not public.actor_valido(p_actor) then
        raise exception using errcode = 'TK012', message = format('Actor inválido: %s.', coalesce(p_actor, '(vacío)'));
    end if;
    if p_estado is null or p_estado not in ('apto', 'sin_email', 'en_robinson', 'sin_consultar') then
        raise exception using errcode = 'TK012', message = format('Estado de email inválido: %s.', coalesce(p_estado, '(vacío)'));
    end if;
    if (e is null) <> (p_estado = 'sin_email') then
        raise exception using errcode = 'TK012',
            message = 'Sin email, el estado es «sin_email»; con email, cualquier otro.';
    end if;
    if e is not null and (length(e) > 254 or e !~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$') then
        raise exception using errcode = 'TK012', message = 'Ese email no tiene forma de email.';
    end if;

    select * into t from public.tickets where id = p_ticket_id for update;
    if not found then
        raise exception using errcode = 'TK006', message = 'El ticket no existe.';
    end if;
    if not t.abierto then
        raise exception using errcode = 'TK007', message = 'El ticket está cerrado.';
    end if;

    update public.tickets
       set email_contacto        = e,
           email_estado          = p_estado,
           email_fuente          = left(nullif(btrim(coalesce(p_fuente, '')), ''), 500),
           email_actualizado_at  = now(),
           email_actualizado_por = p_actor
     where id = p_ticket_id
    returning * into t;
    return t;
end;
$$;

revoke execute on function public.guardar_email_contacto(bigint, text, text, text, text)
    from public, anon, authenticated;
