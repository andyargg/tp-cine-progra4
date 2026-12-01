import { Injectable, inject, signal } from '@angular/core';
import { Session } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';
import { Usuario } from '../models/database.types';
import { PERMISOS_ADMIN, PermisoAdmin } from '../models/permisos';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly supabaseService = inject(SupabaseService);

  private readonly sesionSignal = signal<Session | null>(null);
  private readonly usuarioActualSignal = signal<Usuario | null>(null);
  private readonly cargandoSignal = signal(true);
  private readonly permisosSignal = signal<PermisoAdmin[]>([]);

  readonly sesion = this.sesionSignal.asReadonly();
  readonly usuarioActual = this.usuarioActualSignal.asReadonly();
  readonly cargando = this.cargandoSignal.asReadonly();
  readonly permisos = this.permisosSignal.asReadonly();

  readonly listo: Promise<void>;

  constructor() {
    this.listo = this.supabaseService.client.auth.getSession().then(({ data }) =>
      this.actualizarSesion(data.session).then(() => this.cargandoSignal.set(false)),
    );

    this.supabaseService.client.auth.onAuthStateChange((_event, session) => {
      this.actualizarSesion(session);
    });
  }

  async registrarse(
    email: string,
    password: string,
    nombre: string,
    apellido: string,
    fechaNacimiento: string,
  ) {
    return this.supabaseService.client.auth.signUp({
      email,
      password,
      options: {
        data: { nombre, apellido, fecha_nacimiento: fechaNacimiento },
        emailRedirectTo: window.location.origin,
      },
    });
  }

  async iniciarSesion(email: string, password: string) {
    return this.supabaseService.client.auth.signInWithPassword({ email, password });
  }

  async cerrarSesion() {
    return this.supabaseService.client.auth.signOut();
  }

  async recuperarContrasena(email: string) {
    return this.supabaseService.client.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin,
    });
  }

  async refrescarUsuarioActual(): Promise<void> {
    await this.actualizarSesion(this.sesionSignal());
  }

  private async actualizarSesion(session: Session | null) {
    this.sesionSignal.set(session);

    if (!session) {
      this.usuarioActualSignal.set(null);
      this.permisosSignal.set([]);
      return;
    }

    const [{ data }, { data: permisos, error: errorPermisos }] = await Promise.all([
      this.supabaseService.client.from('usuarios').select('*').eq('id', session.user.id).single(),
      this.supabaseService.client.rpc('mis_permisos'),
    ]);

    if (this.sesionSignal()?.user.id !== session.user.id) return;

    const usuario = data as Usuario | null;
    this.usuarioActualSignal.set(usuario);

    if (!errorPermisos) {
      this.permisosSignal.set((permisos ?? []) as PermisoAdmin[]);
    } else if (usuario?.rol === 'admin') {
      this.permisosSignal.set(PERMISOS_ADMIN.map((p) => p.valor));
    }
  }
}
