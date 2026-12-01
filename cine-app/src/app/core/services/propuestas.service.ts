import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { AuthService } from './auth.service';
import { PropuestaConUsuario, PropuestaPelicula } from '../models/database.types';

@Injectable({ providedIn: 'root' })
export class PropuestasService {
  private readonly supabaseService = inject(SupabaseService);
  private readonly authService = inject(AuthService);

  async listarMias(): Promise<PropuestaPelicula[]> {
    const usuarioId = this.authService.usuarioActual()?.id;
    if (!usuarioId) return [];

    const { data, error } = await this.supabaseService.client
      .from('propuestas_peliculas')
      .select('*')
      .eq('usuario_id', usuarioId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return data ?? [];
  }

  async proponer(titulo: string, descripcion: string, motivo: string): Promise<void> {
    const { error } = await this.supabaseService.client.rpc('proponer_pelicula', {
      p_titulo: titulo,
      p_descripcion: descripcion,
      p_motivo: motivo,
    });

    if (error) throw error;
  }

  async listarTodas(): Promise<PropuestaConUsuario[]> {
    const { data, error } = await this.supabaseService.client.rpc('listar_propuestas_admin');

    if (error) throw error;
    return (data ?? []) as PropuestaConUsuario[];
  }

  async obtenerPorId(id: string): Promise<PropuestaPelicula | null> {
    const { data, error } = await this.supabaseService.client
      .from('propuestas_peliculas')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    return data;
  }

  async rechazar(id: string): Promise<void> {
    const { error } = await this.supabaseService.client.rpc('rechazar_propuesta', {
      p_propuesta_id: id,
    });

    if (error) throw error;
  }

  async aceptar(id: string, peliculaId: string): Promise<void> {
    const { error } = await this.supabaseService.client.rpc('aceptar_propuesta', {
      p_propuesta_id: id,
      p_pelicula_id: peliculaId,
    });

    if (error) throw error;
  }
}
