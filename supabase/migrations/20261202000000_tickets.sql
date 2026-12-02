-- 0002 · Kanban de tickets para leads CON web (02/12/2026)
--
-- Solo para leads que ya tienen web (`leads.sin_web` es false y `website` no
-- está vacío). Los leads sin web siguen en la cola de llamadas de siempre: esta
-- migración no toca ninguna tabla ni vista existente. Lo único que hace fuera
-- de lo suyo es, al cerrar un ticket como «No interesado» o «Descartado»,
-- poner `leads.no_llamar = true` e insertar el toque en `interacciones`.
--
-- Decisiones de Ysst (02/12/2026):
--   1. Antes del interés, Claude solo escribe un BRIEF corto para el email. El
--      informe completo (`construccion`) y la web, solo tras «Interesado».
--   2. Email sin respuesta en 2 días LABORABLES (lunes a viernes, sin
--      festivos) → «Llamar» automático, con alerta en la app (`aviso_visto`).
--   3. «Descartado» y «No interesado» son definitivos: el ticket se cierra
--      (nunca se borra), `no_llamar = true`, toque en `interacciones` y ese
--      lead no puede tener otro ticket ni otro borrador de email.
--   4. Arranque de Claude, versión de pegar: «Nuevo» crea el ticket y una
--      tarea `analizar` pendiente; Ysst pega `/analizar-web <lead_key>` en
--      Claude Code. La cola (`tareas_claude`) ya está lista para automatizarlo.
--
-- Reglas de la casa (igual que 0001): RLS activado y SIN políticas, permisos
-- retirados a `anon` y `authenticated` (tablas, secuencias y funciones),
-- vistas con `security_invoker` y funciones con `search_path = ''` y nombres
-- completos.
--
-- Todo cambio de etapa pasa por las funciones de abajo, en la misma
-- transacción que su fila de historial (`ticket_eventos`). Errores propios,
-- con SQLSTATE fijo para que la app los traduzca (ver `src/lib/tickets.ts`):
--   TK001 conflicto de versión (otra pestaña movió el ticket)   → 409
--   TK002 movimiento no permitido (o ticket cerrado)            → 422
--   TK003 lead marcado «no llamar»                              → 422
--   TK004 el lead no tiene web                                  → 422
--   TK005 ya hay un ticket abierto para ese lead                → 409
--   TK006 no existe (ticket, lead o tarea)                      → 404
--   TK007 ticket cerrado: no se puede escribir el email         → 422
--   TK008 la tarea no está en curso o la tiene otra sesión       → 409
--   TK009 falta un informe obligatorio para terminar la tarea   → 422
--   TK010 informe no permitido en esta etapa                    → 422
--   TK011 ya hay una tarea igual pendiente o en curso           → 409
--   TK012 actor o dato inválido                                 → 422

-- ───────────────────────── Tablas ─────────────────────────

create table public.tickets (
    id              bigint generated always as identity primary key,
    lead_key        character varying not null references public.leads (lead_key),
    etapa           text not null default 'nuevo'
        constraint tickets_etapa_check check (etapa in (
            'nuevo', 'analizando', 'web_analizada', 'email_enviado', 'llamar',
            'interesado', 'web_construida', 'web_ensenada',
            'cliente', 'descartado', 'no_interesado')),
    abierto         boolean generated always as
        (etapa not in ('cliente', 'descartado', 'no_interesado')) stored,
    creado_at       timestamptz not null default now(),
    actualizado_at  timestamptz not null default now(),
    cerrado_at      timestamptz,
    motivo_cierre   text,
    email_enviado_at timestamptz,
    -- Concurrencia optimista: cada movimiento la sube en 1.
    version         integer not null default 1,
    -- false cuando «sistema» lo pasa a «Llamar»; la app lo marca visto.
    aviso_visto     boolean not null default true,
    -- Cerrado ⇔ tiene fecha de cierre.
    constraint tickets_cierre_check check (
        (etapa in ('cliente', 'descartado', 'no_interesado')) = (cerrado_at is not null))
);

-- Un solo ticket abierto por lead.
create unique index tickets_un_abierto_por_lead on public.tickets (lead_key) where abierto;
create index idx_tickets_lead      on public.tickets (lead_key);
create index idx_tickets_etapa     on public.tickets (etapa) where abierto;
create index idx_tickets_cerrados  on public.tickets (cerrado_at desc) where not abierto;
create index idx_tickets_pendiente_llamar on public.tickets (email_enviado_at) where etapa = 'email_enviado';

