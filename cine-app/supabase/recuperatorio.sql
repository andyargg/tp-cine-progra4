create type public.estado_propuesta as enum ('pendiente', 'aceptada', 'rechazada');

create table public.propuestas_peliculas (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  titulo text not null check (length(trim(titulo)) between 1 and 150),
  descripcion text not null check (length(trim(descripcion)) between 1 and 1000),
  motivo text not null check (length(trim(motivo)) between 1 and 1000),
  estado public.estado_propuesta not null default 'pendiente',
  pelicula_id uuid references public.peliculas (id) on delete set null,
  created_at timestamptz not null default now(),
  resuelta_at timestamptz
);

create unique index propuestas_una_pendiente_por_usuario
  on public.propuestas_peliculas (usuario_id)
  where estado = 'pendiente';

create unique index propuestas_pelicula_unica
  on public.propuestas_peliculas (pelicula_id)
  where pelicula_id is not null;

alter table public.propuestas_peliculas enable row level security;

create policy "propuestas_select_propio" on public.propuestas_peliculas for select
  using (usuario_id = auth.uid());

create policy "propuestas_select_admin" on public.propuestas_peliculas for select
  using (public.es_admin());

create or replace function public.proponer_pelicula(p_titulo text, p_descripcion text, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario_id uuid := auth.uid();
  v_id uuid;
begin
  if v_usuario_id is null then
    raise exception 'Iniciá sesión para proponer una película.';
  end if;

  if coalesce(length(trim(p_titulo)), 0) = 0
     or coalesce(length(trim(p_descripcion)), 0) = 0
     or coalesce(length(trim(p_motivo)), 0) = 0 then
    raise exception 'Completá el título, la descripción y el motivo.';
  end if;

  if length(trim(p_titulo)) > 150 or length(trim(p_descripcion)) > 1000 or length(trim(p_motivo)) > 1000 then
    raise exception 'El texto de la propuesta es demasiado largo.';
  end if;

  if exists (
    select 1 from public.peliculas
    where activa and lower(trim(nombre)) = lower(trim(p_titulo))
  ) then
    raise exception 'Esa película ya está en nuestra cartelera.';
  end if;

  if exists (
    select 1 from public.propuestas_peliculas
    where usuario_id = v_usuario_id and estado = 'pendiente'
  ) then
    raise exception 'Ya tenés una propuesta pendiente. Esperá a que la revisemos para enviar otra.';
  end if;

  begin
    insert into public.propuestas_peliculas (usuario_id, titulo, descripcion, motivo)
    values (v_usuario_id, trim(p_titulo), trim(p_descripcion), trim(p_motivo))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Ya tenés una propuesta pendiente. Esperá a que la revisemos para enviar otra.';
  end;

  return v_id;
end;
$$;

grant execute on function public.proponer_pelicula(text, text, text) to authenticated;

create or replace function public.rechazar_propuesta(p_propuesta_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.tiene_permiso('propuestas') then
    raise exception 'No autorizado.';
  end if;

  update public.propuestas_peliculas
  set estado = 'rechazada', resuelta_at = now()
  where id = p_propuesta_id and estado = 'pendiente';

  if not found then
    raise exception 'La propuesta ya fue resuelta o no existe.';
  end if;

  insert into public.logs_actividad (usuario_id, accion, detalle)
  values (auth.uid(), 'propuesta_rechazada', jsonb_build_object('propuesta_id', p_propuesta_id));
end;
$$;

grant execute on function public.rechazar_propuesta(uuid) to authenticated;

create or replace function public.aceptar_propuesta(p_propuesta_id uuid, p_pelicula_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.tiene_permiso('propuestas') then
    raise exception 'No autorizado.';
  end if;

  if not exists (select 1 from public.peliculas where id = p_pelicula_id) then
    raise exception 'La película creada no existe.';
  end if;

  if exists (select 1 from public.propuestas_peliculas where pelicula_id = p_pelicula_id) then
    raise exception 'Esa película ya está asociada a otra propuesta.';
  end if;

  update public.propuestas_peliculas
  set estado = 'aceptada', pelicula_id = p_pelicula_id, resuelta_at = now()
  where id = p_propuesta_id and estado = 'pendiente';

  if not found then
    raise exception 'La propuesta ya fue resuelta o no existe.';
  end if;

  insert into public.logs_actividad (usuario_id, accion, detalle)
  values (auth.uid(), 'propuesta_aceptada', jsonb_build_object('propuesta_id', p_propuesta_id, 'pelicula_id', p_pelicula_id));
end;
$$;

grant execute on function public.aceptar_propuesta(uuid, uuid) to authenticated;

create table public.notificaciones (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  titulo text not null,
  mensaje text not null,
  url text,
  leida boolean not null default false,
  created_at timestamptz not null default now()
);

create index on public.notificaciones (usuario_id, created_at desc);

alter table public.notificaciones enable row level security;

create policy "notificaciones_select_propio" on public.notificaciones for select
  using (usuario_id = auth.uid());

create or replace function public.marcar_notificaciones_leidas()
returns void
language sql
security definer
set search_path = public
as $$
  update public.notificaciones set leida = true where usuario_id = auth.uid() and not leida;
$$;

grant execute on function public.marcar_notificaciones_leidas() to authenticated;

create table public.push_suscripciones (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create index on public.push_suscripciones (usuario_id);

alter table public.push_suscripciones enable row level security;

create policy "push_suscripciones_select_propio" on public.push_suscripciones for select
  using (usuario_id = auth.uid());

create policy "push_suscripciones_delete_propio" on public.push_suscripciones for delete
  using (usuario_id = auth.uid());

create or replace function public.guardar_suscripcion_push(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Iniciá sesión para activar las notificaciones.';
  end if;

  if coalesce(p_endpoint, '') = '' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'La suscripción del navegador es inválida.';
  end if;

  insert into public.push_suscripciones (usuario_id, endpoint, p256dh, auth)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set usuario_id = excluded.usuario_id, p256dh = excluded.p256dh, auth = excluded.auth;
end;
$$;

grant execute on function public.guardar_suscripcion_push(text, text, text) to authenticated;

alter table public.funciones
  add column cancelada boolean not null default false,
  add column cancelada_at timestamptz,
  add column motivo_cancelacion text;

alter table public.funciones drop constraint funciones_sin_solapamiento;
alter table public.funciones
  add constraint funciones_sin_solapamiento
  exclude using gist (sala_id with =, tstzrange(inicio, fin, '[)') with &&)
  where (not cancelada);

alter table public.compras
  add column cancelada_por_cine boolean not null default false;

create or replace function public.funciones_proteger_cancelacion()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(current_setting('cine.cancelacion_autorizada', true), '') = 'si' then
    return new;
  end if;

  if old.cancelada then
    raise exception 'Una función cancelada no se puede modificar.';
  end if;

  if new.cancelada or new.cancelada_at is not null or new.motivo_cancelacion is not null then
    raise exception 'Para cancelar una función usá la opción Cancelar del panel de funciones.';
  end if;

  return new;
end;
$$;

create trigger trg_funciones_proteger_cancelacion
before update on public.funciones
for each row execute function public.funciones_proteger_cancelacion();

create or replace function public.entradas_verificar_funcion_activa()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform 1 from public.funciones
  where id = new.funcion_id and not cancelada
  for share;

  if not found then
    raise exception 'Esta función fue cancelada por el cine.';
  end if;

  return new;
end;
$$;

create trigger trg_entradas_verificar_funcion_activa
before insert on public.entradas
for each row execute function public.entradas_verificar_funcion_activa();

create or replace function public.cancelar_funcion(p_funcion_id uuid, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_funcion record;
  v_compra public.compras%rowtype;
  v_puntos_a_anular integer;
  v_acreditadas integer := 0;
  v_monto_acreditado numeric(10, 2) := 0;
  v_anonimas integer := 0;
  v_monto_anonimas numeric(10, 2) := 0;
  v_espera record;
begin
  if not public.tiene_permiso('funciones') then
    raise exception 'No autorizado.';
  end if;

  if coalesce(length(trim(p_motivo)), 0) = 0 then
    raise exception 'Indicá el motivo de la cancelación.';
  end if;

  select f.id, f.pelicula_id, f.inicio, f.fin, f.cancelada, p.nombre as pelicula_nombre
    into v_funcion
  from public.funciones f
  join public.peliculas p on p.id = f.pelicula_id
  where f.id = p_funcion_id
  for update of f;

  if v_funcion.id is null then
    raise exception 'Función no encontrada.';
  end if;

  if v_funcion.cancelada then
    raise exception 'Esta función ya fue cancelada.';
  end if;

  if v_funcion.fin <= now() then
    raise exception 'No se puede cancelar una función que ya terminó.';
  end if;

  perform set_config('cine.cancelacion_autorizada', 'si', true);

  update public.funciones
  set cancelada = true, publicada = false, cancelada_at = now(), motivo_cancelacion = trim(p_motivo)
  where id = p_funcion_id;

  perform set_config('cine.cancelacion_autorizada', '', true);

  for v_compra in
    select c.* from public.compras c
    where c.estado = 'confirmada'
      and exists (select 1 from public.entradas e where e.compra_id = c.id and e.funcion_id = p_funcion_id)
    for update of c
  loop
    update public.compras set estado = 'cancelada', cancelada_por_cine = true where id = v_compra.id;
    update public.entradas set estado = 'cancelada' where compra_id = v_compra.id;

    if v_compra.usuario_id is null then
      v_anonimas := v_anonimas + 1;
      v_monto_anonimas := v_monto_anonimas + v_compra.total;
      continue;
    end if;

    update public.usuarios
    set credito_disponible = credito_disponible + v_compra.total
    where id = v_compra.usuario_id;

    insert into public.movimientos_credito (usuario_id, tipo, monto, compra_origen_id)
    values (v_compra.usuario_id, 'generado', v_compra.total, v_compra.id);

    select coalesce(sum(puntos), 0) into v_puntos_a_anular
    from public.movimientos_puntos
    where compra_id = v_compra.id and tipo = 'acumulacion';

    if v_puntos_a_anular > 0 then
      update public.usuarios
      set puntos_acumulados = greatest(puntos_acumulados - v_puntos_a_anular, 0)
      where id = v_compra.usuario_id;

      insert into public.movimientos_puntos (usuario_id, tipo, puntos, compra_id)
      values (v_compra.usuario_id, 'anulacion', -v_puntos_a_anular, v_compra.id);
    end if;

    insert into public.notificaciones (usuario_id, titulo, mensaje, url)
    values (
      v_compra.usuario_id,
      'Función cancelada',
      format(
        'La función de "%s" del %s fue cancelada (%s). Te acreditamos $%s en tu cuenta: podés usarlos para reubicarte en otra función de la misma película.',
        v_funcion.pelicula_nombre,
        to_char(v_funcion.inicio at time zone 'America/Argentina/Buenos_Aires', 'DD/MM HH24:MI'),
        trim(p_motivo),
        v_compra.total
      ),
      '/peliculas/' || v_funcion.pelicula_id || '?reubicar=1'
    );

    v_acreditadas := v_acreditadas + 1;
    v_monto_acreditado := v_monto_acreditado + v_compra.total;
  end loop;

  delete from public.butacas_reservadas_temp where funcion_id = p_funcion_id;

  for v_espera in
    select * from public.lista_espera
    where funcion_id = p_funcion_id and estado in ('esperando', 'notificado')
    for update
  loop
    update public.lista_espera set estado = 'funcion_cancelada' where id = v_espera.id;

    insert into public.notificaciones (usuario_id, titulo, mensaje, url)
    values (
      v_espera.usuario_id,
      'Función cancelada',
      format(
        'La función de "%s" del %s fue cancelada (%s), así que te sacamos de la lista de espera. Podés elegir otra función de la misma película.',
        v_funcion.pelicula_nombre,
        to_char(v_funcion.inicio at time zone 'America/Argentina/Buenos_Aires', 'DD/MM HH24:MI'),
        trim(p_motivo)
      ),
      '/peliculas/' || v_funcion.pelicula_id
    );
  end loop;

  insert into public.logs_actividad (usuario_id, accion, detalle)
  values (
    auth.uid(),
    'funcion_cancelada',
    jsonb_build_object(
      'funcion_id', p_funcion_id,
      'motivo', trim(p_motivo),
      'compras_acreditadas', v_acreditadas,
      'monto_acreditado', v_monto_acreditado,
      'compras_anonimas', v_anonimas,
      'monto_anonimas', v_monto_anonimas
    )
  );

  return jsonb_build_object(
    'compras_acreditadas', v_acreditadas,
    'monto_acreditado', v_monto_acreditado,
    'compras_anonimas', v_anonimas,
    'monto_anonimas', v_monto_anonimas
  );
end;
$$;

grant execute on function public.cancelar_funcion(uuid, text) to authenticated;

create type public.estado_lista_espera as enum ('esperando', 'notificado', 'compro', 'vencido', 'baja', 'funcion_cancelada');

create table public.lista_espera (
  id uuid primary key default gen_random_uuid(),
  funcion_id uuid not null references public.funciones (id) on delete cascade,
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  estado public.estado_lista_espera not null default 'esperando',
  butaca_id uuid references public.butacas (id),
  notificado_at timestamptz,
  expira_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index lista_espera_activa_unica
  on public.lista_espera (funcion_id, usuario_id)
  where estado in ('esperando', 'notificado');

create index on public.lista_espera (funcion_id, estado, created_at);
create index on public.lista_espera (estado, expira_at);

alter table public.lista_espera enable row level security;

create policy "lista_espera_select_propio" on public.lista_espera for select
  using (usuario_id = auth.uid());

create or replace function public.funcion_agotada(p_funcion_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    (select count(*) from public.butacas b join public.funciones f on f.sala_id = b.sala_id where f.id = p_funcion_id)
    <=
    (select count(*) from public.entradas where funcion_id = p_funcion_id and estado <> 'cancelada')
    + (select count(*) from public.butacas_reservadas_temp t
       where t.funcion_id = p_funcion_id and t.expires_at > now()
         and not exists (
           select 1 from public.entradas e
           where e.funcion_id = t.funcion_id and e.butaca_id = t.butaca_id and e.estado <> 'cancelada'
         ));
$$;

create or replace function public.es_turno_espera_propio(p_session_id text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_session_id is null or p_session_id !~ '^espera-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;

  return exists (
    select 1 from public.lista_espera
    where id = substring(p_session_id from 8)::uuid
      and usuario_id = auth.uid()
      and estado = 'notificado'
      and expira_at > now()
  );
end;
$$;

create or replace function public.ofrecer_butaca(p_funcion_id uuid, p_butaca_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_funcion record;
  v_turno public.lista_espera%rowtype;
  v_expira timestamptz;
  v_butaca text;
begin
  select f.inicio, f.cancelada, f.publicada, p.nombre as pelicula_nombre
    into v_funcion
  from public.funciones f
  join public.peliculas p on p.id = f.pelicula_id
  where f.id = p_funcion_id;

  if v_funcion.inicio is null or v_funcion.cancelada or not v_funcion.publicada
     or v_funcion.inicio <= now() + interval '5 minutes' then
    return;
  end if;

  if exists (
    select 1 from public.entradas
    where funcion_id = p_funcion_id and butaca_id = p_butaca_id and estado <> 'cancelada'
  ) then
    return;
  end if;

  select * into v_turno
  from public.lista_espera
  where funcion_id = p_funcion_id and estado = 'esperando'
  order by created_at
  limit 1
  for update skip locked;

  if v_turno.id is null then
    return;
  end if;

  v_expira := least(now() + interval '15 minutes', v_funcion.inicio);

  insert into public.butacas_reservadas_temp (funcion_id, butaca_id, session_id, expires_at)
  values (p_funcion_id, p_butaca_id, 'espera-' || v_turno.id, v_expira)
  on conflict (funcion_id, butaca_id) do update
    set session_id = excluded.session_id, expires_at = excluded.expires_at
    where public.butacas_reservadas_temp.expires_at <= now()
       or public.butacas_reservadas_temp.session_id like 'espera-%';

  if not found then
    return;
  end if;

  update public.lista_espera
  set estado = 'notificado', butaca_id = p_butaca_id, notificado_at = now(), expira_at = v_expira
  where id = v_turno.id;

  select fila || columna into v_butaca from public.butacas where id = p_butaca_id;

  insert into public.notificaciones (usuario_id, titulo, mensaje, url)
  values (
    v_turno.usuario_id,
    'Se liberó una butaca',
    format(
      'Se liberó la butaca %s para "%s" del %s. Tenés hasta las %s para comprarla antes de que pase al siguiente de la lista.',
      v_butaca,
      v_funcion.pelicula_nombre,
      to_char(v_funcion.inicio at time zone 'America/Argentina/Buenos_Aires', 'DD/MM HH24:MI'),
      to_char(v_expira at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI')
    ),
    '/funciones/' || p_funcion_id || '/butacas'
  );
end;
$$;

create or replace function public.procesar_lista_espera(p_funcion_id uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_turno record;
begin
  for v_turno in
    select le.id, le.usuario_id, p.nombre as pelicula_nombre, f.inicio
    from public.lista_espera le
    join public.funciones f on f.id = le.funcion_id
    join public.peliculas p on p.id = f.pelicula_id
    where le.estado = 'esperando' and f.inicio <= now()
      and (p_funcion_id is null or le.funcion_id = p_funcion_id)
    order by le.id
    for update of le skip locked
  loop
    update public.lista_espera set estado = 'vencido' where id = v_turno.id;

    insert into public.notificaciones (usuario_id, titulo, mensaje, url)
    values (
      v_turno.usuario_id,
      'Lista de espera finalizada',
      format(
        'La función de "%s" del %s ya empezó y no se liberaron butacas. Te sacamos de la lista de espera.',
        v_turno.pelicula_nombre,
        to_char(v_turno.inicio at time zone 'America/Argentina/Buenos_Aires', 'DD/MM HH24:MI')
      ),
      null
    );
  end loop;

  for v_turno in
    select * from public.lista_espera
    where estado = 'notificado' and expira_at <= now()
      and (p_funcion_id is null or funcion_id = p_funcion_id)
    order by id
    for update skip locked
  loop
    update public.lista_espera set estado = 'vencido' where id = v_turno.id;

    delete from public.butacas_reservadas_temp
    where funcion_id = v_turno.funcion_id and butaca_id = v_turno.butaca_id and session_id = 'espera-' || v_turno.id;

    insert into public.notificaciones (usuario_id, titulo, mensaje, url)
    values (
      v_turno.usuario_id,
      'Se venció tu turno',
      'Pasó el tiempo para comprar y la butaca pasó al siguiente de la lista de espera.',
      null
    );

    perform public.ofrecer_butaca(v_turno.funcion_id, v_turno.butaca_id);
  end loop;
end;
$$;

revoke execute on function public.ofrecer_butaca(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.procesar_lista_espera(uuid) from public, anon, authenticated;

create or replace function public.entradas_liberada_ofrecer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.estado <> 'cancelada' and new.estado = 'cancelada' then
    perform public.ofrecer_butaca(new.funcion_id, new.butaca_id);
  end if;
  return new;
end;
$$;

create trigger trg_entradas_liberada_ofrecer
after update of estado on public.entradas
for each row execute function public.entradas_liberada_ofrecer();

create or replace function public.entradas_cerrar_turno_espera()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_turno public.lista_espera%rowtype;
begin
  for v_turno in
    select le.*
    from public.lista_espera le
    join public.compras c on c.id = new.compra_id
    where c.usuario_id is not null
      and le.usuario_id = c.usuario_id
      and le.funcion_id = new.funcion_id
      and le.estado in ('esperando', 'notificado')
    for update of le
  loop
    update public.lista_espera set estado = 'compro' where id = v_turno.id;

    if v_turno.estado = 'notificado' then
      delete from public.butacas_reservadas_temp
      where funcion_id = v_turno.funcion_id and butaca_id = v_turno.butaca_id and session_id = 'espera-' || v_turno.id;

      perform public.ofrecer_butaca(v_turno.funcion_id, v_turno.butaca_id);
    end if;
  end loop;

  return null;
end;
$$;

create constraint trigger trg_entradas_cerrar_turno_espera
after insert on public.entradas
deferrable initially deferred
for each row execute function public.entradas_cerrar_turno_espera();

create or replace function public.anotarse_lista_espera(p_funcion_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario_id uuid := auth.uid();
  v_funcion record;
  v_creado_at timestamptz;
begin
  if v_usuario_id is null then
    raise exception 'Iniciá sesión para anotarte en la lista de espera.';
  end if;

  perform public.procesar_lista_espera(p_funcion_id);

  select id, inicio, publicada, cancelada into v_funcion
  from public.funciones where id = p_funcion_id;

  if v_funcion.id is null or v_funcion.cancelada or not v_funcion.publicada or v_funcion.inicio <= now() then
    raise exception 'Esta función ya no está disponible.';
  end if;

  if not public.funcion_agotada(p_funcion_id) then
    raise exception 'Todavía hay butacas disponibles para esta función.';
  end if;

  if exists (
    select 1 from public.lista_espera
    where funcion_id = p_funcion_id and usuario_id = v_usuario_id and estado in ('esperando', 'notificado')
  ) then
    raise exception 'Ya estás anotado en la lista de espera de esta función.';
  end if;

  if exists (
    select 1 from public.entradas e
    join public.compras c on c.id = e.compra_id
    where e.funcion_id = p_funcion_id and e.estado <> 'cancelada' and c.usuario_id = v_usuario_id
  ) then
    raise exception 'Ya tenés entradas para esta función.';
  end if;

  begin
    insert into public.lista_espera (funcion_id, usuario_id)
    values (p_funcion_id, v_usuario_id)
    returning created_at into v_creado_at;
  exception when unique_violation then
    raise exception 'Ya estás anotado en la lista de espera de esta función.';
  end;

  return (
    select count(*) from public.lista_espera
    where funcion_id = p_funcion_id and estado = 'esperando' and created_at <= v_creado_at
  );
end;
$$;

grant execute on function public.anotarse_lista_espera(uuid) to authenticated;

create or replace function public.salir_lista_espera(p_lista_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_turno public.lista_espera%rowtype;
begin
  select * into v_turno from public.lista_espera
  where id = p_lista_id and usuario_id = auth.uid() and estado in ('esperando', 'notificado')
  for update;

  if v_turno.id is null then
    raise exception 'No estás anotado en esa lista de espera.';
  end if;

  update public.lista_espera set estado = 'baja' where id = v_turno.id;

  if v_turno.estado = 'notificado' then
    delete from public.butacas_reservadas_temp
    where funcion_id = v_turno.funcion_id and butaca_id = v_turno.butaca_id and session_id = 'espera-' || v_turno.id;

    perform public.ofrecer_butaca(v_turno.funcion_id, v_turno.butaca_id);
  end if;
end;
$$;

grant execute on function public.salir_lista_espera(uuid) to authenticated;

create or replace function public.estado_lista_espera(p_funcion_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_turno public.lista_espera%rowtype;
  v_posicion integer;
  v_tiene_entrada boolean := false;
begin
  perform public.procesar_lista_espera(p_funcion_id);

  if auth.uid() is not null then
    select exists (
      select 1 from public.entradas e
      join public.compras c on c.id = e.compra_id
      where e.funcion_id = p_funcion_id and e.estado <> 'cancelada' and c.usuario_id = auth.uid()
    ) into v_tiene_entrada;
  end if;

  if auth.uid() is not null then
    select * into v_turno from public.lista_espera
    where funcion_id = p_funcion_id and usuario_id = auth.uid() and estado in ('esperando', 'notificado');
  end if;

  if v_turno.estado = 'esperando' then
    select count(*) into v_posicion from public.lista_espera
    where funcion_id = p_funcion_id and estado = 'esperando' and created_at <= v_turno.created_at;
  end if;

  return jsonb_build_object(
    'agotada', public.funcion_agotada(p_funcion_id),
    'tiene_entrada', v_tiene_entrada,
    'lista_id', v_turno.id,
    'estado', v_turno.estado,
    'posicion', v_posicion,
    'butaca_id', v_turno.butaca_id,
    'expira_at', v_turno.expira_at
  );
end;
$$;

grant execute on function public.estado_lista_espera(uuid) to anon, authenticated;

create or replace function public.mis_listas_espera()
returns table (
  id uuid,
  funcion_id uuid,
  pelicula_nombre text,
  inicio timestamptz,
  estado public.estado_lista_espera,
  posicion integer,
  butaca text,
  expira_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  select
    le.id,
    le.funcion_id,
    p.nombre,
    f.inicio,
    le.estado,
    case when le.estado = 'esperando' then (
      select count(*)::integer from public.lista_espera x
      where x.funcion_id = le.funcion_id and x.estado = 'esperando' and x.created_at <= le.created_at
    ) end,
    b.fila || b.columna,
    le.expira_at
  from public.lista_espera le
  join public.funciones f on f.id = le.funcion_id
  join public.peliculas p on p.id = f.pelicula_id
  left join public.butacas b on b.id = le.butaca_id
  where le.usuario_id = auth.uid() and le.estado in ('esperando', 'notificado')
  order by f.inicio;
end;
$$;

grant execute on function public.mis_listas_espera() to authenticated;

create or replace function public.lista_espera_por_funcion()
returns table (funcion_id uuid, en_espera integer)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.tiene_permiso('funciones') then
    raise exception 'No autorizado.';
  end if;

  return query
  select le.funcion_id, count(*)::integer
  from public.lista_espera le
  where le.estado in ('esperando', 'notificado')
  group by le.funcion_id;
end;
$$;

grant execute on function public.lista_espera_por_funcion() to authenticated;

create or replace function public.reservar_butaca(p_funcion_id uuid, p_butaca_id uuid, p_session_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.procesar_lista_espera(p_funcion_id);

  if p_session_id is null or length(p_session_id) < 10 or p_session_id like 'espera-%' then
    raise exception 'Sesión de compra inválida.';
  end if;

  if not exists (
    select 1 from public.funciones f
    join public.butacas b on b.sala_id = f.sala_id
    where f.id = p_funcion_id and b.id = p_butaca_id and f.publicada and f.inicio > now()
  ) then
    raise exception 'La función ya no está disponible para la venta.';
  end if;

  if exists (
    select 1 from public.funciones f
    join public.peliculas p on p.id = f.pelicula_id
    where f.id = p_funcion_id
      and p.estreno_fecha is not null
      and now() < p.estreno_fecha::timestamptz
      and (p.preventa_apertura is null or now() < p.preventa_apertura)
  ) then
    raise exception 'La venta de esta película todavía no está habilitada.';
  end if;

  if exists (
    select 1 from public.entradas
    where funcion_id = p_funcion_id and butaca_id = p_butaca_id and estado <> 'cancelada'
  ) then
    raise exception 'Esta butaca ya fue vendida.';
  end if;

  if exists (
    select 1 from public.butacas_reservadas_temp
    where funcion_id = p_funcion_id and butaca_id = p_butaca_id
      and expires_at > now() and public.es_turno_espera_propio(session_id)
  ) then
    return;
  end if;

  delete from public.butacas_reservadas_temp
  where funcion_id = p_funcion_id and butaca_id = p_butaca_id and expires_at <= now();

  insert into public.butacas_reservadas_temp (funcion_id, butaca_id, session_id, expires_at)
  values (p_funcion_id, p_butaca_id, p_session_id, now() + interval '5 minutes')
  on conflict (funcion_id, butaca_id) do update
    set expires_at = excluded.expires_at
    where public.butacas_reservadas_temp.session_id = excluded.session_id;

  if not found then
    raise exception 'Otra persona está eligiendo esta butaca en este momento.';
  end if;
end;
$$;

grant execute on function public.reservar_butaca(uuid, uuid, text) to anon, authenticated;

create or replace function public.confirmar_compra(
  p_funcion_id uuid,
  p_butaca_ids uuid[],
  p_session_id text,
  p_usar_cupon_bienvenida boolean default false,
  p_items_candy jsonb default '[]'::jsonb,
  p_codigo_cupon text default null,
  p_usar_credito boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario_id uuid := auth.uid();
  v_funcion record;
  v_precio_entrada numeric(10, 2);
  v_recargo_vip integer;
  v_fecha_nacimiento date;
  v_cupon_usado boolean := true;
  v_credito_disponible numeric(10, 2) := 0;
  v_credito_usado numeric(10, 2) := 0;
  v_descuento_pct integer;
  v_subtotal_entradas numeric(10, 2) := 0;
  v_total numeric(10, 2);
  v_compra_id uuid;
  v_butaca record;
  v_precio_butaca numeric(10, 2);
  v_item jsonb;
  v_producto_id uuid;
  v_combo_id uuid;
  v_cantidad integer;
  v_precio_unitario numeric(10, 2);
  v_cupon_id uuid;
  v_cupon_edad_minima integer;
  v_puntos_ganados integer;
begin
  perform public.procesar_lista_espera(p_funcion_id);

  if p_session_id is null or length(p_session_id) < 10 or p_session_id like 'espera-%' then
    raise exception 'Sesión de compra inválida.';
  end if;

  if p_butaca_ids is null or coalesce(array_length(p_butaca_ids, 1), 0) = 0 then
    raise exception 'Seleccioná al menos una butaca.';
  end if;

  if array_length(p_butaca_ids, 1) <> (select count(distinct x) from unnest(p_butaca_ids) as x) then
    raise exception 'Hay butacas repetidas en la selección.';
  end if;

  if p_usar_cupon_bienvenida and p_codigo_cupon is not null then
    raise exception 'No se pueden combinar el cupón de bienvenida con otro cupón.';
  end if;

  select f.id, f.sala_id, f.inicio, f.publicada, f.precio_base,
         p.restriccion_edad, p.preventa_apertura, p.preventa_precio, p.estreno_fecha
    into v_funcion
  from public.funciones f
  join public.peliculas p on p.id = f.pelicula_id
  where f.id = p_funcion_id;

  if v_funcion.id is null then
    raise exception 'Función no encontrada.';
  end if;

  if not v_funcion.publicada or v_funcion.inicio <= now() then
    raise exception 'Esta función ya no está disponible para la venta.';
  end if;

  if v_funcion.estreno_fecha is not null
     and now() < v_funcion.estreno_fecha::timestamptz
     and (v_funcion.preventa_apertura is null or now() < v_funcion.preventa_apertura) then
    raise exception 'La venta de esta película todavía no está habilitada.';
  end if;

  if v_funcion.restriccion_edad > 0 and v_usuario_id is null then
    raise exception 'Esta función tiene restricción de edad: iniciá sesión para comprar.';
  end if;

  if v_usuario_id is not null then
    select fecha_nacimiento, cupon_bienvenida_usado, credito_disponible
      into v_fecha_nacimiento, v_cupon_usado, v_credito_disponible
    from public.usuarios
    where id = v_usuario_id
    for update;

    if v_funcion.restriccion_edad > 0
       and extract(year from age(v_fecha_nacimiento)) < v_funcion.restriccion_edad then
      raise exception 'No cumplís la edad mínima para esta función.';
    end if;
  end if;

  if p_usar_cupon_bienvenida and (v_usuario_id is null or v_cupon_usado) then
    raise exception 'El cupón de bienvenida ya fue usado o requiere iniciar sesión.';
  end if;

  if p_usar_credito and v_usuario_id is null then
    raise exception 'Iniciá sesión para usar tu crédito.';
  end if;

  v_precio_entrada := v_funcion.precio_base;
  if v_funcion.preventa_apertura is not null
     and v_funcion.preventa_precio is not null
     and v_funcion.estreno_fecha is not null
     and now() >= v_funcion.preventa_apertura
     and now() < v_funcion.estreno_fecha::timestamptz then
    v_precio_entrada := v_funcion.preventa_precio;
  end if;

  select coalesce((valor::text)::integer, 0) into v_recargo_vip
  from public.configuracion where clave = 'recargo_vip_porcentaje';
  v_recargo_vip := coalesce(v_recargo_vip, 0);

  for v_butaca in
    select b.id, b.fila, b.columna, b.tipo, b.sala_id
    from public.butacas b
    where b.id = any(p_butaca_ids)
  loop
    if v_butaca.sala_id <> v_funcion.sala_id then
      raise exception 'La butaca % no pertenece a la sala de esta función.', v_butaca.fila || v_butaca.columna;
    end if;

    if exists (
      select 1 from public.entradas
      where funcion_id = p_funcion_id and butaca_id = v_butaca.id and estado <> 'cancelada'
    ) then
      raise exception 'La butaca % ya fue vendida. Elegí otra.', v_butaca.fila || v_butaca.columna;
    end if;

    if exists (
      select 1 from public.butacas_reservadas_temp
      where funcion_id = p_funcion_id and butaca_id = v_butaca.id
        and expires_at > now() and session_id is distinct from p_session_id
        and not public.es_turno_espera_propio(session_id)
    ) then
      raise exception 'La butaca % la está eligiendo otra persona.', v_butaca.fila || v_butaca.columna;
    end if;
  end loop;

  if (select count(*) from public.butacas where id = any(p_butaca_ids)) <> array_length(p_butaca_ids, 1) then
    raise exception 'Alguna de las butacas seleccionadas no existe.';
  end if;

  insert into public.compras (usuario_id, estado, total, qr_codigo, cupon_id)
  values (v_usuario_id, 'confirmada', 0, gen_random_uuid()::text, null)
  returning id into v_compra_id;

  for v_butaca in
    select b.id, b.tipo from public.butacas b where b.id = any(p_butaca_ids)
  loop
    v_precio_butaca := v_precio_entrada;
    if v_butaca.tipo = 'vip' then
      v_precio_butaca := round(v_precio_entrada * (100 + v_recargo_vip) / 100.0, 2);
    end if;

    begin
      insert into public.entradas (compra_id, funcion_id, butaca_id, precio, estado)
      values (v_compra_id, p_funcion_id, v_butaca.id, v_precio_butaca, 'vigente');
    exception when unique_violation then
      raise exception 'Una de las butacas se acaba de vender. Elegí otra.';
    end;

    v_subtotal_entradas := v_subtotal_entradas + v_precio_butaca;
  end loop;

  v_total := v_subtotal_entradas;

  if p_usar_cupon_bienvenida then
    select (valor::text)::integer into v_descuento_pct
    from public.configuracion
    where clave = 'cupon_bienvenida_porcentaje';

    v_total := round(v_total - (v_total * v_descuento_pct / 100.0), 2);
    update public.usuarios set cupon_bienvenida_usado = true where id = v_usuario_id;
  end if;

  if p_codigo_cupon is not null then
    if v_usuario_id is null then
      raise exception 'Iniciá sesión para usar un cupón.';
    end if;

    select id, porcentaje, edad_minima
      into v_cupon_id, v_descuento_pct, v_cupon_edad_minima
    from public.cupones
    where upper(codigo) = upper(trim(p_codigo_cupon))
      and activo = true
      and vigencia_desde <= now()
      and (vigencia_hasta is null or vigencia_hasta >= now());

    if v_cupon_id is null then
      raise exception 'Cupón inválido o vencido.';
    end if;

    if v_cupon_edad_minima is not null
       and (v_fecha_nacimiento is null or extract(year from age(v_fecha_nacimiento)) < v_cupon_edad_minima) then
      raise exception 'No cumplís la edad mínima para este cupón.';
    end if;

    if exists (
      select 1 from public.compras
      where usuario_id = v_usuario_id and cupon_id = v_cupon_id and estado <> 'cancelada'
    ) then
      raise exception 'Ya usaste este cupón.';
    end if;

    v_total := round(v_total - (v_total * v_descuento_pct / 100.0), 2);
    update public.compras set cupon_id = v_cupon_id where id = v_compra_id;
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_items_candy, '[]'::jsonb)) loop
    v_producto_id := nullif(v_item ->> 'producto_id', '')::uuid;
    v_combo_id := nullif(v_item ->> 'combo_id', '')::uuid;
    v_cantidad := (v_item ->> 'cantidad')::integer;

    if v_cantidad is null or v_cantidad < 1 or v_cantidad > 20 then
      raise exception 'Cantidad inválida en un ítem de candy bar.';
    end if;

    v_precio_unitario := null;

    if v_producto_id is not null and v_combo_id is null then
      select precio into v_precio_unitario from public.productos where id = v_producto_id and activo = true;
    elsif v_combo_id is not null and v_producto_id is null then
      select precio into v_precio_unitario from public.combos where id = v_combo_id and activo = true;
    else
      raise exception 'Ítem de candy bar inválido.';
    end if;

    if v_precio_unitario is null then
      raise exception 'Producto o combo no disponible.';
    end if;

    insert into public.compra_productos (compra_id, producto_id, combo_id, cantidad, precio_unitario)
    values (v_compra_id, v_producto_id, v_combo_id, v_cantidad, v_precio_unitario);

    v_total := v_total + (v_precio_unitario * v_cantidad);
  end loop;

  if p_usar_credito and v_credito_disponible > 0 then
    v_credito_usado := least(v_credito_disponible, v_total);

    update public.usuarios
    set credito_disponible = credito_disponible - v_credito_usado
    where id = v_usuario_id;

    insert into public.movimientos_credito (usuario_id, tipo, monto, compra_uso_id)
    values (v_usuario_id, 'usado', v_credito_usado, v_compra_id);
  end if;

  update public.compras
  set total = v_total, credito_usado = v_credito_usado
  where id = v_compra_id;

  delete from public.butacas_reservadas_temp
  where funcion_id = p_funcion_id and butaca_id = any(p_butaca_ids);

  if v_usuario_id is not null then
    v_puntos_ganados := floor(v_total - v_credito_usado);

    if v_puntos_ganados > 0 then
      update public.usuarios
      set puntos_acumulados = puntos_acumulados + v_puntos_ganados
      where id = v_usuario_id;

      insert into public.movimientos_puntos (usuario_id, tipo, puntos, compra_id)
      values (v_usuario_id, 'acumulacion', v_puntos_ganados, v_compra_id);
    end if;
  end if;

  return jsonb_build_object(
    'compra_id', v_compra_id,
    'total', v_total,
    'credito_usado', v_credito_usado
  );
end;
$$;

grant execute on function public.confirmar_compra(uuid, uuid[], text, boolean, jsonb, text, boolean) to anon, authenticated;

create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique check (length(trim(nombre)) between 1 and 50),
  permisos text[] not null default '{}',
  created_at timestamptz not null default now(),
  check (
    permisos <@ array['peliculas', 'salas', 'funciones', 'candy_bar', 'fidelizacion', 'reportes', 'propuestas']::text[]
  )
);

alter table public.roles enable row level security;

drop policy if exists "roles_all_admin" on public.roles;
create policy "roles_all_admin" on public.roles for all
  using (public.es_admin()) with check (public.es_admin());

alter table public.usuarios
  add column if not exists rol_personalizado_id uuid references public.roles (id) on delete set null;

create or replace function public.tiene_permiso(p_permiso text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.es_admin(), false) or exists (
    select 1
    from public.usuarios u
    join public.roles r on r.id = u.rol_personalizado_id
    where u.id = auth.uid() and p_permiso = any(r.permisos)
  );
$$;

create or replace function public.tiene_algun_permiso()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.es_admin(), false) or exists (
    select 1
    from public.usuarios u
    join public.roles r on r.id = u.rol_personalizado_id
    where u.id = auth.uid() and cardinality(r.permisos) > 0
  );
$$;

create or replace function public.mis_permisos()
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select case
    when coalesce(public.es_admin(), false) then
      array['peliculas', 'salas', 'funciones', 'candy_bar', 'fidelizacion', 'reportes', 'propuestas']::text[]
    else coalesce((
      select r.permisos
      from public.usuarios u
      join public.roles r on r.id = u.rol_personalizado_id
      where u.id = auth.uid()
    ), '{}'::text[])
  end;
$$;

grant execute on function public.tiene_permiso(text) to anon, authenticated;
grant execute on function public.tiene_algun_permiso() to anon, authenticated;
grant execute on function public.mis_permisos() to anon, authenticated;

create or replace function public.asignar_rol_personalizado(p_usuario_id uuid, p_rol_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol_base public.rol_usuario;
begin
  if not public.es_admin() then
    raise exception 'No autorizado.';
  end if;

  select rol into v_rol_base from public.usuarios where id = p_usuario_id;

  if v_rol_base is null then
    raise exception 'Usuario no encontrado.';
  end if;

  if v_rol_base = 'admin' then
    raise exception 'Los administradores ya tienen acceso completo.';
  end if;

  if p_rol_id is not null and not exists (select 1 from public.roles where id = p_rol_id) then
    raise exception 'El rol elegido no existe.';
  end if;

  update public.usuarios set rol_personalizado_id = p_rol_id where id = p_usuario_id;

  insert into public.logs_actividad (usuario_id, accion, detalle)
  values (auth.uid(), 'rol_asignado', jsonb_build_object('usuario_id', p_usuario_id, 'rol_id', p_rol_id));
end;
$$;

grant execute on function public.asignar_rol_personalizado(uuid, uuid) to authenticated;

create or replace function public.usuarios_bloquear_campos_sensibles()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('anon', 'authenticated') and not coalesce(public.es_admin(), false) then
    new.rol := old.rol;
    new.puntos_acumulados := old.puntos_acumulados;
    new.credito_disponible := old.credito_disponible;
    new.cupon_bienvenida_usado := old.cupon_bienvenida_usado;
  end if;

  if current_user in ('anon', 'authenticated') then
    new.rol_personalizado_id := old.rol_personalizado_id;
  end if;

  return new;
end;
$$;

drop policy if exists "generos_write" on public.generos;
create policy "generos_write" on public.generos for all
  using (public.tiene_permiso('peliculas')) with check (public.tiene_permiso('peliculas'));

drop policy if exists "peliculas_write" on public.peliculas;
create policy "peliculas_write" on public.peliculas for all
  using (public.tiene_permiso('peliculas')) with check (public.tiene_permiso('peliculas'));

drop policy if exists "peliculas_generos_write" on public.peliculas_generos;
create policy "peliculas_generos_write" on public.peliculas_generos for all
  using (public.tiene_permiso('peliculas')) with check (public.tiene_permiso('peliculas'));

drop policy if exists "salas_write" on public.salas;
create policy "salas_write" on public.salas for all
  using (public.tiene_permiso('salas')) with check (public.tiene_permiso('salas'));

drop policy if exists "butacas_write" on public.butacas;
create policy "butacas_write" on public.butacas for all
  using (public.tiene_permiso('salas')) with check (public.tiene_permiso('salas'));

drop policy if exists "funciones_write" on public.funciones;
create policy "funciones_write" on public.funciones for all
  using (public.tiene_permiso('funciones')) with check (public.tiene_permiso('funciones'));

drop policy if exists "categorias_productos_write" on public.categorias_productos;
create policy "categorias_productos_write" on public.categorias_productos for all
  using (public.tiene_permiso('candy_bar')) with check (public.tiene_permiso('candy_bar'));

drop policy if exists "productos_write" on public.productos;
create policy "productos_write" on public.productos for all
  using (public.tiene_permiso('candy_bar')) with check (public.tiene_permiso('candy_bar'));

drop policy if exists "combos_write" on public.combos;
create policy "combos_write" on public.combos for all
  using (public.tiene_permiso('candy_bar')) with check (public.tiene_permiso('candy_bar'));

drop policy if exists "combos_productos_write" on public.combos_productos;
create policy "combos_productos_write" on public.combos_productos for all
  using (public.tiene_permiso('candy_bar')) with check (public.tiene_permiso('candy_bar'));

drop policy if exists "recompensas_write" on public.recompensas;
create policy "recompensas_write" on public.recompensas for all
  using (public.tiene_permiso('fidelizacion')) with check (public.tiene_permiso('fidelizacion'));

drop policy if exists "cupones_all_staff" on public.cupones;
drop policy if exists "cupones_select_staff" on public.cupones;
drop policy if exists "cupones_write" on public.cupones;
create policy "cupones_select_staff" on public.cupones for select
  using (public.es_staff() or public.tiene_permiso('fidelizacion'));
create policy "cupones_write" on public.cupones for all
  using (public.tiene_permiso('fidelizacion')) with check (public.tiene_permiso('fidelizacion'));

drop policy if exists "logs_actividad_select_staff" on public.logs_actividad;
create policy "logs_actividad_select_staff" on public.logs_actividad for select
  using (public.es_staff() or public.tiene_permiso('reportes'));

drop policy if exists "logs_actividad_insert_staff" on public.logs_actividad;
create policy "logs_actividad_insert_staff" on public.logs_actividad for insert
  with check ((public.es_staff() or public.tiene_algun_permiso()) and usuario_id = auth.uid());

drop policy if exists "propuestas_select_admin" on public.propuestas_peliculas;
create policy "propuestas_select_admin" on public.propuestas_peliculas for select
  using (public.tiene_permiso('propuestas'));

create or replace function public.listar_propuestas_admin()
returns table (
  id uuid,
  usuario_id uuid,
  titulo text,
  descripcion text,
  motivo text,
  estado public.estado_propuesta,
  pelicula_id uuid,
  created_at timestamptz,
  resuelta_at timestamptz,
  autor_nombre text,
  autor_email text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.tiene_permiso('propuestas') then
    raise exception 'No autorizado.';
  end if;

  return query
  select p.id, p.usuario_id, p.titulo, p.descripcion, p.motivo, p.estado, p.pelicula_id,
         p.created_at, p.resuelta_at, u.nombre || ' ' || u.apellido, u.email
  from public.propuestas_peliculas p
  left join public.usuarios u on u.id = p.usuario_id
  order by p.created_at desc;
end;
$$;

grant execute on function public.listar_propuestas_admin() to authenticated;

create or replace function public.reporte_facturacion_diaria()
returns table (dia date, total_facturado numeric, entradas_vendidas bigint)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.tiene_permiso('reportes') then
    raise exception 'No autorizado.';
  end if;

  return query
  select
    date(c.created_at) as dia,
    sum(c.total) as total_facturado,
    sum((select count(*) from public.entradas e where e.compra_id = c.id and e.estado <> 'cancelada'))::bigint as entradas_vendidas
  from public.compras c
  where c.estado = 'confirmada'
  group by date(c.created_at)
  order by date(c.created_at);
end;
$$;

grant execute on function public.reporte_facturacion_diaria() to authenticated;

create or replace function public.reporte_peliculas_mas_vistas(p_desde timestamptz)
returns table (pelicula_id uuid, entradas bigint)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.tiene_permiso('reportes') then
    raise exception 'No autorizado.';
  end if;

  return query
  select f.pelicula_id, count(*) as entradas
  from public.entradas e
  join public.funciones f on f.id = e.funcion_id
  where e.estado <> 'cancelada' and f.inicio >= p_desde
  group by f.pelicula_id
  order by count(*) desc
  limit 10;
end;
$$;

grant execute on function public.reporte_peliculas_mas_vistas(timestamptz) to authenticated;

create or replace function public.reporte_candy_mas_vendido(p_desde timestamptz)
returns table (producto_id uuid, combo_id uuid, cantidad bigint)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.tiene_permiso('reportes') then
    raise exception 'No autorizado.';
  end if;

  return query
  select cp.producto_id, cp.combo_id, sum(cp.cantidad) as cantidad
  from public.compra_productos cp
  join public.compras c on c.id = cp.compra_id
  where c.estado = 'confirmada' and c.created_at >= p_desde
  group by cp.producto_id, cp.combo_id
  order by sum(cp.cantidad) desc
  limit 10;
end;
$$;

grant execute on function public.reporte_candy_mas_vendido(timestamptz) to authenticated;

create extension if not exists pg_cron;

select cron.schedule('procesar-lista-espera', '* * * * *', 'select public.procesar_lista_espera()');
