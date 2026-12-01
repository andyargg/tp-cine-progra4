import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { PropuestasService } from '../../../core/services/propuestas.service';
import { ToastService } from '../../../core/services/toast.service';
import { AuthService } from '../../../core/services/auth.service';
import { mensajeDeError } from '../../../core/utils/error.util';
import { PropuestaConUsuario } from '../../../core/models/database.types';

@Component({
  selector: 'app-propuestas-admin',
  standalone: true,
  imports: [DatePipe, RouterLink],
  templateUrl: './propuestas-admin.html',
  styleUrl: './propuestas-admin.scss',
})
export class PropuestasAdmin {
  private readonly propuestasService = inject(PropuestasService);
  private readonly toastService = inject(ToastService);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);

  protected readonly puedeCrearPeliculas = computed(() =>
    this.authService.permisos().includes('peliculas'),
  );

  protected readonly propuestas = signal<PropuestaConUsuario[]>([]);
  protected readonly cargando = signal(true);
  protected readonly procesando = signal<string | null>(null);

  protected readonly pendientes = computed(() =>
    this.propuestas().filter((p) => p.estado === 'pendiente'),
  );
  protected readonly resueltas = computed(() =>
    this.propuestas().filter((p) => p.estado !== 'pendiente'),
  );

  constructor() {
    this.cargar();
  }

  private async cargar(): Promise<void> {
    try {
      this.propuestas.set(await this.propuestasService.listarTodas());
    } catch (err) {
      this.toastService.error(mensajeDeError(err, 'No se pudieron cargar las propuestas.'));
    } finally {
      this.cargando.set(false);
    }
  }

  protected autor(propuesta: PropuestaConUsuario): string {
    return propuesta.autor_email
      ? `${propuesta.autor_nombre} (${propuesta.autor_email})`
      : 'Usuario eliminado';
  }

  aceptar(propuesta: PropuestaConUsuario): void {
    this.router.navigate(['/admin/peliculas/nueva'], { queryParams: { propuesta: propuesta.id } });
  }

  async rechazar(propuesta: PropuestaConUsuario): Promise<void> {
    if (!confirm(`¿Rechazar la propuesta "${propuesta.titulo}"?`)) return;

    this.procesando.set(propuesta.id);

    try {
      await this.propuestasService.rechazar(propuesta.id);
      this.toastService.exito('Propuesta rechazada.');
      await this.cargar();
    } catch (err) {
      this.toastService.error(mensajeDeError(err, 'No se pudo rechazar la propuesta.'));
    } finally {
      this.procesando.set(null);
    }
  }
}
