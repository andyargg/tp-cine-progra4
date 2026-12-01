import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { rolGuard } from './core/guards/rol.guard';
import { permisoGuard } from './core/guards/permiso.guard';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./features/home/home').then((m) => m.Home),
  },
  {
    path: 'peliculas',
    loadComponent: () => import('./features/peliculas/catalogo/catalogo').then((m) => m.Catalogo),
  },
  {
    path: 'peliculas/:id',
    loadComponent: () =>
      import('./features/peliculas/pelicula-detalle/pelicula-detalle').then(
        (m) => m.PeliculaDetalle,
      ),
  },
  {
    path: 'mis-peliculas',
    loadComponent: () =>
      import('./features/peliculas/mis-peliculas/mis-peliculas').then((m) => m.MisPeliculas),
    canActivate: [authGuard],
  },
  {
    path: 'propuestas',
    loadComponent: () =>
      import('./features/peliculas/propuestas/propuestas').then((m) => m.Propuestas),
    canActivate: [authGuard],
  },
  {
    path: 'notificaciones',
    loadComponent: () =>
      import('./features/notificaciones/notificaciones').then((m) => m.Notificaciones),
    canActivate: [authGuard],
  },
  {
    path: 'registro',
    loadComponent: () => import('./features/auth/registro/registro').then((m) => m.Registro),
  },
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login/login').then((m) => m.Login),
  },
  {
    path: 'funciones/:funcionId/butacas',
    loadComponent: () =>
      import('./features/compra/seleccion-butacas/seleccion-butacas').then(
        (m) => m.SeleccionButacas,
      ),
  },
  {
    path: 'perfil',
    loadComponent: () => import('./features/perfil/perfil').then((m) => m.Perfil),
    canActivate: [authGuard],
  },
  {
    path: 'admin',
    loadComponent: () =>
      import('./features/admin/dashboard-admin/dashboard-admin').then((m) => m.DashboardAdmin),
    canActivate: [permisoGuard('cualquiera')],
  },
  {
    path: 'admin/peliculas',
    loadComponent: () =>
      import('./features/admin/peliculas-admin/peliculas-admin').then((m) => m.PeliculasAdmin),
    canActivate: [permisoGuard('peliculas')],
  },
  {
    path: 'admin/peliculas/nueva',
    loadComponent: () =>
      import('./features/admin/pelicula-form/pelicula-form').then((m) => m.PeliculaForm),
    canActivate: [permisoGuard('peliculas')],
  },
  {
    path: 'admin/peliculas/:id/editar',
    loadComponent: () =>
      import('./features/admin/pelicula-form/pelicula-form').then((m) => m.PeliculaForm),
    canActivate: [permisoGuard('peliculas')],
  },
  {
    path: 'admin/salas',
    loadComponent: () =>
      import('./features/admin/salas-admin/salas-admin').then((m) => m.SalasAdmin),
    canActivate: [permisoGuard('salas')],
  },
  {
    path: 'admin/funciones',
    loadComponent: () =>
      import('./features/admin/funciones-admin/funciones-admin').then((m) => m.FuncionesAdmin),
    canActivate: [permisoGuard('funciones')],
  },
  {
    path: 'admin/candy-bar',
    loadComponent: () =>
      import('./features/admin/candy-bar-admin/candy-bar-admin').then((m) => m.CandyBarAdmin),
    canActivate: [permisoGuard('candy_bar')],
  },
  {
    path: 'admin/fidelizacion',
    loadComponent: () =>
      import('./features/admin/fidelizacion-admin/fidelizacion-admin').then(
        (m) => m.FidelizacionAdmin,
      ),
    canActivate: [permisoGuard('fidelizacion')],
  },
  {
    path: 'admin/reportes',
    loadComponent: () =>
      import('./features/admin/reportes-admin/reportes-admin').then((m) => m.ReportesAdmin),
    canActivate: [permisoGuard('reportes')],
  },
  {
    path: 'admin/propuestas',
    loadComponent: () =>
      import('./features/admin/propuestas-admin/propuestas-admin').then((m) => m.PropuestasAdmin),
    canActivate: [permisoGuard('propuestas')],
  },
  {
    path: 'admin/roles',
    loadComponent: () => import('./features/admin/roles-admin/roles-admin').then((m) => m.RolesAdmin),
    canActivate: [rolGuard(['admin'])],
  },
  {
    path: 'empleado/validar',
    loadComponent: () =>
      import('./features/empleado/validar-qr/validar-qr').then((m) => m.ValidarQr),
    canActivate: [rolGuard(['empleado', 'admin'])],
  },
  {
    path: '**',
    redirectTo: '',
  },
];
