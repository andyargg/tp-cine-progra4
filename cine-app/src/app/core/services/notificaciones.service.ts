import { Injectable, effect, inject, signal } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { SupabaseService } from './supabase.service';
import { AuthService } from './auth.service';
import { Notificacion } from '../models/database.types';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class NotificacionesService {
  private readonly supabaseService = inject(SupabaseService);
  private readonly authService = inject(AuthService);
  private readonly swPush = inject(SwPush);
  private readonly router = inject(Router);

  private readonly noLeidasSignal = signal(0);
  readonly noLeidas = this.noLeidasSignal.asReadonly();

  readonly pushDisponible = this.swPush.isEnabled && !!environment.vapidPublicKey;

  constructor() {
    effect(() => {
      if (this.authService.usuarioActual()) {
        this.actualizarContador();
      } else {
        this.noLeidasSignal.set(0);
      }
    });

    this.router.events
      .pipe(filter((evento) => evento instanceof NavigationEnd))
      .subscribe(() => this.actualizarContador());
  }

  async actualizarContador(): Promise<void> {
    const usuario = this.authService.usuarioActual();
    if (!usuario) return;

    const { count } = await this.supabaseService.client
      .from('notificaciones')
      .select('id', { count: 'exact', head: true })
      .eq('usuario_id', usuario.id)
      .eq('leida', false);

    this.noLeidasSignal.set(count ?? 0);
  }

  async listar(): Promise<Notificacion[]> {
    const usuario = this.authService.usuarioActual();
    if (!usuario) return [];

    const { data, error } = await this.supabaseService.client
      .from('notificaciones')
      .select('*')
      .eq('usuario_id', usuario.id)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) throw error;
    return data ?? [];
  }

  async marcarTodasLeidas(): Promise<void> {
    const { error } = await this.supabaseService.client.rpc('marcar_notificaciones_leidas');
    if (error) throw error;
    this.noLeidasSignal.set(0);
  }

  async activarPush(): Promise<void> {
    if (!this.pushDisponible) {
      throw new Error('Este navegador no admite notificaciones push.');
    }

    const suscripcion = await this.swPush.requestSubscription({
      serverPublicKey: environment.vapidPublicKey,
    });

    const datos = suscripcion.toJSON();

    const { error } = await this.supabaseService.client.rpc('guardar_suscripcion_push', {
      p_endpoint: datos.endpoint,
      p_p256dh: datos.keys?.['p256dh'],
      p_auth: datos.keys?.['auth'],
    });

    if (error) throw error;
  }
}
