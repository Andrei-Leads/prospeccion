-- Pruebas de la migración 0003 (arrastrar tarjetas: `mover_ticket_libre`).
--
-- ⚠️ SOLO contra una base DESECHABLE. Se ejecuta DESPUÉS de `tickets.sql`
-- (reutiliza sus funciones `pruebas.*`), en la misma base:
--
--   psql -d pruebas -v ON_ERROR_STOP=1 -f supabase/migrations/20261203000000_tickets_mover_libre.sql
--   psql -d pruebas -v ON_ERROR_STOP=1 -f supabase/tests/tickets_mover_libre.sql
--
-- Termina con «TODAS LAS PRUEBAS DE MOVER LIBRE PASAN».

\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = warning;
\o /dev/null

insert into public.leads (lead_key, title, website, sin_web) values
    ('l_a', 'Libre A', 'https://a.es', false),
    ('l_b', 'Libre B', 'https://b.es', false),
    ('l_c', 'Libre C', 'https://c.es', false),
    ('l_d', 'Libre D', 'https://d.es', false),
    ('l_e', 'Libre E', 'https://e.es', false);

-- ───────── 1. Saltos libres entre columnas abiertas ─────────
do $$
declare
    t public.tickets; r record; c public.tareas_claude; n int;
    id1 bigint;
begin
    t := public.crear_ticket('l_a', 'ysst');
    id1 := t.id;
    -- El ejemplo de Ysst: «Analizando» → «Web construida».
    select * into r from public.tomar_tarea('analizar', 'claude:libre', id1);
    assert pruebas.etapa(id1) = 'analizando' and pruebas.version(id1) = 2, 'tomar analizar';
    -- Versión vieja → conflicto, sin tocar nada.
    perform pruebas.espera_error(format($q$select public.mover_ticket_libre(%s, 'web_construida', 'ysst', 1)$q$, id1), 'TK001');
    -- Etapa desconocida, actor inválido, misma columna, ticket que no existe.
    perform pruebas.espera_error(format($q$select public.mover_ticket_libre(%s, 'patata', 'ysst', 2)$q$, id1), 'TK012');
    perform pruebas.espera_error(format($q$select public.mover_ticket_libre(%s, 'nuevo', 'pepe', 2)$q$, id1), 'TK012');
    perform pruebas.espera_error(format($q$select public.mover_ticket_libre(%s, 'analizando', 'ysst', 2)$q$, id1), 'TK002');
    perform pruebas.espera_error($q$select public.mover_ticket_libre(999999, 'nuevo', 'ysst', 1)$q$, 'TK006');

    t := public.mover_ticket_libre(id1, 'web_construida', 'ysst', 2);
    assert t.etapa = 'web_construida' and t.abierto and t.version = 3 and t.aviso_visto, 'analizando → web_construida';
    select count(*) into n from public.ticket_eventos
     where ticket_id = id1 and de = 'analizando' and a = 'web_construida' and actor = 'ysst'
       and nota = 'Movido a mano en el tablero.';
    assert n = 1, 'evento del movimiento libre';
    -- El analizar en curso ya no encaja: cancelado; al terminar, TK008 y nada se mueve.
    select * into c from public.tareas_claude where id = r.id;
    assert c.estado = 'error' and c.error like 'Cancelada:%', 'analizar en curso cancelado';
    perform pruebas.espera_error(format($q$select public.terminar_tarea(%s, 'claude:libre', true)$q$, r.id), 'TK008');
    assert pruebas.etapa(id1) = 'web_construida', 'terminar no mueve tras el salto';

    -- Hacia atrás: «Web construida» → «Nuevo» deja encargado un analizar.
    t := public.mover_ticket_libre(id1, 'nuevo', 'ysst', 3);
    assert exists (select 1 from public.tareas_claude where ticket_id = id1 and tipo = 'analizar' and estado = 'pendiente'),
        'nuevo encarga analizar';
    -- Y la cola lo recoge como siempre: nuevo → analizando → web_analizada.
    select * into r from public.tomar_tarea('analizar', 'claude:libre', id1);
    assert pruebas.etapa(id1) = 'analizando', 'la cola toma el analizar';
    perform public.guardar_informe(id1, 'brief', '# Brief', null, 'claude:libre');
    c := public.terminar_tarea(r.id, 'claude:libre', true);
    assert pruebas.etapa(id1) = 'web_analizada', 'la cola termina el analizar';

    -- «Web analizada» → «Llamar» a mano: sin alerta (no lo movió el sistema).
    t := public.mover_ticket_libre(id1, 'llamar', 'ysst', pruebas.version(id1));
    assert t.etapa = 'llamar' and t.aviso_visto, 'llamar a mano sin alerta';

    -- «Llamar» → «Email enviado»: arranca la espera de 2 días laborables.
    t := public.mover_ticket_libre(id1, 'email_enviado', 'ysst', pruebas.version(id1));
    assert t.email_enviado_at is not null and t.email_enviado_at >= now() - interval '1 minute', 'email_enviado_at = ahora';
    -- Con la fecha de hoy aún no pasa a «Llamar»; dentro de una semana, sí.
    assert public.pasar_a_llamar((now() at time zone 'Europe/Madrid')::date) >= 0;
    assert pruebas.etapa(id1) = 'email_enviado', 'hoy sigue en email enviado';
    perform public.pasar_a_llamar((now() at time zone 'Europe/Madrid')::date + 7);
    assert pruebas.etapa(id1) = 'llamar', 'a los 2 días laborables pasa a llamar';
    assert not (select aviso_visto from public.tickets where id = id1), 'el paso automático sí avisa';