-- Historial: solo se inserta (ver trigger más abajo).
create table public.ticket_eventos (
    id        bigint generated always as identity primary key,
    ticket_id bigint not null references public.tickets (id),
    de        text,
    a         text not null,
    actor     text not null
        constraint ticket_eventos_actor_check
        check (actor ~ '^(ysst|sistema|claude:[A-Za-z0-9_.:-]{1,200})$'),
    nota      text,
    fecha     timestamptz not null default now()
);

create index idx_ticket_eventos_ticket on public.ticket_eventos (ticket_id, fecha);

-- Cola de trabajo de Claude.
create table public.tareas_claude (
    id         bigint generated always as identity primary key,
    ticket_id  bigint not null references public.tickets (id),
    tipo       text not null
        constraint tareas_claude_tipo_check check (tipo in ('analizar', 'informe_completo', 'construir')),
    estado     text not null default 'pendiente'
        constraint tareas_claude_estado_check check (estado in ('pendiente', 'en_curso', 'hecho', 'error')),
    tomada_por text,
    tomada_at  timestamptz,
    intentos   integer not null default 0,
    error      text,
    creado_at  timestamptz not null default now(),
    constraint tareas_claude_en_curso_check check (estado <> 'en_curso' or (tomada_por is not null and tomada_at is not null))
);

-- Una sola tarea sin terminar por ticket y tipo.
create unique index tareas_claude_una_activa on public.tareas_claude (ticket_id, tipo)
    where estado in ('pendiente', 'en_curso');
create index idx_tareas_claude_ticket    on public.tareas_claude (ticket_id);
create index idx_tareas_claude_pendiente on public.tareas_claude (tipo, creado_at, id) where estado = 'pendiente';
create index idx_tareas_claude_en_curso  on public.tareas_claude (tomada_at) where estado = 'en_curso';

-- Informes: cada ejecución añade una versión; nunca se sobrescribe.
create table public.informes (
    id           bigint generated always as identity primary key,
    ticket_id    bigint not null references public.tickets (id),
    tipo         text not null
        constraint informes_tipo_check check (tipo in ('brief', 'email', 'construccion', 'web')),
    version      integer not null constraint informes_version_check check (version >= 1),
    contenido_md text not null,
    datos        jsonb,
    creado_por   text not null
        constraint informes_creado_por_check
        check (creado_por ~ '^(ysst|sistema|claude:[A-Za-z0-9_.:-]{1,200})$'),
    creado_at    timestamptz not null default now(),
    constraint informes_version_unica unique (ticket_id, tipo, version)
);

-- ───────────────────────── Inmutables ─────────────────────────

-- El historial y los informes no se tocan, y los tickets no se borran.
create function public.prohibir_cambio() returns trigger
    language plpgsql
    set search_path = ''
as $$
begin
    raise exception using
        errcode = 'TK002',
        message = format('La tabla %s no admite %s.', tg_table_name, lower(tg_op));
end;
$$;

create trigger trg_ticket_eventos_inmutable
    before update or delete on public.ticket_eventos
    for each row execute function public.prohibir_cambio();
create trigger trg_ticket_eventos_sin_truncate
    before truncate on public.ticket_eventos
    for each statement execute function public.prohibir_cambio();

create trigger trg_informes_inmutable
    before update or delete on public.informes
    for each row execute function public.prohibir_cambio();
create trigger trg_informes_sin_truncate
    before truncate on public.informes
    for each statement execute function public.prohibir_cambio();

create trigger trg_tickets_sin_borrar
    before delete on public.tickets
    for each row execute function public.prohibir_cambio();
create trigger trg_tickets_sin_truncate
    before truncate on public.tickets
    for each statement execute function public.prohibir_cambio();

-- ───────────────────────── Funciones puras ─────────────────────────

-- Movimientos permitidos. Espejo en `src/lib/tickets.ts` (TRANSICIONES).
create function public.transicion_permitida(p_de text, p_a text) returns boolean
    language sql immutable
    set search_path = ''
as $$
    select case
        when p_de is null or p_a is null then false
        when p_de in ('cliente', 'descartado', 'no_interesado') then false   -- cerrado: no se reabre
        when p_de = p_a then false
        when p_a in ('no_interesado', 'descartado') then true                -- desde cualquier abierta
        else (p_de, p_a) in (
            ('nuevo',          'analizando'),
            ('analizando',     'web_analizada'),
            ('analizando',     'nuevo'),
            ('web_analizada',  'email_enviado'),
            ('email_enviado',  'llamar'),
            ('email_enviado',  'interesado'),
            ('llamar',         'interesado'),
            ('interesado',     'web_construida'),
            ('web_construida', 'web_ensenada'),
            ('web_ensenada',   'cliente'))
    end;
