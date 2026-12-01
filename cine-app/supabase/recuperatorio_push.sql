create extension if not exists pg_net;

create or replace function public.notificaciones_enviar_push()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform net.http_post(
    url := 'https://vqeyfvtbvwrpijtektkb.supabase.co/functions/v1/enviar-push',
    body := jsonb_build_object('record', jsonb_build_object('id', new.id)),
    headers := jsonb_build_object('Content-Type', 'application/json')
  );
  return new;
end;
$$;

drop trigger if exists trg_notificaciones_enviar_push on public.notificaciones;
create trigger trg_notificaciones_enviar_push
after insert on public.notificaciones
for each row execute function public.notificaciones_enviar_push();
