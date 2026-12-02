-- Pruebas de la migración 0002 (kanban de tickets).
--
-- ⚠️ SOLO contra una base DESECHABLE: crea y modifica leads de prueba. Nunca
-- contra Supabase.
--
-- Cómo se ejecuta (Postgres 16 local, base vacía):
--
--   createdb pruebas
--   psql -d pruebas -c "create role anon nologin; create role authenticated nologin;"
--   psql -d pruebas -v ON_ERROR_STOP=1 -f supabase/migrations/20261201000000_inicial.sql
--   psql -d pruebas -v ON_ERROR_STOP=1 -f supabase/migrations/20261202000000_tickets.sql
--   psql -d pruebas -v ON_ERROR_STOP=1 -f supabase/tests/tickets.sql
--
-- Termina con «TODAS LAS PRUEBAS PASAN»; cualquier fallo corta el script.
-- La concurrencia (SKIP LOCKED) se prueba con dos sesiones de verdad vía
-- `dblink`, por eso nada va dentro de una transacción.

\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = warning;
-- Los SELECT de las pruebas no imprimen nada; los errores salen por stderr.
\o /dev/null

create extension if not exists dblink;
create schema if not exists pruebas;

-- Ejecuta `p_sql` y exige que falle con el SQLSTATE `p_codigo`.
create or replace function pruebas.espera_error(p_sql text, p_codigo text) returns void
    language plpgsql as $$
begin
    execute p_sql;
    raise exception 'Se esperaba el error % y no hubo error: %', p_codigo, p_sql;
exception when others then
    if sqlstate <> p_codigo then
        raise exception 'Se esperaba % y llegó % (%): %', p_codigo, sqlstate, sqlerrm, p_sql;
    end if;
end;
$$;

create or replace function pruebas.etapa(p_id bigint) returns text
    language sql as $$ select etapa from public.tickets where id = p_id $$;
create or replace function pruebas.version(p_id bigint) returns integer
    language sql as $$ select version from public.tickets where id = p_id $$;
create or replace function pruebas.conexion() returns text
    language sql as $$
    select format('host=%s port=%s dbname=%s user=%s',
                  split_part(current_setting('unix_socket_directories'), ',', 1),
                  current_setting('port'), current_database(), current_user)
$$;

-- ───────── Datos ─────────
insert into public.leads (lead_key, title, website, sin_web) values
    ('t_web1', 'Con web 1', 'https://uno.es', false),
    ('t_web2', 'Con web 2', 'https://dos.es', false),
    ('t_web3', 'Con web 3', 'https://tres.es', false),
    ('t_web4', 'Con web 4', 'https://cuatro.es', false),
    ('t_web5', 'Con web 5', 'https://cinco.es', false),
    ('t_web6', 'Con web 6', 'https://seis.es', false),
    ('t_web7', 'Con web 7', 'https://siete.es', false),
    ('t_web8', 'Con web 8', 'https://ocho.es', false),
    ('t_web9', 'Con web 9', 'https://nueve.es', false),
    ('t_web10', 'Con web 10', 'https://diez.es', false),
    ('t_sinweb', 'Sin web', null, true),
    ('t_webvacia', 'Web vacía', '   ', false),
    ('t_nollamar', 'No llamar', 'https://nl.es', false);
update public.leads set no_llamar = true where lead_key = 't_nollamar';

-- ───────── 1. crear_ticket ─────────
do $$
declare t public.tickets; n int;
begin
    t := public.crear_ticket('t_web1', 'ysst');
    assert t.etapa = 'nuevo' and t.abierto and t.version = 1, 'ticket nuevo mal creado';
    select count(*) into n from public.tareas_claude where ticket_id = t.id and tipo = 'analizar' and estado = 'pendiente';
    assert n = 1, 'falta la tarea analizar pendiente';
    select count(*) into n from public.ticket_eventos where ticket_id = t.id and de is null and a = 'nuevo' and actor = 'ysst';
    assert n = 1, 'falta el evento de creación';
end $$;