$$;

-- Días laborables (lunes a viernes, sin festivos) YA TERMINADOS entre el día
-- del envío y hoy: los de (p_desde, p_hasta), sin contar ninguno de los dos
-- extremos. Ni el día del envío (no está entero) ni hoy (aún no ha pasado).
-- Enviado el viernes: el lunes no cuenta nada todavía; el martes, 1 (lunes);
-- el miércoles, 2 (lunes y martes) → ese día pasa a «Llamar».
create function public.dias_laborables_entre(p_desde date, p_hasta date) returns integer
    language sql immutable
    set search_path = ''
as $$
    select count(*)::integer
      from generate_series(p_desde + 1, p_hasta - 1, interval '1 day') as d
     where extract(isodow from d) < 6;
$$;

create function public.actor_valido(p_actor text) returns boolean
    language sql immutable
    set search_path = ''
as $$
    select coalesce(p_actor ~ '^(ysst|sistema|claude:[A-Za-z0-9_.:-]{1,200})$', false);
$$;

-- ¿El lead de este ticket está en «no llamar»? Puede haberse marcado fuera del
-- tablero (cola de llamadas: `interacciones.resultado = 'no_llamar'` y el
-- trigger `marca_no_llamar` de 0001).
create function public.lead_no_llamar(p_lead_key text) returns boolean
    language sql stable
    set search_path = ''
as $$
    select coalesce((select l.no_llamar from public.leads l where l.lead_key = p_lead_key), false);
$$;

-- Etapas que Ysst pone a mano desde la app (`mover_ticket`). El resto tiene
-- su propia función: «Analizando», «Web analizada», «Web construida» y la
-- vuelta a «Nuevo» las pone la cola de Claude (`tomar_tarea`/`terminar_tarea`),
-- «Email enviado» `marcar_email_enviado` y «Llamar» `pasar_a_llamar`. Así el
-- tablero y `tareas_claude` no se desincronizan. Espejo en `src/lib/tickets.ts`
-- (ETAPAS_MANUALES).
create function public.etapa_manual(p_a text) returns boolean
    language sql immutable
    set search_path = ''
as $$
    select coalesce(p_a in ('interesado', 'web_ensenada', 'cliente', 'no_interesado', 'descartado'), false);
$$;

-- ───────────────────────── Movimientos ─────────────────────────

