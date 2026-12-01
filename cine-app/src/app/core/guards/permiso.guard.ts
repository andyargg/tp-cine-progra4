import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { PermisoAdmin } from '../models/permisos';

export function permisoGuard(permiso: PermisoAdmin | 'cualquiera'): CanActivateFn {
  return async () => {
    const authService = inject(AuthService);
    const router = inject(Router);

    await authService.listo;

    const permisos = authService.permisos();
    const autorizado = permiso === 'cualquiera' ? permisos.length > 0 : permisos.includes(permiso);

    return autorizado ? true : router.createUrlTree(['/']);
  };
}