select pruebas.espera_error($$select public.crear_ticket('t_web1', 'ysst')$$, 'TK005');      -- ya abierto
select pruebas.espera_error($$select public.crear_ticket('t_sinweb', 'ysst')$$, 'TK004');    -- sin web
select pruebas.espera_error($$select public.crear_ticket('t_webvacia', 'ysst')$$, 'TK004');  -- web vacía
select pruebas.espera_error($$select public.crear_ticket('t_nollamar', 'ysst')$$, 'TK003');  -- no llamar
select pruebas.espera_error($$select public.crear_ticket('no_existe', 'ysst')$$, 'TK006');
select pruebas.espera_error($$select public.crear_ticket('t_web2', 'pepe')$$, 'TK012');      -- actor inválido
-- El índice parcial también lo impide aunque se salte la función.
select pruebas.espera_error($$insert into public.tickets (lead_key) values ('t_web1')$$, '23505');

-- ───────── 2. Movimientos permitidos y prohibidos, versión ─────────
do $$
declare
    id1 bigint := (select id from public.tickets where lead_key = 't_web1');
    t public.tickets; r record; c public.tareas_claude;
begin
    -- nuevo → web_analizada: prohibido
    perform pruebas.espera_error(format($q$select public.mover_ticket(%s, 'web_analizada', 'ysst', 1)$q$, id1), 'TK002');
    -- versión vieja: conflicto
    perform pruebas.espera_error(format($q$select public.mover_ticket(%s, 'interesado', 'ysst', 99)$q$, id1), 'TK001');
    -- Las etapas de la cola no se ponen con mover_ticket, sea quien sea el actor.
    perform pruebas.espera_error(format($q$select public.mover_ticket(%s, 'analizando', 'ysst', 1)$q$, id1), 'TK002');
    perform pruebas.espera_error(format($q$select public.mover_ticket(%s, 'analizando', 'claude:prueba', 1)$q$, id1), 'TK002');
    select * into r from public.tomar_tarea('analizar', 'claude:prueba', id1);
    assert pruebas.etapa(id1) = 'analizando' and pruebas.version(id1) = 2, 'nuevo → analizando por la cola';
    -- la misma pantalla vieja (versión 1) ya no puede mover
    perform pruebas.espera_error(format($q$select public.mover_ticket(%s, 'descartado', 'ysst', 1)$q$, id1), 'TK001');
    perform pruebas.espera_error(format($q$select public.mover_ticket(%s, 'nuevo', 'ysst', 2)$q$, id1), 'TK002');
    perform pruebas.espera_error(format($q$select public.mover_ticket(%s, 'web_analizada', 'claude:prueba', 2)$q$, id1), 'TK002');
    perform public.guardar_informe(id1, 'brief', '# Brief', null, 'claude:prueba');
    c := public.terminar_tarea(r.id, 'claude:prueba', true);
    assert pruebas.etapa(id1) = 'web_analizada' and pruebas.version(id1) = 3, 'analizando → web_analizada por la cola';
    -- «Email enviado» solo por marcar_email_enviado
    perform pruebas.espera_error(format($q$select public.mover_ticket(%s, 'email_enviado', 'ysst', 3)$q$, id1), 'TK002');
    perform pruebas.espera_error(format($q$select public.marcar_email_enviado(%s, 2)$q$, id1), 'TK001');
    t := public.marcar_email_enviado(id1, 3);
    assert t.etapa = 'email_enviado' and t.email_enviado_at is not null, 'email enviado';
    -- marcar otra vez, con la versión correcta pero en otra etapa → 422
    perform pruebas.espera_error(format($q$select public.marcar_email_enviado(%s, 4)$q$, id1), 'TK002');
    -- «Llamar» solo lo pone el sistema; web_construida no es un salto válido
    perform pruebas.espera_error(format($q$select public.mover_ticket(%s, 'llamar', 'ysst', 4)$q$, id1), 'TK002');
    perform pruebas.espera_error(format($q$select public.mover_ticket(%s, 'web_construida', 'ysst', 4)$q$, id1), 'TK002');
    t := public.mover_ticket(id1, 'interesado', 'ysst', 4);
    assert exists (select 1 from public.tareas_claude where ticket_id = id1 and tipo = 'informe_completo' and estado = 'pendiente'),
        'interesado debe crear la tarea informe_completo';
    -- «Web construida» solo al terminar la tarea construir
    perform pruebas.espera_error(format($q$select public.mover_ticket(%s, 'web_construida', 'claude:prueba', 5)$q$, id1), 'TK002');
    c := public.crear_tarea(id1, 'construir');
    select * into r from public.tomar_tarea('construir', 'claude:prueba', id1);
    perform pruebas.espera_error(format($q$select public.terminar_tarea(%s, 'claude:prueba', true)$q$, r.id), 'TK009');
    perform public.guardar_informe(id1, 'web', 'https://ejemplo.vercel.app', null, 'claude:prueba');
    c := public.terminar_tarea(r.id, 'claude:prueba', true);
    assert pruebas.etapa(id1) = 'web_construida' and pruebas.version(id1) = 6, 'interesado → web_construida por la cola';
    t := public.mover_ticket(id1, 'web_ensenada', 'ysst', 6);
    t := public.mover_ticket(id1, 'cliente', 'ysst', 7);
    assert not t.abierto and t.cerrado_at is not null and t.motivo_cierre = 'cliente', 'cierre como cliente';
    assert not exists (select 1 from public.tareas_claude where ticket_id = id1 and estado in ('pendiente','en_curso')),
        'al cerrar, el informe_completo pendiente pasa a error';
    -- cerrado: no se reabre ni se descarta
    perform pruebas.espera_error(format($q$select public.mover_ticket(%s, 'web_ensenada', 'ysst', 8)$q$, id1), 'TK002');
    perform pruebas.espera_error(format($q$select public.mover_ticket(%s, 'descartado', 'ysst', 8)$q$, id1), 'TK002');
    -- historial completo y encadenado
    assert (select count(*) from public.ticket_eventos where ticket_id = id1) = 8, 'nº de eventos';
    assert (select de from public.ticket_eventos where ticket_id = id1 and a = 'cliente') = 'web_ensenada', 'de/a del evento';
    -- cliente: no admite otro ticket
    perform pruebas.espera_error($q$select public.crear_ticket('t_web1', 'ysst')$q$, 'TK002');