-- Núcleo de todo movimiento. NO comprueba la versión ni bloquea: quien la
-- llama ya tiene el ticket bloqueado (FOR UPDATE). No usar desde la app:
-- la app usa `mover_ticket`.
create function public.aplicar_movimiento(
    p_ticket_id bigint, p_a text, p_actor text, p_nota text default null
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

    select * into t from public.tickets where id = p_ticket_id;
    if not found then
        raise exception using errcode = 'TK006', message = 'El ticket no existe.';
    end if;

    if not t.abierto then
        raise exception using errcode = 'TK002',
            message = 'El ticket está cerrado y no se puede reabrir.';
    end if;
    if not public.transicion_permitida(t.etapa, p_a) then
        raise exception using errcode = 'TK002',
            message = format('No se puede pasar de «%s» a «%s».', t.etapa, coalesce(p_a, '(vacío)'));
    end if;
    -- Lead en «no llamar»: solo se puede cerrar.
    if p_a not in ('no_interesado', 'descartado') and public.lead_no_llamar(t.lead_key) then
        raise exception using errcode = 'TK003',
            message = 'Este lead está marcado como «no llamar»: su ticket solo se puede cerrar.';
    end if;
    v_de := t.etapa;

    update public.tickets
       set etapa            = p_a,
           version          = version + 1,
           actualizado_at   = now(),
           cerrado_at       = case when p_a in ('cliente', 'descartado', 'no_interesado') then now() end,
           motivo_cierre    = case when p_a in ('cliente', 'descartado', 'no_interesado')
                                   then coalesce(v_nota, p_a) end,
           email_enviado_at = case when p_a = 'email_enviado' then now() else email_enviado_at end,
           aviso_visto      = case when p_a = 'llamar' and p_actor = 'sistema' then false else true end
     where id = p_ticket_id
    returning * into t;

    insert into public.ticket_eventos (ticket_id, de, a, actor, nota)
    values (t.id, v_de, p_a, p_actor, v_nota);

    -- Cierres definitivos: no llamar nunca más y toque en el histórico.
    if p_a in ('no_interesado', 'descartado') then
        update public.leads set no_llamar = true where lead_key = t.lead_key;
        insert into public.interacciones (lead_key, canal, resultado, notas)
        values (t.lead_key, 'ticket',
                case p_a when 'no_interesado' then 'no_interesado' else 'perdido' end,
                concat_ws(' · ', format('Ticket #%s', t.id), v_nota));
    end if;

    -- Cerrado: lo que quede en la cola ya no tiene sentido. SKIP LOCKED para
    -- no esperar a (ni bloquear) un `tomar_tarea` a medias. Lo que se salte lo
    -- cierra después `terminar_tarea` (en curso) o el paso 2 de `tomar_tarea`
    -- (pendientes de tickets cerrados).
    if not t.abierto then
        update public.tareas_claude
           set estado = 'error', error = 'Ticket cerrado.'
         where id in (select c.id from public.tareas_claude c
                       where c.ticket_id = t.id and c.estado in ('pendiente', 'en_curso')
                       for update skip locked);
    end if;

    -- Con interés llega el informe completo.
    if p_a = 'interesado' then
        insert into public.tareas_claude (ticket_id, tipo)
        values (t.id, 'informe_completo')
        on conflict (ticket_id, tipo) where estado in ('pendiente', 'en_curso') do nothing;
    end if;

    return t;
end;
$$;

-- Cierra como «Descartado» (actor «sistema») los tickets abiertos cuyo lead
-- se marcó «no llamar» fuera del tablero. No se pone un trigger en `leads`
-- porque esta migración no altera tablas existentes: se barre al entrar en
-- `pasar_a_llamar` (carga del tablero) y `tomar_tarea`; `terminar_tarea`
-- cierra el suyo, y `crear_tarea`/`aplicar_movimiento` rechazan todo lo que
-- no sea cerrarlo.
-- Devuelve cuántos ha cerrado.
create function public.cerrar_tickets_no_llamar() returns integer
    language plpgsql
    set search_path = ''
as $$
declare
    r record;
    n integer := 0;
begin
    for r in
        select k.id
          from public.tickets k
          join public.leads l on l.lead_key = k.lead_key
         where k.abierto and coalesce(l.no_llamar, false)
         order by k.id
           for update of k skip locked
    loop
        perform public.aplicar_movimiento(r.id, 'descartado', 'sistema',
                                          'Lead marcado «no llamar» fuera del tablero.');
        n := n + 1;
    end loop;
    return n;
end;
$$;

-- Movimiento desde la app: comprueba la versión que vio la pantalla y solo
-- acepta las etapas que Ysst pone a mano (`etapa_manual`).
create function public.mover_ticket(
    p_ticket_id bigint, p_a text, p_actor text, p_version_esperada integer, p_nota text default null
) returns public.tickets
    language plpgsql
    set search_path = ''
as $$
declare
    v_version integer;
begin
    select version into v_version from public.tickets where id = p_ticket_id for update;
    if not found then
        raise exception using errcode = 'TK006', message = 'El ticket no existe.';
    end if;
    if p_version_esperada is null or v_version <> p_version_esperada then
        raise exception using errcode = 'TK001',
            message = 'Este ticket ha cambiado desde que lo abriste. Recarga y vuelve a intentarlo.';
    end if;
    if not public.etapa_manual(p_a) then
        raise exception using errcode = 'TK002',
            message = format('«%s» no se pone a mano: lo hace la cola de Claude, «Marcar como enviado» o el paso automático a «Llamar».',
                             coalesce(p_a, '(vacío)'));
    end if;
    return public.aplicar_movimiento(p_ticket_id, p_a, p_actor, p_nota);
end;
$$;

-- «Nuevo»: ticket + tarea `analizar` pendiente + evento.
create function public.crear_ticket(p_lead_key text, p_actor text default 'ysst') returns public.tickets
    language plpgsql
    set search_path = ''
as $$
declare
    l public.leads;
    t public.tickets;
begin
    if not public.actor_valido(p_actor) then
        raise exception using errcode = 'TK012', message = format('Actor inválido: %s.', coalesce(p_actor, '(vacío)'));
    end if;

    -- Bloquea el lead: dos «Nuevo» a la vez sobre el mismo lead esperan aquí.
    select * into l from public.leads where lead_key = p_lead_key for update;
    if not found then
        raise exception using errcode = 'TK006', message = 'El lead no existe.';
    end if;
    if coalesce(l.no_llamar, false) then
        raise exception using errcode = 'TK003',
            message = 'Este lead está marcado como «no llamar»: no puede tener ticket.';
    end if;
    if l.sin_web is distinct from false or nullif(btrim(coalesce(l.website, '')), '') is null then
        raise exception using errcode = 'TK004',
            message = 'Este lead no tiene web: va a la cola de llamadas, no al tablero.';
    end if;
    if exists (select 1 from public.tickets k
                where k.lead_key = p_lead_key and k.etapa in ('descartado', 'no_interesado')) then
        raise exception using errcode = 'TK003',
            message = 'Este lead se descartó o dijo que no: no puede tener otro ticket.';
    end if;
    if exists (select 1 from public.tickets k where k.lead_key = p_lead_key and k.etapa = 'cliente') then
        raise exception using errcode = 'TK002', message = 'Este lead ya es cliente.';
    end if;
    if exists (select 1 from public.tickets k where k.lead_key = p_lead_key and k.abierto) then
        raise exception using errcode = 'TK005', message = 'Este lead ya tiene un ticket abierto.';
    end if;

    insert into public.tickets (lead_key) values (p_lead_key) returning * into t;
    insert into public.ticket_eventos (ticket_id, de, a, actor) values (t.id, null, 'nuevo', p_actor);
    insert into public.tareas_claude (ticket_id, tipo) values (t.id, 'analizar');
    return t;
end;
$$;

-- «Marcar como enviado»: web_analizada → email_enviado (y email_enviado_at).
create function public.marcar_email_enviado(
    p_ticket_id bigint, p_version_esperada integer, p_actor text default 'ysst'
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
    return public.aplicar_movimiento(p_ticket_id, 'email_enviado', p_actor, null);
end;
$$;

-- Sin respuesta en 2 días laborables completos → «Llamar» (actor «sistema»,
-- alerta). Se llama al cargar el tablero (sin pg_cron por ahora). `p_hoy` es
-- para las pruebas; por defecto, hoy en Madrid. Antes cierra los tickets de
-- leads que se marcaron «no llamar» fuera del tablero (a esos nunca se les
-- llama). Devuelve cuántos ha pasado a «Llamar».
create function public.pasar_a_llamar(p_hoy date default null) returns integer
    language plpgsql
    set search_path = ''
as $$
declare
    v_hoy date := coalesce(p_hoy, (now() at time zone 'Europe/Madrid')::date);
    r     record;
    n     integer := 0;
begin
    perform public.cerrar_tickets_no_llamar();
    for r in
        select k.id
          from public.tickets k
          join public.leads l on l.lead_key = k.lead_key
         where k.etapa = 'email_enviado'
           and not coalesce(l.no_llamar, false)
           and k.email_enviado_at is not null
           and public.dias_laborables_entre((k.email_enviado_at at time zone 'Europe/Madrid')::date, v_hoy) >= 2
         order by k.email_enviado_at
           for update of k skip locked
    loop
        perform public.aplicar_movimiento(r.id, 'llamar', 'sistema',
                                          'Sin respuesta en 2 días laborables.');
        n := n + 1;
    end loop;
    return n;
end;
$$;

-- La alerta de «pasado a Llamar» ya se ha visto. No es un movimiento: no
-- sube la versión.
create function public.marcar_aviso_visto(p_ticket_id bigint) returns void
    language sql
    set search_path = ''
as $$
    update public.tickets set aviso_visto = true where id = p_ticket_id and not aviso_visto;
$$;

-- ───────────────────────── Cola de Claude ─────────────────────────

-- Reintento manual o «Construir web». `analizar` solo en «Nuevo»;
-- `informe_completo` y `construir`, solo con interés.
create function public.crear_tarea(p_ticket_id bigint, p_tipo text) returns public.tareas_claude
    language plpgsql
    set search_path = ''
as $$
declare
    t public.tickets;
    c public.tareas_claude;
begin
    select * into t from public.tickets where id = p_ticket_id for update;
    if not found then
        raise exception using errcode = 'TK006', message = 'El ticket no existe.';
    end if;
    -- (El error deshace todo, así que aquí no se cierra: lo cierra el
    -- barrido de la próxima carga del tablero.)
    if t.abierto and public.lead_no_llamar(t.lead_key) then
        raise exception using errcode = 'TK003',
            message = 'Este lead está marcado como «no llamar»: no se le encargan más tareas.';
    end if;
    if not t.abierto then
        raise exception using errcode = 'TK002', message = 'El ticket está cerrado.';
    end if;
    if p_tipo = 'analizar' and t.etapa <> 'nuevo'
       or p_tipo in ('informe_completo', 'construir') and t.etapa not in ('interesado', 'web_construida', 'web_ensenada') then
        raise exception using errcode = 'TK010',
            message = format('Una tarea «%s» no tiene sentido en la etapa «%s».', p_tipo, t.etapa);
    end if;
    insert into public.tareas_claude (ticket_id, tipo) values (p_ticket_id, p_tipo)
    on conflict (ticket_id, tipo) where estado in ('pendiente', 'en_curso') do nothing
    returning * into c;
    if c.id is null then
        raise exception using errcode = 'TK011', message = 'Ya hay una tarea igual pendiente o en curso.';
    end if;
    return c;
end;
$$;

-- Toma la tarea pendiente más antigua de un tipo (o la de un ticket).
--   · FOR UPDATE SKIP LOCKED: dos sesiones a la vez nunca toman la misma.
--   · 0. Cierra los tickets de leads marcados «no llamar» fuera del tablero
--     (`cerrar_tickets_no_llamar`): sus tareas no se vuelven a tomar.
--   · 1. Recupera las tareas `en_curso` de hace más de 45 minutos: vuelven a
--     `pendiente` o, con 3 intentos ya hechos, pasan a `error`; si su ticket
--     ya está cerrado, a `error`. Si era un `analizar`, el ticket vuelve de
--     «Analizando» a «Nuevo».
--   · 2. Pasa a `error` las pendientes que hayan quedado en tickets cerrados
--     (las que el cierre se saltó por SKIP LOCKED).
--   · 3. Toma la siguiente. Tomar un `analizar` pasa el ticket de «Nuevo» a
--     «Analizando».
-- Devuelve 0 o 1 filas. `tomada_at` es el testigo de esa toma: quien termina
-- la tarea tiene que ser quien la tomó (`terminar_tarea`).
create function public.tomar_tarea(p_tipo text, p_quien text, p_ticket_id bigint default null)
returns table (id bigint, ticket_id bigint, lead_key character varying, tipo text, intentos integer)
    language plpgsql
    set search_path = ''
as $$
declare
    r record;
    c public.tareas_claude;
    t public.tickets;
begin
    if p_quien is null or p_quien !~ '^claude:[A-Za-z0-9_.:-]{1,200}$' then
        raise exception using errcode = 'TK012', message = 'Quien toma la tarea debe ser «claude:<sesión>».';
    end if;
    if p_tipo is null or p_tipo not in ('analizar', 'informe_completo', 'construir') then
        raise exception using errcode = 'TK012', message = format('Tipo de tarea desconocido: %s.', p_tipo);
    end if;

    -- 0. Leads en «no llamar»: su ticket se cierra.
    perform public.cerrar_tickets_no_llamar();

    -- 1. Tareas abandonadas (lease de 45 min). Se bloquea el ticket de cada
    --    una (mismo orden que `terminar_tarea`: tarea → ticket).
    for r in
        select x.id, x.ticket_id, x.tipo, x.intentos, x.tomada_por
          from public.tareas_claude x
         where x.estado = 'en_curso' and x.tomada_at < now() - interval '45 minutes'
           for update skip locked
    loop
        select * into t from public.tickets k where k.id = r.ticket_id for update;
        update public.tareas_claude x
           set estado     = case when not t.abierto or r.intentos >= 3 then 'error' else 'pendiente' end,
               error      = case when not t.abierto then 'Ticket cerrado.'
                                 else format('Abandonada por %s (más de 45 minutos).', r.tomada_por) end,
               tomada_por = null,
               tomada_at  = null
         where x.id = r.id;
        if r.tipo = 'analizar' and t.abierto and t.etapa = 'analizando' then
            perform public.aplicar_movimiento(t.id, 'nuevo', 'sistema',
                                              'La tarea de análisis se abandonó; vuelve a la cola.');
        end if;
    end loop;

    -- 2. Pendientes huérfanas en tickets cerrados.
    update public.tareas_claude x
       set estado = 'error', error = 'Ticket cerrado.'
     where x.id in (select q.id
                      from public.tareas_claude q
                      join public.tickets k on k.id = q.ticket_id
                     where q.estado = 'pendiente' and not k.abierto
                       for update of q skip locked);

    -- 3. Reclamar la siguiente.
    update public.tareas_claude x
       set estado = 'en_curso', tomada_por = p_quien, tomada_at = now(),
           intentos = x.intentos + 1, error = null
     where x.id = (
            select q.id
              from public.tareas_claude q
              join public.tickets k on k.id = q.ticket_id
              join public.leads l on l.lead_key = k.lead_key
             where q.estado = 'pendiente' and q.tipo = p_tipo
               and k.abierto
               and not coalesce(l.no_llamar, false)
               and (p_ticket_id is null or q.ticket_id = p_ticket_id)
             order by q.creado_at, q.id
             limit 1
               for update of q skip locked)
    returning x.* into c;

    if c.id is null then
        return;
    end if;

    select * into t from public.tickets k where k.id = c.ticket_id for update;
    if not t.abierto then
        -- Se cerró entre medias.
        update public.tareas_claude x set estado = 'error', error = 'Ticket cerrado.' where x.id = c.id;
        return;
    end if;
    if c.tipo = 'analizar' and t.etapa = 'nuevo' then
        perform public.aplicar_movimiento(t.id, 'analizando', p_quien, null);
    end if;

    return query select c.id, c.ticket_id, t.lead_key, c.tipo, c.intentos;
end;
$$;

-- Fin de una tarea. Solo la termina quien la tomó (`p_quien` = `tomada_por`):
-- si su lease venció y otra sesión la volvió a tomar, la sesión vieja recibe
-- TK008 y no toca nada.
--   ok: `hecho`. Exige el informe de ESTA toma (creado desde `tomada_at`):
--       `analizar` → `brief`, y pasa el ticket a «Web analizada»;
--       `informe_completo` → `construccion`;
--       `construir` → `web`, y pasa el ticket a «Web construida».
--   fallo: vuelve a `pendiente`, o a `error` con 3 intentos. Un `analizar`
--       fallido devuelve el ticket a «Nuevo».
--   Lead en «no llamar» (marcado fuera del tablero): el ticket se cierra como
--       «Descartado» y la tarea pasa a `error`.
create function public.terminar_tarea(p_id bigint, p_quien text, p_ok boolean, p_error text default null)
returns public.tareas_claude
    language plpgsql
    set search_path = ''
as $$
declare
    c       public.tareas_claude;
    t       public.tickets;
    v_falta text;
begin
    if p_quien is null or p_quien !~ '^claude:[A-Za-z0-9_.:-]{1,200}$' then
        raise exception using errcode = 'TK012', message = 'Quien termina la tarea debe ser «claude:<sesión>».';
    end if;
    if p_ok is null then
        raise exception using errcode = 'TK012', message = 'Falta decir si la tarea salió bien.';
    end if;

    select * into c from public.tareas_claude where id = p_id for update;
    if not found then
        raise exception using errcode = 'TK006', message = 'La tarea no existe.';
    end if;
    if c.estado <> 'en_curso' then
        raise exception using errcode = 'TK008',
            message = format('La tarea no está en curso (está «%s»).', c.estado);
    end if;
    if c.tomada_por <> p_quien then
        raise exception using errcode = 'TK008',
            message = format('Esta tarea ya no es tuya: la tiene %s (tu toma caducó a los 45 minutos).', c.tomada_por);
    end if;

    select * into t from public.tickets where id = c.ticket_id for update;
    if not t.abierto then
        update public.tareas_claude set estado = 'error', error = 'Ticket cerrado.' where id = p_id
        returning * into c;
        return c;
    end if;
    if public.lead_no_llamar(t.lead_key) then
        -- La tarea está bloqueada por nosotros: el cierre se la salta y la
        -- cerramos aquí.
        perform public.aplicar_movimiento(t.id, 'descartado', 'sistema',
                                          'Lead marcado «no llamar» fuera del tablero.');
        update public.tareas_claude
           set estado = 'error', error = 'Ticket cerrado: el lead está en «no llamar».',
               tomada_por = null, tomada_at = null
         where id = p_id
        returning * into c;
        return c;
    end if;

    if p_ok then
        v_falta := case c.tipo when 'analizar'         then 'brief'
                               when 'informe_completo' then 'construccion'
                               when 'construir'        then 'web' end;
        if not exists (select 1 from public.informes i
                        where i.ticket_id = t.id and i.tipo = v_falta and i.creado_at >= c.tomada_at) then
            raise exception using errcode = 'TK009',
                message = case v_falta
                    when 'brief'        then 'Falta el brief de este análisis: guárdalo antes de terminar.'
                    when 'construccion' then 'Falta el informe completo de esta tarea: guárdalo antes de terminar.'
                    else                     'Falta el enlace a la web de esta tarea: guárdalo antes de terminar.' end;
        end if;

        update public.tareas_claude set estado = 'hecho', error = null where id = p_id returning * into c;

        if c.tipo = 'analizar' and t.etapa = 'analizando' then
            perform public.aplicar_movimiento(t.id, 'web_analizada', p_quien, null);
        elsif c.tipo = 'construir' and t.etapa = 'interesado' then
            perform public.aplicar_movimiento(t.id, 'web_construida', p_quien, null);
        end if;
    else
        update public.tareas_claude
           set estado = case when intentos >= 3 then 'error' else 'pendiente' end,
               error = coalesce(nullif(btrim(coalesce(p_error, '')), ''), 'Error sin detalle.'),
               tomada_por = null, tomada_at = null
         where id = p_id
        returning * into c;

        if c.tipo = 'analizar' and t.etapa = 'analizando' then
            perform public.aplicar_movimiento(t.id, 'nuevo', p_quien, c.error);
        end if;
    end if;
    return c;
end;
$$;

-- ───────────────────────── Informes ─────────────────────────

-- Añade una versión nueva (1, 2, 3… por ticket y tipo).
--   · `email`: nunca con el lead en «no llamar» ni con el ticket cerrado.
--   · `construccion` y `web`: solo tras «Interesado» (decisión 1).
--   · Nada en un ticket descartado o «no interesado».
create function public.guardar_informe(
    p_ticket_id bigint, p_tipo text, p_contenido_md text, p_datos jsonb, p_creado_por text
) returns public.informes
    language plpgsql
    set search_path = ''
as $$
declare
    t public.tickets;
    i public.informes;
begin
    if not public.actor_valido(p_creado_por) then
        raise exception using errcode = 'TK012', message = format('Autor inválido: %s.', coalesce(p_creado_por, '(vacío)'));
    end if;
    if nullif(btrim(coalesce(p_contenido_md, '')), '') is null then
        raise exception using errcode = 'TK012', message = 'El informe está vacío.';
    end if;

    -- El bloqueo del ticket serializa la numeración de versiones.
    select * into t from public.tickets where id = p_ticket_id for update;
    if not found then
        raise exception using errcode = 'TK006', message = 'El ticket no existe.';
    end if;

    if p_tipo = 'email' then
        if exists (select 1 from public.leads l where l.lead_key = t.lead_key and coalesce(l.no_llamar, false)) then
            raise exception using errcode = 'TK003',
                message = 'Este lead está marcado como «no llamar»: no se le escribe ningún email.';
        end if;
        if not t.abierto then
            raise exception using errcode = 'TK007', message = 'El ticket está cerrado: no se escribe ningún email.';
        end if;
    end if;
    if t.etapa in ('descartado', 'no_interesado') then
        raise exception using errcode = 'TK007', message = 'El ticket está cerrado.';
    end if;
    if p_tipo in ('construccion', 'web')
       and t.etapa not in ('interesado', 'web_construida', 'web_ensenada', 'cliente') then
        raise exception using errcode = 'TK010',
            message = 'El informe completo y la web se hacen solo cuando el negocio está interesado.';
    end if;

    insert into public.informes (ticket_id, tipo, version, contenido_md, datos, creado_por)
    values (p_ticket_id, p_tipo,
            coalesce((select max(x.version) from public.informes x
                       where x.ticket_id = p_ticket_id and x.tipo = p_tipo), 0) + 1,
            p_contenido_md, p_datos, p_creado_por)
    returning * into i;
    return i;
end;
$$;

-- ───────────────────────── Seguridad ─────────────────────────

alter table public.tickets        enable row level security;
alter table public.ticket_eventos enable row level security;
alter table public.tareas_claude  enable row level security;
alter table public.informes       enable row level security;

revoke all on public.tickets, public.ticket_eventos, public.tareas_claude, public.informes
    from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

revoke execute on function
    public.prohibir_cambio(),
    public.transicion_permitida(text, text),
    public.dias_laborables_entre(date, date),
    public.actor_valido(text),
    public.lead_no_llamar(text),
    public.etapa_manual(text),
    public.cerrar_tickets_no_llamar(),
    public.aplicar_movimiento(bigint, text, text, text),
    public.mover_ticket(bigint, text, text, integer, text),
    public.crear_ticket(text, text),
    public.marcar_email_enviado(bigint, integer, text),
    public.pasar_a_llamar(date),
    public.marcar_aviso_visto(bigint),
    public.crear_tarea(bigint, text),
    public.tomar_tarea(text, text, bigint),
    public.terminar_tarea(bigint, text, boolean, text),
    public.guardar_informe(bigint, text, text, jsonb, text)
    from public, anon, authenticated;
