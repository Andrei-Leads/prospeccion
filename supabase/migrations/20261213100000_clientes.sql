-- 0010 · App «Clientes» + Stripe (13/12/2026)
--
-- Especificación: `docs/clientes.md`. Solo AÑADE: tablas, una vista y
-- funciones nuevas. No toca ninguna tabla, vista ni función existente, y
-- nunca escribe en `leads`. Con el CRM habla solo por sus funciones de
-- tickets (`mover_ticket_libre`, `crear_ticket_sin_web`,
-- `cerrar_ticket_sin_web`), a través de `clientes_ticket_a_cliente`.
--
-- Decisiones de Ysst (13/12/2026):
--   · Un cliente por cliente de Stripe (o creado a mano). El pago único (web
--     100 €) también es cliente (`pago_unico`, sin cuota).
--   · Al darse de baja, la web se despublica cuanto antes: `web_estado` pasa a
--     `despublicar` y se queda en «Para hacer» hasta que Ysst la marca.
--   · Facturas `2026-N` correlativas, sin saltar números. La última emitida
--     fuera de la app es la 2026-61 (`facturas_serie`).
--   · Producción y vista previa comparten base: cada fila de Stripe guarda su
--     `livemode` y la app solo enseña las de su modo (los manuales, `true`).
--
-- Decisiones de construcción (no estaban en la especificación):
--   · La serie de facturas va por año Y por modo (`livemode`): una factura de
--     prueba (vista previa, modo test) nunca gasta un número de la serie real.
--     El modo test arranca también en 61 para que se vea igual.
--   · Una factura no puede llevar fecha anterior a la última de su serie
--     (correlativas en número y en fecha) ni ser de otro año que su número.
--
-- Reglas de la casa (igual que 0001): RLS activado y SIN políticas, permisos
-- retirados a `anon` y `authenticated`, vistas con `security_invoker` y
-- funciones con `search_path = ''` y nombres completos.
--
-- Errores propios, con SQLSTATE fijo (ver `src/lib/clientes/consultas.ts`):
--   CL001 no existe (cliente, cobro o lead)                       → 404
--   CL002 número de factura fuera de orden (repetido o saltado)    → 409
--   CL003 el cobro no se puede facturar (fallido o ya facturado)   → 422
--   CL004 dato inválido                                            → 422

-- ───────────────────────── Tablas ─────────────────────────

create table public.clientes (
    id                          bigint generated always as identity primary key,
    lead_key                    character varying references public.leads (lead_key),
    -- auto: lo vinculó el webhook · manual: Ysst · pendiente: «Sin asignar»
    -- · sin_lead: Ysst confirmó que no viene de ningún lead.
    asignacion                  text not null default 'pendiente'
        constraint clientes_asignacion_check check (asignacion in ('auto', 'manual', 'pendiente', 'sin_lead')),
    nombre                      text not null
        constraint clientes_nombre_check check (btrim(nombre) <> '' and length(nombre) <= 200),
    livemode                    boolean not null default true,
    origen                      text not null
        constraint clientes_origen_check check (origen in ('stripe', 'manual')),
    stripe_customer_id          text,
    stripe_subscription_id      text,
    stripe_price_id             text,
    stripe_payment_link_id      text,
    stripe_checkout_session_id  text,
    plan_nombre                 text,
    -- €/mes, IVA incluido. Nula en el pago único.
    cuota                       numeric(10, 2)
        constraint clientes_cuota_check check (cuota is null or cuota >= 0),
    estado                      text not null default 'activo'
        constraint clientes_estado_check check (estado in ('activo', 'cancela', 'impago', 'baja', 'pago_unico')),
    alta_at                     timestamptz not null default now(),
    cancela_at                  timestamptz,
    baja_at                     timestamptz,
    proximo_cobro               timestamptz,
    impago_desde                timestamptz,
    proximo_reintento           timestamptz,
    metodo_pago                 text,
    contacto_nombre             text,
    email                       text,
    telefono                    text,
    nif                         text,
    direccion                   text,
    web_dominio                 text,
    web_url                     text,
    web_repo                    text,
    web_estado                  text not null default 'sin_publicar'
        constraint clientes_web_estado_check check (web_estado in ('sin_publicar', 'publicada', 'despublicar', 'despublicada')),
    web_despublicar_desde       timestamptz,
    web_despublicada_at         timestamptz,
    dominio_del_cliente         boolean not null default false,
    notas                       text
        constraint clientes_notas_check check (notas is null or length(notas) <= 10000),
    -- Cliente manual (o de pago único) sustituido por el de Stripe del mismo lead
    -- cuando Stripe se adelantó al checkout: queda de baja y fuera de las listas.
    sustituido_por              bigint references public.clientes (id),
    creado_at                   timestamptz not null default now(),
    actualizado_at              timestamptz not null default now(),
    -- Con lead ⇔ vinculado (auto o manual).
    constraint clientes_asignacion_lead_check check ((lead_key is not null) = (asignacion in ('auto', 'manual'))),
    -- Los de Stripe tienen cliente o sesión de Stripe; los manuales, ninguno.
    constraint clientes_origen_ids_check check (
        (origen = 'stripe') = (stripe_customer_id is not null or stripe_checkout_session_id is not null)),
    constraint clientes_manual_live_check check (origen = 'stripe' or livemode),
    constraint clientes_baja_check check ((estado = 'baja') = (baja_at is not null)),
    constraint clientes_sustituido_check check (sustituido_por is null or estado = 'baja'),
    constraint clientes_despublicar_check check (web_estado <> 'despublicar' or web_despublicar_desde is not null),
    constraint clientes_despublicada_check check (web_estado <> 'despublicada' or web_despublicada_at is not null)
);

