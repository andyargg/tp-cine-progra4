export type RolUsuario = 'cliente' | 'empleado' | 'admin';
export type FormatoPelicula = '2D' | '3D' | '4D' | '5D';
export type TipoButaca = 'normal' | 'accesible' | 'vip';
export type EstadoCompra = 'pendiente' | 'confirmada' | 'cancelada';
export type EstadoEntrada = 'vigente' | 'validada' | 'cancelada';

export interface Configuracion {
  clave: string;
  valor: unknown;
}

export interface Usuario {
  id: string;
  email: string;
  nombre: string;
  apellido: string;
  fecha_nacimiento: string;
  rol: RolUsuario;
  puntos_acumulados: number;
  credito_disponible: number;
  cupon_bienvenida_usado: boolean;
  rol_personalizado_id: string | null;
  created_at: string;
}

export interface Genero {
  id: number;
  nombre: string;
}

export interface Pelicula {
  id: string;
  nombre: string;
  imagen_url: string | null;
  sinopsis: string | null;
  duracion_minutos: number;
  formato: FormatoPelicula;
  idioma: string;
  restriccion_edad: number;
  estreno_fecha: string | null;
  preventa_apertura: string | null;
  preventa_precio: number | null;
  activa: boolean;
  created_at: string;
}

export interface PeliculaConGeneros extends Pelicula {
  generos: Genero[];
}

export interface Sala {
  id: string;
  nombre: string;
  activa: boolean;
}

export interface Butaca {
  id: string;
  sala_id: string;
  fila: string;
  columna: number;
  tipo: TipoButaca;
}

export interface Funcion {
  id: string;
  pelicula_id: string;
  sala_id: string;
  inicio: string;
  fin: string;
  precio_base: number;
  publicada: boolean;
  cancelada: boolean;
  cancelada_at: string | null;
  motivo_cancelacion: string | null;
  created_at: string;
}

export interface Compra {
  id: string;
  usuario_id: string | null;
  estado: EstadoCompra;
  cupon_id: string | null;
  credito_usado: number;
  total: number;
  qr_codigo: string | null;
  cancelada_por_cine: boolean;
  created_at: string;
}

export interface Entrada {
  id: string;
  compra_id: string;
  funcion_id: string;
  butaca_id: string;
  precio: number;
  estado: EstadoEntrada;
}

export interface ButacaReservadaTemp {
  funcion_id: string;
  butaca_id: string;
  session_id: string;
  expires_at: string;
}

export interface CategoriaProducto {
  id: number;
  nombre: string;
}

export interface Producto {
  id: string;
  categoria_id: number;
  nombre: string;
  precio: number;
  imagen_url: string | null;
  activo: boolean;
}

export interface Combo {
  id: string;
  nombre: string;
  precio: number;
  activo: boolean;
}

export interface ComboConProductos extends Combo {
  productos: { producto: Producto; cantidad: number }[];
}

export interface CompraProducto {
  id: string;
  compra_id: string;
  producto_id: string | null;
  combo_id: string | null;
  cantidad: number;
  precio_unitario: number;
  retirado: boolean;
}

export interface Cupon {
  id: string;
  codigo: string;
  porcentaje: number;
  edad_minima: number | null;
  vigencia_desde: string;
  vigencia_hasta: string | null;
  activo: boolean;
}

export interface Recompensa {
  id: string;
  nombre: string;
  costo_puntos: number;
  activa: boolean;
}

export interface Canje {
  id: string;
  usuario_id: string;
  recompensa_id: string;
  puntos_usados: number;
  retirado: boolean;
  created_at: string;
}

export interface Resena {
  id: string;
  usuario_id: string;
  pelicula_id: string;
  estrellas: number;
  comentario: string | null;
  created_at: string;
}

export interface ResenaPromedio {
  pelicula_id: string;
  promedio: number;
  cantidad: number;
}

export interface VentaPelicula {
  pelicula_id: string;
  entradas_vendidas: number;
}

export interface LogActividad {
  id: string;
  usuario_id: string | null;
  accion: string;
  detalle: unknown;
  created_at: string;
}

export interface FacturacionDiaria {
  dia: string;
  total_facturado: number;
  entradas_vendidas: number;
}

export interface PeliculaMasVista {
  pelicula_id: string;
  entradas: number;
}

export interface CandyMasVendido {
  producto_id: string | null;
  combo_id: string | null;
  cantidad: number;
}

export type EstadoPropuesta = 'pendiente' | 'aceptada' | 'rechazada';

export interface PropuestaPelicula {
  id: string;
  usuario_id: string;
  titulo: string;
  descripcion: string;
  motivo: string;
  estado: EstadoPropuesta;
  pelicula_id: string | null;
  created_at: string;
  resuelta_at: string | null;
}

export interface PropuestaConUsuario extends PropuestaPelicula {
  autor_nombre: string | null;
  autor_email: string | null;
}

export interface Notificacion {
  id: string;
  usuario_id: string;
  titulo: string;
  mensaje: string;
  url: string | null;
  leida: boolean;
  created_at: string;
}

export interface ResultadoCancelacionFuncion {
  compras_acreditadas: number;
  monto_acreditado: number;
  compras_anonimas: number;
  monto_anonimas: number;
}

export type EstadoListaEspera =
  | 'esperando'
  | 'notificado'
  | 'compro'
  | 'vencido'
  | 'baja'
  | 'funcion_cancelada';

export interface EstadoEsperaFuncion {
  agotada: boolean;
  tiene_entrada: boolean;
  lista_id: string | null;
  estado: EstadoListaEspera | null;
  posicion: number | null;
  butaca_id: string | null;
  expira_at: string | null;
}

export interface MiListaEspera {
  id: string;
  funcion_id: string;
  pelicula_nombre: string;
  inicio: string;
  estado: EstadoListaEspera;
  posicion: number | null;
  butaca: string | null;
  expira_at: string | null;
}

export interface ListaEsperaPorFuncion {
  funcion_id: string;
  en_espera: number;
}
