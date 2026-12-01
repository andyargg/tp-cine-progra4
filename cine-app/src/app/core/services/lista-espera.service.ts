import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';
import {
  EstadoEsperaFuncion,
  ListaEsperaPorFuncion,
  MiListaEspera,
} from '../models/database.types';

@Injectable({ providedIn: 'root' })
export class ListaEsperaService {
  private readonly supabaseService = inject(SupabaseService);

  async estadoEnFuncion(funcionId: string): Promise<EstadoEsperaFuncion> {
    const { data, error } = await this.supabaseService.client.rpc('estado_lista_espera', {
      p_funcion_id: funcionId,
    });

    if (error) throw error;
    return data as EstadoEsperaFuncion;
  }

  async anotarse(funcionId: string): Promise<number> {
    const { data, error } = await this.supabaseService.client.rpc('anotarse_lista_espera', {
      p_funcion_id: funcionId,
    });

    if (error) throw error;
    return data as number;
  }

  async salir(listaId: string): Promise<void> {
    const { error } = await this.supabaseService.client.rpc('salir_lista_espera', {
      p_lista_id: listaId,
    });

    if (error) throw error;
  }

  async listarMias(): Promise<MiListaEspera[]> {
    const { data, error } = await this.supabaseService.client.rpc('mis_listas_espera');

    if (error) throw error;
    return (data ?? []) as MiListaEspera[];
  }

  async contarPorFuncion(): Promise<Map<string, number>> {
    const { data, error } = await this.supabaseService.client.rpc('lista_espera_por_funcion');

    if (error) throw error;
    return new Map(((data ?? []) as ListaEsperaPorFuncion[]).map((f) => [f.funcion_id, f.en_espera]));
  }
}
