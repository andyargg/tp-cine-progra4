do $$
declare
  v_funcion_id uuid := 'PEGAR-ACA-EL-ID-DE-LA-FUNCION';
  v_usuario_id uuid;
  v_compra_id uuid;
  v_libre uuid;
begin
  select id into v_usuario_id from public.usuarios where email = 'empleado@cineapp.com';

  select b.id into v_libre
  from public.butacas b
  join public.funciones f on f.sala_id = b.sala_id
  where f.id = v_funcion_id
    and not exists (
      select 1 from public.entradas e
      where e.funcion_id = v_funcion_id and e.butaca_id = b.id and e.estado <> 'cancelada'
    )
  order by b.fila, b.columna
  limit 1;

  insert into public.compras (usuario_id, estado, total, qr_codigo)
  values (v_usuario_id, 'confirmada', 0, gen_random_uuid()::text)
  returning id into v_compra_id;

  insert into public.entradas (compra_id, funcion_id, butaca_id, precio, estado)
  select v_compra_id, v_funcion_id, b.id, 0, 'vigente'
  from public.butacas b
  join public.funciones f on f.sala_id = b.sala_id
  where f.id = v_funcion_id
    and b.id <> v_libre
    and not exists (
      select 1 from public.entradas e
      where e.funcion_id = v_funcion_id and e.butaca_id = b.id and e.estado <> 'cancelada'
    );
end;
$$;