end $$;

-- Tabla de transiciones: todas las de la especificación y ninguna más.
do $$
declare
    etapas text[] := array['nuevo','analizando','web_analizada','email_enviado','llamar','interesado',
                           'web_construida','web_ensenada','cliente','descartado','no_interesado'];
    de text; a text; n int := 0;
begin
    foreach de in array etapas loop
        foreach a in array etapas loop
            if public.transicion_permitida(de, a) then n := n + 1; end if;
        end loop;
    end loop;
    -- 10 movimientos de la lista + 8 abiertas × 2 cierres definitivos
    assert n = 26, format('se esperaban 26 transiciones y hay %s', n);
    assert not public.transicion_permitida('descartado', 'nuevo');
    assert not public.transicion_permitida('llamar', 'email_enviado');
    assert public.transicion_permitida('llamar', 'no_interesado');
end $$;

-- ───────── 3. Cierres definitivos ─────────
do $$
declare t public.tickets; id2 bigint; id3 bigint;
begin
    t := public.crear_ticket('t_web2', 'ysst'); id2 := t.id;
    t := public.mover_ticket(id2, 'no_interesado', 'ysst', 1, 'Dice que tiene sobrino informático');
    assert not t.abierto and t.motivo_cierre = 'Dice que tiene sobrino informático', 'cierre no_interesado';
    assert (select no_llamar from public.leads where lead_key = 't_web2'), 'no_interesado debe poner no_llamar';
    assert exists (select 1 from public.interacciones where lead_key = 't_web2' and canal = 'ticket' and resultado = 'no_interesado'),
        'no_interesado debe insertar en interacciones';
    assert (select etapa from public.lead_estado where lead_key = 't_web2') = 'no_llamar', 'lead_estado lo ve';
    -- tareas pendientes canceladas
    assert not exists (select 1 from public.tareas_claude where ticket_id = id2 and estado in ('pendiente','en_curso')),
        'al cerrar no quedan tareas activas';
    perform pruebas.espera_error($q$select public.crear_ticket('t_web2', 'ysst')$q$, 'TK003');
    perform pruebas.espera_error(format($q$select public.guardar_informe(%s, 'email', 'Hola', null, 'claude:x')$q$, id2), 'TK003');

    t := public.crear_ticket('t_web3', 'ysst'); id3 := t.id;
    t := public.mover_ticket(id3, 'descartado', 'ysst', 1);
    assert (select no_llamar from public.leads where lead_key = 't_web3'), 'descartado debe poner no_llamar';
    assert exists (select 1 from public.interacciones where lead_key = 't_web3' and canal = 'ticket' and resultado = 'perdido'),
        'descartado inserta «perdido»';
    -- aunque alguien quitara a mano el no_llamar, el cierre definitivo se respeta
    update public.leads set no_llamar = false where lead_key = 't_web3';
    perform pruebas.espera_error($q$select public.crear_ticket('t_web3', 'ysst')$q$, 'TK003');
    perform pruebas.espera_error(format($q$select public.guardar_informe(%s, 'email', 'Hola', null, 'claude:x')$q$, id3), 'TK007');
    update public.leads set no_llamar = true where lead_key = 't_web3';