end $$;

-- ───────── 2. La cola sigue al ticket ─────────
do $$
declare t public.tickets; id2 bigint; n int;
begin
    t := public.crear_ticket('l_b', 'ysst');
    id2 := t.id;
    -- «Nuevo» → «Analizando» a mano: el analizar pendiente se queda.
    t := public.mover_ticket_libre(id2, 'analizando', 'ysst', 1);
    select count(*) into n from public.tareas_claude where ticket_id = id2 and tipo = 'analizar' and estado = 'pendiente';
    assert n = 1, 'analizar pendiente se mantiene en analizando (sin duplicar)';
    -- → «Interesado»: cancela el analizar y encarga el informe completo.
    t := public.mover_ticket_libre(id2, 'interesado', 'ysst', 2);
    assert not exists (select 1 from public.tareas_claude where ticket_id = id2 and tipo = 'analizar' and estado = 'pendiente'),
        'analizar cancelado en interesado';
    assert exists (select 1 from public.tareas_claude where ticket_id = id2 and tipo = 'informe_completo' and estado = 'pendiente'),
        'interesado encarga el informe completo';
    -- → «Web enseñada»: el informe completo sigue encajando.
    t := public.mover_ticket_libre(id2, 'web_ensenada', 'ysst', 3);
    assert exists (select 1 from public.tareas_claude where ticket_id = id2 and tipo = 'informe_completo' and estado = 'pendiente'),
        'informe completo se mantiene de interesado en adelante';
    -- → «Email enviado»: ya no encaja (sería TK010 al guardarlo): cancelado.
    t := public.mover_ticket_libre(id2, 'email_enviado', 'ysst', 4);
    assert not exists (select 1 from public.tareas_claude where ticket_id = id2 and estado in ('pendiente', 'en_curso')),
        'nada pendiente antes del interés';
    assert t.motivo_cierre is null and t.cerrado_at is null, 'abierto sin cierre';
end $$;

-- ───────── 3. Cierres: confirmados en la app, definitivos en la base ─────────
do $$
declare t public.tickets; id3 bigint; id4 bigint; id5 bigint; n int;
begin
    -- «Cliente» desde cualquier abierta.
    t := public.crear_ticket('l_c', 'ysst');
    id3 := t.id;
    t := public.mover_ticket_libre(id3, 'cliente', 'ysst', 1, 'Plan básico');
    assert not t.abierto and t.cerrado_at is not null and t.motivo_cierre = 'Plan básico', 'cliente desde nuevo';
    assert not exists (select 1 from public.tareas_claude where ticket_id = id3 and estado in ('pendiente', 'en_curso')),
        'al cerrar se cancela la cola';
    assert not (select coalesce(no_llamar, false) from public.leads where lead_key = 'l_c'), 'cliente no marca no_llamar';
    -- Cerrado: nunca se reabre ni cambia de cierre.
    perform pruebas.espera_error(format($q$select public.mover_ticket_libre(%s, 'nuevo', 'ysst', 2)$q$, id3), 'TK002');
    perform pruebas.espera_error(format($q$select public.mover_ticket_libre(%s, 'descartado', 'ysst', 2)$q$, id3), 'TK002');

    -- «No interesado»: no_llamar + toque en interacciones.
    t := public.crear_ticket('l_d', 'ysst');
    id4 := t.id;
    t := public.mover_ticket_libre(id4, 'web_construida', 'ysst', 1);
    t := public.mover_ticket_libre(id4, 'no_interesado', 'ysst', 2);
    assert not t.abierto and t.motivo_cierre = 'no_interesado', 'no interesado cerrado';
    assert (select no_llamar from public.leads where lead_key = 'l_d'), 'no interesado marca no_llamar';
    select count(*) into n from public.interacciones
     where lead_key = 'l_d' and canal = 'ticket' and resultado = 'no_interesado';
    assert n = 1, 'toque de no interesado';
    perform pruebas.espera_error(format($q$select public.mover_ticket_libre(%s, 'web_construida', 'ysst', 3)$q$, id4), 'TK002');
    perform pruebas.espera_error($q$select public.crear_ticket('l_d', 'ysst')$q$, 'TK003');

    -- Lead marcado «no llamar» fuera del tablero: solo se puede cerrar.
    t := public.crear_ticket('l_e', 'ysst');
    id5 := t.id;
    update public.leads set no_llamar = true where lead_key = 'l_e';
    perform pruebas.espera_error(format($q$select public.mover_ticket_libre(%s, 'interesado', 'ysst', 1)$q$, id5), 'TK003');
    t := public.mover_ticket_libre(id5, 'descartado', 'ysst', 1);
    assert not t.abierto and t.etapa = 'descartado', 'descartado con no_llamar';
    select count(*) into n from public.interacciones where lead_key = 'l_e' and resultado = 'perdido';
    assert n = 1, 'toque de descartado';
end $$;

-- ───────── 4. Seguridad ─────────
do $$
begin
    assert not has_function_privilege('anon', 'public.mover_ticket_libre(bigint, text, text, integer, text)', 'execute'),
        'anon no ejecuta mover_ticket_libre';
    assert not has_function_privilege('authenticated', 'public.mover_ticket_libre(bigint, text, text, integer, text)', 'execute'),
        'authenticated no ejecuta mover_ticket_libre';
    assert not exists (
        select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname in ('mover_ticket_libre', 'tarea_encaja')
           and not coalesce(p.proconfig @> array['search_path=""'], false)), 'search_path fijo';
end $$;

\o
\echo 'TODAS LAS PRUEBAS DE MOVER LIBRE PASAN'
