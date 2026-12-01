import { Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { NotificacionesService } from '../../core/services/notificaciones.service';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './header.html',
  styleUrl: './header.scss',
})
export class Header {
  protected readonly authService = inject(AuthService);
  protected readonly notificacionesService = inject(NotificacionesService);
  private readonly router = inject(Router);

  async cerrarSesion(): Promise<void> {
    await this.authService.cerrarSesion();
    this.router.navigateByUrl('/');
  }
}
