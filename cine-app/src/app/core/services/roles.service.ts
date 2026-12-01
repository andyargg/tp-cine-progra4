import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { LogsService } from './logs.service';
import { PermisoAdmin, Rol } from '../models/permisos';
import { Usuario } from '../models/database.types';

@Injectable({ providedIn: 'root' })
export class RolesService {
  private readonly supabaseService = inject(SupabaseService);
  private readonly logsService = inject(LogsService);

  async listar(): Promise<Rol[]> {
    const { data, error } = await this.supabaseService.client
      .from('roles')
      .select('*')
      .order('nombre');

    if (error) throw error;
    return data ?? [];
  }

  async crear(nombre: string, permisos: PermisoAdmin[]): Promise<void> {
    const { error } = await this.supabaseService.client
      .from('roles')
      .insert({ nombre: nombre.trim(), permisos });

    if (error) throw error;
    await this.logsService.registrar('rol_creado', { nombre: nombre.trim(), permisos });
  }

  async actualizarPermisos(rolId: string, permisos: PermisoAdmin[]): Promise<void> {
    const { error } = await this.supabaseService.client
      .from('roles')
      .update({ permisos })
      .eq('id', rolId);

    if (error) throw error;
    await this.logsService.registrar('rol_editado', { rolId, permisos });
  }

  async eliminar(rolId: string): Promise<void> {
    const { error } = await this.supabaseService.client.from('roles').delete().eq('id', rolId);

    if (error) throw error;
    await this.logsService.registrar('rol_eliminado', { rolId });
  }

  async listarUsuarios(): Promise<Usuario[]> {
    const { data, error } = await this.supabaseService.client
      .from('usuarios')
      .select('*')
      .neq('rol', 'admin')
      .order('email');

    if (error) throw error;
    return data ?? [];
  }

  async asignar(usuarioId: string, rolId: string | null): Promise<void> {
    const { error } = await this.supabaseService.client.rpc('asignar_rol_personalizado', {
      p_usuario_id: usuarioId,
      p_rol_id: rolId,
    });

    if (error) throw error;
  }
}
