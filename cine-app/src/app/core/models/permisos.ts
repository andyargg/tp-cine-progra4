export type PermisoAdmin =
  | 'peliculas'
  | 'salas'
  | 'funciones'
  | 'candy_bar'
  | 'fidelizacion'
  | 'reportes'
  | 'propuestas';

export const PERMISOS_ADMIN: { valor: PermisoAdmin; etiqueta: string }[] = [
  { valor: 'peliculas', etiqueta: 'Películas' },
  { valor: 'salas', etiqueta: 'Salas' },
  { valor: 'funciones', etiqueta: 'Funciones y listas de espera' },
  { valor: 'candy_bar', etiqueta: 'Candy bar' },
  { valor: 'fidelizacion', etiqueta: 'Cupones y puntos' },
  { valor: 'reportes', etiqueta: 'Reportes' },
  { valor: 'propuestas', etiqueta: 'Propuestas de películas (para aceptarlas también necesita Películas)' },
];

export interface Rol {
  id: string;
  nombre: string;
  permisos: PermisoAdmin[];
  created_at: string;
}