end $$;

-- Inmutables
select pruebas.espera_error($$update public.ticket_eventos set nota = 'x'$$, 'TK002');
select pruebas.espera_error($$delete from public.ticket_eventos$$, 'TK002');
select pruebas.espera_error($$truncate public.ticket_eventos cascade$$, 'TK002');
select pruebas.espera_error($$delete from public.tickets$$, 'TK002');

-- ───────── 4. Informes ─────────
do $$
declare t public.tickets; i public.informes;
begin
    t := public.crear_ticket('t_web4', 'ysst');
    i := public.guardar_informe(t.id, 'brief', '# Brief v1', '{"mejoras": 3}', 'claude:a');
    assert i.version = 1;
    i := public.guardar_informe(t.id, 'brief', '# Brief v2', null, 'claude:a');
    assert i.version = 2, 'la versión sube';
    i := public.guardar_informe(t.id, 'email', 'Borrador', null, 'claude:a');
    assert i.version = 1, 'versión por tipo';
    assert (select count(*) from public.informes where ticket_id = t.id) = 3, 'no se sobrescribe';
    -- informe completo y web, solo tras interés
    perform pruebas.espera_error(format($q$select public.guardar_informe(%s, 'construccion', 'x', null, 'claude:a')$q$, t.id), 'TK010');
    perform pruebas.espera_error(format($q$select public.guardar_informe(%s, 'web', 'x', null, 'claude:a')$q$, t.id), 'TK010');
    perform pruebas.espera_error(format($q$select public.guardar_informe(%s, 'brief', '  ', null, 'claude:a')$q$, t.id), 'TK012');
    perform pruebas.espera_error($q$update public.informes set contenido_md = 'x'$q$, 'TK002');
end $$;

-- ───────── 5. Cola: tomar_tarea / terminar_tarea ─────────
do $$
declare
    k4 bigint := (select id from public.tickets where lead_key = 't_web4' and abierto);
    r record; c public.tareas_claude;
