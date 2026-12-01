import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { NotificacionesService } from '../../core/services/notificaciones.service';
import { ToastService } from '../../core/services/toast.service';
import { mensajeDeError } from '../../core/utils/error.util';
import { Notificacion } from '../../core/models/database.types';

@Component({
  selector: 'app-notificaciones',
  standalone: true,
  imports: [DatePipe],
  templateUrl: './notificaciones.html',
  styleUrl: './notificaciones.scss',
})
export class Notificaciones {
  protected readonly notificacionesService = inject(NotificacionesService);
  private readonly toastService = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly notificaciones = signal<Notificacion[]>([]);
  protected readonly cargando = signal(true);
  protected readonly activandoPush = signal(false);

  constructor() {
    this.cargar();
  }

  private async cargar(): Promise<void> {
    try {
      this.notificaciones.set(await this.notificacionesService.listar());
      if (this.notificaciones().some((n) => !n.leida)) {
        await this.notificacionesService.marcarTodasLeidas();
      }
    } catch (err) {
      this.toastService.error(mensajeDeError(err, 'No se pudieron cargar las notificaciones.'));
    } finally {
      this.cargando.set(false);
    }
  }

  async activarPush(): Promise<void> {
    this.activandoPush.set(true);

    try {
      await this.notificacionesService.activarPush();
      this.toastService.exito('Listo, te vamos a avisar con notificaciones push.');
    } catch (err) {
      this.toastService.error(
        mensajeDeError(err, 'No se pudieron activar las notificaciones. Revisá los permisos del navegador.'),
      );
    } finally {
      this.activandoPush.set(false);
    }
  }

  abrir(notificacion: Notificacion): void {
    if (notificacion.url) this.router.navigateByUrl(notificacion.url);
  }
}
