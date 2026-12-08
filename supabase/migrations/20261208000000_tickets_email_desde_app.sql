-- 0006 · Enviar el email desde la app (08/12/2026)
--
-- Ysst (08/12/2026): quiere enviar el email del ticket desde su página, con un
-- botón «Enviar», sin volver al chat a pedírselo a Claude. La app lo manda por
-- la API de Zoho Mail y, si Zoho lo acepta, pasa el ticket a «Email enviado».
--
-- `marcar_email_enviado` no deja nota en el historial. Esta función hace lo
-- mismo (mismas comprobaciones, mismo movimiento) y deja una nota, para que el
-- historial diga que salió desde la app y que Ysst comprobó la Lista Robinson.
--
-- Solo AÑADE una función. No toca filas, tablas ni funciones existentes.

create function public.registrar_email_enviado(
    p_ticket_id bigint, p_version_esperada integer, p_actor text, p_nota text
) returns public.tickets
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
    if p_version_esperada is null or t.version <> p_version_esperada then
        raise exception using errcode = 'TK001',
            message = 'Este ticket ha cambiado desde que lo abriste. Recarga y vuelve a intentarlo.';
    end if;
    if public.lead_no_llamar(t.lead_key) then
        raise exception using errcode = 'TK003',
            message = 'Este lead está marcado como «no llamar»: no se le escribe.';
    end if;
    if t.etapa <> 'web_analizada' then
        raise exception using errcode = 'TK002',
            message = 'Solo se marca el email como enviado con la web analizada.';
    end if;
    return public.aplicar_movimiento(p_ticket_id, 'email_enviado', p_actor, left(p_nota, 500));
end;
$$;

revoke execute on function public.registrar_email_enviado(bigint, integer, text, text)
    from public, anon, authenticated;