begin
    perform pruebas.espera_error($q$select * from public.tomar_tarea('analizar', 'ysst')$q$, 'TK012');
    select * into r from public.tomar_tarea('analizar', 'claude:s1', k4);
    assert r.id is not null and r.lead_key = 't_web4' and r.intentos = 1, 'toma la tarea del ticket';
    assert pruebas.etapa(k4) = 'analizando', 'tomar analizar mueve a analizando';
    assert (select actor from public.ticket_eventos where ticket_id = k4 order by id desc limit 1) = 'claude:s1';
    -- nada más que tomar para ese ticket
    assert not exists (select 1 from public.tomar_tarea('analizar', 'claude:s1', k4)), 'no hay otra';
    -- fallo → pendiente y ticket a nuevo
    c := public.terminar_tarea(r.id, 'claude:s1', false, 'La web no carga');
    assert c.estado = 'pendiente' and c.error = 'La web no carga', 'fallo reencola';
    assert pruebas.etapa(k4) = 'nuevo', 'fallo devuelve a nuevo';
    perform pruebas.espera_error(format($q$select public.terminar_tarea(%s, 'claude:s1', true)$q$, r.id), 'TK008');
    perform pruebas.espera_error(format($q$select public.terminar_tarea(%s, 'ysst', true)$q$, r.id), 'TK012');
    -- segunda vez
    select * into r from public.tomar_tarea('analizar', 'claude:s2', k4);
    assert r.intentos = 2;
    -- otra sesión no puede terminar la tarea de s2
    perform pruebas.espera_error(format($q$select public.terminar_tarea(%s, 'claude:s1', true)$q$, r.id), 'TK008');
    -- el brief del bloque 4 es de antes de esta toma: no vale
    perform pruebas.espera_error(format($q$select public.terminar_tarea(%s, 'claude:s2', true)$q$, r.id), 'TK009');
    perform public.guardar_informe(k4, 'brief', '# Brief v3', null, 'claude:s2');
    c := public.terminar_tarea(r.id, 'claude:s2', true);
    assert c.estado = 'hecho' and pruebas.etapa(k4) = 'web_analizada', 'éxito pasa a web_analizada';
    -- crear_tarea: analizar fuera de «nuevo» no tiene sentido
    perform pruebas.espera_error(format($q$select public.crear_tarea(%s, 'analizar')$q$, k4), 'TK010');
end $$;

-- Sin brief no se termina un análisis; 3 intentos → error.
do $$
declare t public.tickets; r record; c public.tareas_claude;
begin
    t := public.crear_ticket('t_web5', 'ysst');
    select * into r from public.tomar_tarea('analizar', 'claude:s1', t.id);
    perform pruebas.espera_error(format($q$select public.terminar_tarea(%s, 'claude:s1', true)$q$, r.id), 'TK009');
    c := public.terminar_tarea(r.id, 'claude:s1', false, 'uno');
    select * into r from public.tomar_tarea('analizar', 'claude:s1', t.id);
    c := public.terminar_tarea(r.id, 'claude:s1', false, 'dos');
    select * into r from public.tomar_tarea('analizar', 'claude:s1', t.id);
    assert r.intentos = 3;
    c := public.terminar_tarea(r.id, 'claude:s1', false, 'tres');
    assert c.estado = 'error', 'tras 3 intentos, error';
    assert pruebas.etapa(t.id) = 'nuevo';
    -- reintento manual
    c := public.crear_tarea(t.id, 'analizar');
    assert c.estado = 'pendiente' and c.intentos = 0;
    perform pruebas.espera_error(format($q$select public.crear_tarea(%s, 'analizar')$q$, t.id), 'TK011');
end $$;

-- Lease vencido (45 min): vuelve a pendiente y el ticket a «Nuevo».
do $$
declare
    k5 bigint := (select id from public.tickets where lead_key = 't_web5' and abierto);
    r record; r2 record;
