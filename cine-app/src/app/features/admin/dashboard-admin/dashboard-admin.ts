import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { PermisoAdmin } from '../../../core/models/permisos';

interface AccesoRapido {
  ruta: string;
  titulo: string;
  descripcion: string;
  permiso: PermisoAdmin | 'solo_admin';
}

const ACCESOS: AccesoRapido[] = [
  { ruta: '/admin/peliculas', titulo: 'Películas', descripcion: 'Catálogo, géneros y ficha', permiso: 'peliculas' },
  { ruta: '/admin/salas', titulo: 'Salas', descripcion: 'Alta y activación de salas', permiso: 'salas' },
  {
    ruta: '/admin/funciones',
    titulo: 'Funciones',
    descripcion: 'Horarios, cancelaciones y listas de espera',
    permiso: 'funciones',
  },
  { ruta: '/admin/candy-bar', titulo: 'Candy bar', descripcion: 'Categorías, productos y combos', permiso: 'candy_bar' },
  { ruta: '/admin/fidelizacion', titulo: 'Cupones y puntos', descripcion: 'Cupones y recompensas', permiso: 'fidelizacion' },
  { ruta: '/admin/propuestas', titulo: 'Propuestas', descripcion: 'Películas que piden los clientes', permiso: 'propuestas' },
  { ruta: '/admin/reportes', titulo: 'Reportes', descripcion: 'Facturación, gráficos y auditoría', permiso: 'reportes' },
  { ruta: '/admin/roles', titulo: 'Roles', descripcion: 'Roles con acceso parcial al panel', permiso: 'solo_admin' },
];

@Component({
  selector: 'app-dashboard-admin',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './dashboard-admin.html',
  styleUrl: './dashboard-admin.scss',
})
export class DashboardAdmin {
  private readonly authService = inject(AuthService);

  protected readonly accesos = computed(() => {
    const esAdmin = this.authService.usuarioActual()?.rol === 'admin';
    const permisos = this.authService.permisos();
    return ACCESOS.filter((a) => (a.permiso === 'solo_admin' ? esAdmin : permisos.includes(a.permiso)));
  });
}