create unique index clientes_stripe_customer on public.clientes (stripe_customer_id) where stripe_customer_id is not null;
create unique index clientes_stripe_sesion on public.clientes (stripe_checkout_session_id)
    where stripe_checkout_session_id is not null;
create index idx_clientes_subscription on public.clientes (stripe_subscription_id) where stripe_subscription_id is not null;
create index idx_clientes_lead on public.clientes (lead_key) where lead_key is not null;
create index idx_clientes_estado on public.clientes (livemode, estado);
create index idx_clientes_pendientes on public.clientes (livemode) where asignacion = 'pendiente';
create index idx_clientes_despublicar on public.clientes (livemode) where web_estado = 'despublicar';

-- Cada intento de cobro: pagado o fallido. Un pago de Stripe se reconoce por
-- su factura (`in_…`; los fallidos, factura + intento) o por su sesión de
-- Checkout (`cs_…`, pago único sin factura).
create table public.cobros (
    id                          bigint generated always as identity primary key,
    cliente_id                  bigint not null references public.clientes (id),
    livemode                    boolean not null default true,
    origen                      text not null default 'stripe'
        constraint cobros_origen_check check (origen in ('stripe', 'manual')),
    estado                      text not null
        constraint cobros_estado_check check (estado in ('pagado', 'fallido')),
    stripe_invoice_id           text,
    stripe_checkout_session_id  text,
    intento                     integer
        constraint cobros_intento_check check (intento is null or intento >= 1),
    concepto                    text not null,
    -- € IVA incluido.
    importe                     numeric(10, 2) not null
        constraint cobros_importe_check check (importe > 0),
    fecha                       timestamptz not null,
    motivo_fallo                text,
    factura_id                  bigint,
    creado_at                   timestamptz not null default now(),
    constraint cobros_factura_check check (factura_id is null or estado = 'pagado')
);

create unique index cobros_factura_pagada on public.cobros (stripe_invoice_id)
    where estado = 'pagado' and stripe_invoice_id is not null;
create unique index cobros_factura_fallida on public.cobros (stripe_invoice_id, intento)
    where estado = 'fallido' and stripe_invoice_id is not null;
create unique index cobros_sesion on public.cobros (stripe_checkout_session_id)
    where stripe_checkout_session_id is not null;
create index idx_cobros_cliente on public.cobros (cliente_id, fecha desc);
create index idx_cobros_fecha on public.cobros (livemode, fecha desc);
create index idx_cobros_sin_factura on public.cobros (livemode, fecha) where estado = 'pagado' and factura_id is null;