begin
    select * into r from public.tomar_tarea('analizar', 'claude:dormido', k5);
    assert pruebas.etapa(k5) = 'analizando';
    update public.tareas_claude set tomada_at = now() - interval '50 minutes' where id = r.id;
    -- otra sesión pide trabajo: primero recupera la abandonada y luego la toma
    select * into r2 from public.tomar_tarea('analizar', 'claude:despierto', k5);
    assert r2.id = r.id and r2.intentos = 2, 'la tarea abandonada vuelve a la cola';
    assert (select tomada_por from public.tareas_claude where id = r.id) = 'claude:despierto';
    assert exists (select 1 from public.ticket_eventos where ticket_id = k5 and de = 'analizando' and a = 'nuevo' and actor = 'sistema'),
        'el lease vencido devuelve el ticket a nuevo';
    assert pruebas.etapa(k5) = 'analizando';
    -- la sesión dormida despierta: ni termina ni devuelve la tarea de la otra
    perform public.guardar_informe(k5, 'brief', '# Brief dormido', null, 'claude:dormido');
    perform pruebas.espera_error(format($q$select public.terminar_tarea(%s, 'claude:dormido', true)$q$, r.id), 'TK008');
    perform pruebas.espera_error(format($q$select public.terminar_tarea(%s, 'claude:dormido', false, 'x')$q$, r.id), 'TK008');
    assert pruebas.etapa(k5) = 'analizando'
       and (select estado from public.tareas_claude where id = r.id) = 'en_curso', 'la toma viva sigue intacta';
    -- con 3 intentos, el lease vencido acaba en error
    update public.tareas_claude set intentos = 3, tomada_at = now() - interval '50 minutes' where id = r.id;
    perform * from public.tomar_tarea('construir', 'claude:otro');
    assert (select estado from public.tareas_claude where id = r.id) = 'error', '3 intentos + abandono = error';
    assert pruebas.etapa(k5) = 'nuevo';
end $$;

-- Tareas de tickets cerrados que se quedaron vivas (el cierre se las saltó
-- por SKIP LOCKED): el lease vencido y las pendientes acaban en error.
do $$
declare
    k2 bigint := (select id from public.tickets where lead_key = 't_web2');
    k3 bigint := (select id from public.tickets where lead_key = 't_web3');
begin
    update public.tareas_claude set estado = 'pendiente', error = null where ticket_id = k2;
    update public.tareas_claude
       set estado = 'en_curso', error = null, tomada_por = 'claude:viejo', tomada_at = now() - interval '50 minutes'
     where ticket_id = k3;
    perform * from public.tomar_tarea('construir', 'claude:limpia');
    assert (select estado from public.tareas_claude where ticket_id = k2) = 'error', 'pendiente de ticket cerrado → error';
    assert (select estado from public.tareas_claude where ticket_id = k3) = 'error', 'lease vencido de ticket cerrado → error';
    assert (select error from public.tareas_claude where ticket_id = k3) = 'Ticket cerrado.';
end $$;

-- ───────── 6. SKIP LOCKED con dos sesiones de verdad ─────────
do $$
declare t public.tickets;
begin
    t := public.crear_ticket('t_web6', 'ysst');
    t := public.crear_ticket('t_web7', 'ysst');
end $$;

do $$
declare a bigint; b bigint; c bigint;
begin
    perform dblink_connect('a', pruebas.conexion());
    perform dblink_connect('b', pruebas.conexion());
    perform dblink_exec('a', 'begin');
    perform dblink_exec('b', 'begin');
    -- A toma una y NO confirma: su fila sigue bloqueada.
    select x.id into a from dblink('a', $q$select id from public.tomar_tarea('analizar', 'claude:a')$q$) as x(id bigint);
    -- B no espera: se salta la bloqueada y toma otra.
    perform dblink_exec('b', $q$set lock_timeout = '2s'$q$);
    select x.id into b from dblink('b', $q$select id from public.tomar_tarea('analizar', 'claude:b')$q$) as x(id bigint);
    assert a is not null and b is not null, format('ambas deben tomar una (a=%s, b=%s)', a, b);
    assert a <> b, format('las dos sesiones tomaron la misma tarea %s', a);
    -- C (antes de que A y B confirmen) no encuentra nada libre, sin bloquearse.
    perform dblink_connect('c', pruebas.conexion());
    perform dblink_exec('c', $q$set lock_timeout = '2s'$q$);
    select x.id into c from dblink('c', $q$select id from public.tomar_tarea('analizar', 'claude:c')$q$) as x(id bigint);
    assert c is null or (c <> a and c <> b), 'C no puede repetir';
    perform dblink_exec('a', 'commit');
    perform dblink_exec('b', 'commit');
    perform dblink_disconnect('a');
    perform dblink_disconnect('b');
    perform dblink_disconnect('c');
    assert (select count(distinct tomada_por) from public.tareas_claude where id in (a, b)) = 2;
