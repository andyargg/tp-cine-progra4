import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import webpush from 'npm:web-push@3.6.7';

webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@cineapp.com',
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!,
);

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

Deno.serve(async (req) => {
  const secreto = Deno.env.get('WEBHOOK_SECRET');
  if (secreto && req.headers.get('x-webhook-secret') !== secreto) {
    return new Response('No autorizado', { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const notificacionId = body?.record?.id;

  if (!notificacionId) {
    return new Response('Falta el id de la notificación', { status: 400 });
  }

  const { data: notificacion } = await supabase
    .from('notificaciones')
    .select('usuario_id, titulo, mensaje, url')
    .eq('id', notificacionId)
    .maybeSingle();

  if (!notificacion) {
    return new Response('Notificación inexistente', { status: 404 });
  }

  const { data: suscripciones } = await supabase
    .from('push_suscripciones')
    .select('id, endpoint, p256dh, auth')
    .eq('usuario_id', notificacion.usuario_id);

  const payload = JSON.stringify({
    notification: {
      title: notificacion.titulo,
      body: notificacion.mensaje,
      icon: '/icons/icon-192x192.png',
      data: {
        onActionClick: {
          default: {
            operation: 'navigateLastFocusedOrOpen',
            url: notificacion.url ?? '/notificaciones',
          },
        },
      },
    },
  });

  let enviadas = 0;

  for (const suscripcion of suscripciones ?? []) {
    try {
      await webpush.sendNotification(
        { endpoint: suscripcion.endpoint, keys: { p256dh: suscripcion.p256dh, auth: suscripcion.auth } },
        payload,
      );
      enviadas++;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await supabase.from('push_suscripciones').delete().eq('id', suscripcion.id);
      }
    }
  }

  return new Response(JSON.stringify({ enviadas }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