-- Último número emitido FUERA de la app, por año y modo.
create table public.facturas_serie (
    anio          integer not null constraint facturas_serie_anio_check check (anio between 2000 and 2100),
    livemode      boolean not null default true,
    ultimo_fuera  integer not null default 0 constraint facturas_serie_ultimo_check check (ultimo_fuera >= 0),
    primary key (anio, livemode)
);

insert into public.facturas_serie (anio, livemode, ultimo_fuera) values (2026, true, 61), (2026, false, 61);

create table public.facturas (
    id          bigint generated always as identity primary key,
    livemode    boolean not null default true,
    anio        integer not null,
    numero      integer not null constraint facturas_numero_check check (numero >= 1),
    codigo      text generated always as (anio::text || '-' || numero::text) stored,
    fecha       date not null,
    cobro_id    bigint not null references public.cobros (id),
    cliente_id  bigint not null references public.clientes (id),
    total       numeric(10, 2) not null constraint facturas_total_check check (total > 0),
    base        numeric(10, 2) not null,
    iva         numeric(10, 2) not null,
    creado_at   timestamptz not null default now(),
    constraint facturas_anio_fecha_check check (anio = extract(year from fecha)::integer),
    constraint facturas_base_check check (base = round(total / 1.21, 2)),
    constraint facturas_iva_check check (iva = total - base),
    constraint facturas_numero_unico unique (livemode, anio, numero),
    constraint facturas_cobro_unico unique (cobro_id)
);

create index idx_facturas_cliente on public.facturas (cliente_id);
create index idx_facturas_fecha on public.facturas (livemode, fecha desc);

alter table public.cobros
    add constraint cobros_factura_fk foreign key (factura_id) references public.facturas (id);

-- Registro de todo lo que manda Stripe. Clave: `evt_…` (idempotencia).
create table public.stripe_eventos (
    id            text primary key constraint stripe_eventos_id_check check (id ~ '^evt_[A-Za-z0-9_]{1,250}$'),
    tipo          text not null,
    livemode      boolean not null,
    creado_stripe timestamptz,
    recibido_at   timestamptz not null default now(),
    procesado_at  timestamptz,
    resultado     text
        constraint stripe_eventos_resultado_check check (resultado is null or resultado in ('ok', 'error', 'ignorado')),
    error         text,
    -- Veces que Stripe lo ha vuelto a mandar después del primero.
    repeticiones  integer not null default 0,
    payload       jsonb not null
);

create index idx_stripe_eventos_recibido on public.stripe_eventos (livemode, recibido_at desc);
create index idx_stripe_eventos_error on public.stripe_eventos (livemode, recibido_at desc) where resultado = 'error';

-- Historial del cliente. Solo se inserta.
create table public.cliente_eventos (
    id               bigint generated always as identity primary key,
    cliente_id       bigint not null references public.clientes (id),
    tipo             text not null
        constraint cliente_eventos_tipo_check check (tipo in (
            'alta', 'cobro', 'fallo', 'cancelacion', 'reactivacion', 'baja', 'plan',
            'vinculacion', 'desvinculacion', 'ticket', 'notas', 'web', 'factura', 'datos')),
    texto            text not null,
    importe          numeric(10, 2),
    origen           text not null
        constraint cliente_eventos_origen_check check (origen in ('stripe', 'ysst', 'sistema')),
    stripe_evento_id text,
    fecha            timestamptz not null default now()
);

create index idx_cliente_eventos_cliente on public.cliente_eventos (cliente_id, fecha desc);
create index idx_cliente_eventos_fecha on public.cliente_eventos (fecha desc);

create trigger trg_cliente_eventos_inmutable
    before update or delete on public.cliente_eventos
    for each row execute function public.prohibir_cambio();
create trigger trg_facturas_inmutable
    before update or delete on public.facturas
    for each row execute function public.prohibir_cambio();
create trigger trg_facturas_sin_truncate
    before truncate on public.facturas
    for each statement execute function public.prohibir_cambio();

-- ───────────────────────── Vista ─────────────────────────