end $$;

-- ───────── 7. pasar_a_llamar (días laborables) ─────────
do $$
begin
    -- Solo días terminados, (desde, hasta): viernes 4/12/2026 → el martes
    -- cuenta 1 (lunes) y el miércoles 2 (lunes y martes).
    assert public.dias_laborables_entre('2026-12-04', '2026-12-05') = 0;  -- sábado
    assert public.dias_laborables_entre('2026-12-04', '2026-12-07') = 0;  -- lunes (aún en curso)
    assert public.dias_laborables_entre('2026-12-04', '2026-12-08') = 1;  -- martes
    assert public.dias_laborables_entre('2026-12-04', '2026-12-09') = 2;  -- miércoles
    assert public.dias_laborables_entre('2026-12-07', '2026-12-09') = 1;  -- lunes → miércoles: solo martes
    assert public.dias_laborables_entre('2026-12-07', '2026-12-10') = 2;  -- lunes → jueves
    assert public.dias_laborables_entre('2026-12-05', '2026-12-08') = 1;  -- sábado → martes
    assert public.dias_laborables_entre('2026-12-08', '2026-12-08') = 0;
    assert public.dias_laborables_entre('2026-12-08', '2026-12-09') = 0;
end $$;

do $$
declare
    k4 bigint := (select id from public.tickets where lead_key = 't_web4' and abierto);
    t public.tickets; n int;
begin
    t := public.marcar_email_enviado(k4, pruebas.version(k4));
    -- Enviado el viernes 4/12/2026 a las 23:30 de Madrid.
    update public.tickets set email_enviado_at = '2026-12-04 23:30:00 Europe/Madrid' where id = k4;
    assert public.pasar_a_llamar('2026-12-05') = 0, 'sábado: aún no';
    assert public.pasar_a_llamar('2026-12-06') = 0, 'domingo: aún no';
    assert public.pasar_a_llamar('2026-12-07') = 0, 'lunes: aún no (0 terminados)';
    assert public.pasar_a_llamar('2026-12-08') = 0, 'martes: aún no (solo el lunes terminado)';
    assert pruebas.etapa(k4) = 'email_enviado';
    n := public.pasar_a_llamar('2026-12-09');
    assert n = 1, format('miércoles: pasa a llamar (movidos: %s)', n);
    select * into t from public.tickets where id = k4;
    assert t.etapa = 'llamar' and not t.aviso_visto, 'llamar con aviso pendiente';
    assert (select actor from public.ticket_eventos where ticket_id = k4 order by id desc limit 1) = 'sistema';
    assert public.pasar_a_llamar('2026-12-09') = 0, 'idempotente';
    perform public.marcar_aviso_visto(k4);
    assert (select aviso_visto from public.tickets where id = k4) and pruebas.version(k4) = t.version,
        'ver el aviso no sube la versión';
    -- llamar → interesado, y desde ahí sí el informe completo
    t := public.mover_ticket(k4, 'interesado', 'ysst', t.version);
    perform public.guardar_informe(k4, 'construccion', '# Informe completo', '{}', 'claude:a');
end $$;

-- informe_completo exige un informe `construccion` de esta toma.
do $$
declare
    k4 bigint := (select id from public.tickets where lead_key = 't_web4' and abierto);
    r record; c public.tareas_claude;
begin
    select * into r from public.tomar_tarea('informe_completo', 'claude:inf', k4);
    assert r.id is not null, 'toma el informe_completo';
    perform pruebas.espera_error(format($q$select public.terminar_tarea(%s, 'claude:inf', true)$q$, r.id), 'TK009');
    perform public.guardar_informe(k4, 'construccion', '# Informe completo v2', '{}', 'claude:inf');
    c := public.terminar_tarea(r.id, 'claude:inf', true);
    assert c.estado = 'hecho' and pruebas.etapa(k4) = 'interesado', 'informe_completo no mueve el ticket';
end $$;

-- ───────── 7b. «No llamar» marcado fuera del tablero ─────────
do $$
declare t public.tickets; k8 bigint; k9 bigint; k10 bigint; r record; c public.tareas_claude;
begin
    -- a) Ticket en email_enviado; la cola de llamadas lo marca «no llamar».
    t := public.crear_ticket('t_web8', 'ysst'); k8 := t.id;
    select * into r from public.tomar_tarea('analizar', 'claude:nl', k8);
    perform public.guardar_informe(k8, 'brief', '# Brief', null, 'claude:nl');
    c := public.terminar_tarea(r.id, 'claude:nl', true);
    t := public.marcar_email_enviado(k8, pruebas.version(k8));
    update public.tickets set email_enviado_at = '2026-12-01 10:00:00 Europe/Madrid' where id = k8;
    insert into public.interacciones (lead_key, canal, resultado) values ('t_web8', 'llamada', 'no_llamar');
    assert public.pasar_a_llamar('2026-12-31') = 0, 'a un «no llamar» no se le pasa a Llamar';
    select * into t from public.tickets where id = k8;
    assert t.etapa = 'descartado' and not t.abierto, 'el barrido lo cierra como descartado';
    assert (select actor from public.ticket_eventos where ticket_id = k8 order by id desc limit 1) = 'sistema';
    perform pruebas.espera_error(format($q$select public.guardar_informe(%s, 'email', 'Hola', null, 'claude:x')$q$, k8), 'TK003');

    -- b) Tarea pendiente: tomar_tarea no la toma y cierra el ticket.
    t := public.crear_ticket('t_web9', 'ysst'); k9 := t.id;
    insert into public.interacciones (lead_key, canal, resultado) values ('t_web9', 'llamada', 'no_llamar');
    perform pruebas.espera_error(format($q$select public.crear_tarea(%s, 'analizar')$q$, k9), 'TK003');
    assert not exists (select 1 from public.tomar_tarea('analizar', 'claude:nl', k9)), 'no se toma';
    assert pruebas.etapa(k9) = 'descartado';
    assert (select estado from public.tareas_claude where ticket_id = k9) = 'error';

    -- c) Tarea en curso: terminar_tarea cierra el ticket y la tarea.
    t := public.crear_ticket('t_web10', 'ysst'); k10 := t.id;
    select * into r from public.tomar_tarea('analizar', 'claude:nl', k10);
    perform public.guardar_informe(k10, 'brief', '# Brief', null, 'claude:nl');
    insert into public.interacciones (lead_key, canal, resultado) values ('t_web10', 'llamada', 'no_llamar');
    c := public.terminar_tarea(r.id, 'claude:nl', true);
    assert c.estado = 'error' and pruebas.etapa(k10) = 'descartado', 'terminar con «no llamar» cierra';
end $$;

-- ───────── 8. Seguridad ─────────
do $$
begin
    assert (select bool_and(relrowsecurity) from pg_class
             where oid in ('public.tickets'::regclass, 'public.ticket_eventos'::regclass,
                           'public.tareas_claude'::regclass, 'public.informes'::regclass)), 'RLS activado';
    assert not has_table_privilege('anon', 'public.tickets', 'select'), 'anon no lee tickets';
    assert not has_table_privilege('authenticated', 'public.informes', 'insert'), 'authenticated no escribe';
    assert not has_function_privilege('anon', 'public.crear_ticket(text, text)', 'execute'), 'anon no ejecuta';
    assert not has_function_privilege('authenticated', 'public.mover_ticket(bigint, text, text, integer, text)', 'execute');
    assert not exists (
        select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public'
           and p.proname in ('mover_ticket','crear_ticket','tomar_tarea','terminar_tarea','guardar_informe',
                             'pasar_a_llamar','marcar_email_enviado','aplicar_movimiento','crear_tarea',
                             'marcar_aviso_visto','transicion_permitida','dias_laborables_entre','actor_valido',
                             'prohibir_cambio','lead_no_llamar','etapa_manual','cerrar_tickets_no_llamar')
           and not coalesce(p.proconfig @> array['search_path=""'], false)), 'search_path fijo';
end $$;

\o
\echo 'TODAS LAS PRUEBAS PASAN'