create view public.clientes_resumen with (security_invoker = true) as
 select c.*,
        coalesce(k.total_cobrado, 0)::numeric(10, 2) as total_cobrado,
        coalesce(k.meses_pagados, 0)::integer       as meses_pagados,
        coalesce(k.facturas_pendientes, 0)::integer as facturas_pendientes,
        k.ultimo_cobro_at
   from public.clientes c
   left join lateral (
        select sum(b.importe) filter (where b.estado = 'pagado') as total_cobrado,
               count(distinct date_trunc('month', b.fecha at time zone 'Europe/Madrid'))
                   filter (where b.estado = 'pagado') as meses_pagados,
               count(*) filter (where b.estado = 'pagado' and b.factura_id is null) as facturas_pendientes,
               max(b.fecha) filter (where b.estado = 'pagado') as ultimo_cobro_at
          from public.cobros b
         where b.cliente_id = c.id
   ) k on true;

-- ───────────────────────── Facturas ─────────────────────────

-- Siguiente número libre de la serie: el mayor entre el último emitido fuera
-- de la app y el último emitido aquí, más uno.
create function public.siguiente_numero_factura(p_anio integer, p_livemode boolean default true) returns integer
    language sql stable
    set search_path = ''
as $$
    select greatest(
        coalesce((select s.ultimo_fuera from public.facturas_serie s
                   where s.anio = p_anio and s.livemode = p_livemode), 0),
        coalesce((select max(f.numero) from public.facturas f
                   where f.anio = p_anio and f.livemode = p_livemode), 0)) + 1;
$$;

-- Emite la factura de un cobro pagado con el número que Ysst ha escrito
-- («2026-62»). Solo acepta el siguiente de la serie: ni repetir ni saltar.
-- Bloquea la serie de ese año (dos emisiones a la vez esperan en fila).
create function public.emitir_factura(p_cobro_id bigint, p_numero text, p_fecha date) returns public.facturas
    language plpgsql
    set search_path = ''
as $$
declare
    b          public.cobros;
    f          public.facturas;
    v_anio     integer;
    v_num      integer;
    v_sig      integer;
    v_ultima   date;
    v_base     numeric(10, 2);
begin
    if p_numero is null or btrim(p_numero) !~ '^\d{4}-\d{1,6}$' then
        raise exception using errcode = 'CL004',
            message = format('El número de factura debe tener la forma AAAA-N (por ejemplo, 2026-62), no «%s».',
                             coalesce(p_numero, ''));
    end if;
    if p_fecha is null then
        raise exception using errcode = 'CL004', message = 'Falta la fecha de la factura.';
    end if;
    v_anio := split_part(btrim(p_numero), '-', 1)::integer;
    v_num  := split_part(btrim(p_numero), '-', 2)::integer;
    if v_anio <> extract(year from p_fecha)::integer then
        raise exception using errcode = 'CL004',
            message = format('La factura %s no puede llevar fecha de %s.', btrim(p_numero), extract(year from p_fecha));
    end if;

    select * into b from public.cobros where id = p_cobro_id for update;
    if not found then
        raise exception using errcode = 'CL001', message = 'El cobro no existe.';
    end if;
    if b.estado <> 'pagado' then
        raise exception using errcode = 'CL003', message = 'Un cobro fallido no se factura.';
    end if;
    if b.factura_id is not null then
        raise exception using errcode = 'CL003', message = 'Este cobro ya tiene factura.';
    end if;

    -- Bloqueo de la serie (la crea si es el primer número de un año nuevo).
    insert into public.facturas_serie (anio, livemode) values (v_anio, b.livemode) on conflict do nothing;
    perform 1 from public.facturas_serie s where s.anio = v_anio and s.livemode = b.livemode for update;

    v_sig := public.siguiente_numero_factura(v_anio, b.livemode);
    if v_num < v_sig then
        raise exception using errcode = 'CL002',
            message = format('La factura %s-%s ya está emitida. La siguiente es la %s-%s.', v_anio, v_num, v_anio, v_sig);
    elsif v_num > v_sig then
        raise exception using errcode = 'CL002',
            message = format('No se puede saltar números: la siguiente es la %s-%s, no la %s-%s.', v_anio, v_sig, v_anio, v_num);
    end if;

    select max(x.fecha) into v_ultima from public.facturas x where x.anio = v_anio and x.livemode = b.livemode;
    if v_ultima is not null and p_fecha < v_ultima then
        raise exception using errcode = 'CL004',
            message = format('La fecha no puede ser anterior a la de la última factura (%s).', to_char(v_ultima, 'DD/MM/YYYY'));
    end if;

    v_base := round(b.importe / 1.21, 2);
    insert into public.facturas (livemode, anio, numero, fecha, cobro_id, cliente_id, total, base, iva)
    values (b.livemode, v_anio, v_num, p_fecha, b.id, b.cliente_id, b.importe, v_base, b.importe - v_base)
    returning * into f;

    update public.cobros set factura_id = f.id where id = b.id;
    insert into public.cliente_eventos (cliente_id, tipo, texto, importe, origen)
    values (b.cliente_id, 'factura', format('Factura %s emitida', f.codigo), f.total, 'ysst');
    return f;
end;
$$;

-- ───────────────────────── Ticket a «Cliente» ─────────────────────────

-- El lead de un cliente pasa su ticket a «Cliente» (actor «sistema»):
--   · abierto Sin web → `cerrar_ticket_sin_web(…, 'cliente', …)`;
--   · abierto Con web → `mover_ticket_libre(…, 'cliente', 'sistema', …)`;
--   · sin ticket abierto → `crear_ticket_sin_web` + cerrar como «Cliente»
--     (salvo que ya tenga un ticket en «Cliente»: entonces no hace nada).
-- Devuelve lo que ha hecho, para el historial del cliente. Los errores de las
-- funciones de tickets (lead «no llamar»…) se propagan: quien la llama lo hace
-- dentro de un SAVEPOINT y, si falla, lo anota y sigue.
create function public.clientes_ticket_a_cliente(
    p_lead_key text, p_nota text default null, p_cuota numeric default null
) returns text
    language plpgsql
    set search_path = ''
as $$
declare
    t public.tickets;
    v_nota text := coalesce(nullif(btrim(coalesce(p_nota, '')), ''), 'Pago recibido en Stripe.');
begin
    if not exists (select 1 from public.leads l where l.lead_key = p_lead_key) then
        raise exception using errcode = 'CL001', message = 'El lead no existe.';
    end if;

    select * into t from public.tickets k where k.lead_key = p_lead_key and k.abierto for update;
    if found then
        if t.pipeline = 'sin_web' then
            perform public.cerrar_ticket_sin_web(
                t.id, t.version, 'cliente',
                p_nota := v_nota, p_cuota := p_cuota,
                p_inicio := (now() at time zone 'Europe/Madrid')::date, p_actor := 'sistema');
            return format('Ticket #%s (sin web) cerrado como «Cliente».', t.id);
        end if;
        perform public.mover_ticket_libre(t.id, 'cliente', 'sistema', t.version, v_nota);
        return format('Ticket #%s (con web) movido a «Cliente».', t.id);
    end if;

    if exists (select 1 from public.tickets k where k.lead_key = p_lead_key and k.etapa = 'cliente') then
        return 'El lead ya tenía su ticket en «Cliente».';
    end if;

    t := public.crear_ticket_sin_web(p_lead_key, 'sistema');
    perform public.cerrar_ticket_sin_web(
        t.id, t.version, 'cliente',
        p_nota := v_nota, p_cuota := p_cuota,
        p_inicio := (now() at time zone 'Europe/Madrid')::date, p_actor := 'sistema');
    return format('Ticket #%s creado y cerrado como «Cliente».', t.id);
end;
$$;

-- ───────────────────────── Seguridad ─────────────────────────

alter table public.clientes        enable row level security;
alter table public.cobros          enable row level security;
alter table public.facturas        enable row level security;
alter table public.facturas_serie  enable row level security;
alter table public.stripe_eventos  enable row level security;
alter table public.cliente_eventos enable row level security;

revoke all on public.clientes, public.cobros, public.facturas, public.facturas_serie,
              public.stripe_eventos, public.cliente_eventos, public.clientes_resumen
    from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

revoke execute on function
    public.siguiente_numero_factura(integer, boolean),
    public.emitir_factura(bigint, text, date),
    public.clientes_ticket_a_cliente(text, text, numeric)
    from public, anon, authenticated;
