import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { RealtimeChannel } from '@supabase/supabase-js';
import { ButacasService } from '../../../core/services/butacas.service';
import { FuncionesService } from '../../../core/services/funciones.service';
import { PeliculasService } from '../../../core/services/peliculas.service';
import { SalasService } from '../../../core/services/salas.service';
import { ComprasService, ItemCandyBar } from '../../../core/services/compras.service';
import { AuthService } from '../../../core/services/auth.service';
import { SupabaseService } from '../../../core/services/supabase.service';
import { CandyBarService } from '../../../core/services/candy-bar.service';
import { ToastService } from '../../../core/services/toast.service';
import { ListaEsperaService } from '../../../core/services/lista-espera.service';
import { calcularPrecioVigente } from '../../../core/utils/funciones.util';
import { generarEntradaPdf, ItemCandyBarPdf } from '../../../core/utils/entrada-pdf.util';
import { mensajeDeError } from '../../../core/utils/error.util';
import {
  Butaca,
  ComboConProductos,
  EstadoEsperaFuncion,
  Funcion,
  PeliculaConGeneros,
  Producto,
  Sala,
} from '../../../core/models/database.types';

interface CompraConfirmada {
  compraId: string;
  total: number;
  creditoUsado: number;
  butacas: { fila: string; columna: number }[];
  candyBar: ItemCandyBarPdf[];
}

@Component({
  selector: 'app-seleccion-butacas',
  standalone: true,
  imports: [RouterLink, DatePipe],
  templateUrl: './seleccion-butacas.html',
  styleUrl: './seleccion-butacas.scss',
})
export class SeleccionButacas implements OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly butacasService = inject(ButacasService);
  private readonly funcionesService = inject(FuncionesService);
  private readonly peliculasService = inject(PeliculasService);
  private readonly salasService = inject(SalasService);
  private readonly comprasService = inject(ComprasService);
  private readonly toastService = inject(ToastService);
  private readonly supabaseService = inject(SupabaseService);
  private readonly candyBarService = inject(CandyBarService);
  private readonly listaEsperaService = inject(ListaEsperaService);
  protected readonly authService = inject(AuthService);

  private readonly funcionId = this.route.snapshot.paramMap.get('funcionId')!;
  private readonly sessionId = crypto.randomUUID();
  private canal: RealtimeChannel | null = null;
  private intervalo: ReturnType<typeof setInterval> | null = null;

  protected readonly cargando = signal(true);
  protected readonly funcion = signal<Funcion | null>(null);
  protected readonly pelicula = signal<PeliculaConGeneros | null>(null);
  protected readonly sala = signal<Sala | null>(null);
  protected readonly butacas = signal<Butaca[]>([]);
  protected readonly vendidas = signal<Set<string>>(new Set());
  protected readonly reservasAjenas = signal<Map<string, string>>(new Map());
  protected readonly seleccionadas = signal<Set<string>>(new Set());
  protected readonly usarCuponBienvenida = signal(false);
  protected readonly codigoCupon = signal('');
  protected readonly confirmoVip = signal(false);
  protected readonly usarCredito = signal(this.route.snapshot.queryParamMap.get('credito') === '1');
  protected readonly recargoVip = signal(0);
  protected readonly procesando = signal(false);
  protected readonly compraConfirmada = signal<CompraConfirmada | null>(null);
  protected readonly precioUnitario = signal(0);
  protected readonly porcentajeCupon = signal(0);
  protected readonly productosCandy = signal<Producto[]>([]);
  protected readonly combosCandy = signal<ComboConProductos[]>([]);
  protected readonly cantidadesProductos = signal<Map<string, number>>(new Map());
  protected readonly cantidadesCombos = signal<Map<string, number>>(new Map());
  protected readonly estadoEspera = signal<EstadoEsperaFuncion | null>(null);
  protected readonly gestionandoEspera = signal(false);

  protected readonly butacaTurno = computed(() => {
    const espera = this.estadoEspera();
    if (espera?.estado !== 'notificado' || !espera.butaca_id) return null;
    return this.butacas().find((b) => b.id === espera.butaca_id) ?? null;
  });

  protected readonly filas = computed(() => {
    const porFila = new Map<string, Butaca[]>();
    for (const butaca of this.butacas()) {
      const lista = porFila.get(butaca.fila) ?? [];
      lista.push(butaca);
      porFila.set(butaca.fila, lista);
    }
    return [...porFila.entries()].sort(([a], [b]) => a.localeCompare(b));
  });

  protected readonly butacasSeleccionadas = computed(() =>
    this.butacas().filter((b) => this.seleccionadas().has(b.id)),
  );

  protected readonly hayVipSeleccionada = computed(() =>
    this.butacasSeleccionadas().some((b) => b.tipo === 'vip'),
  );

  protected readonly puedeUsarCupon = computed(() => {
    const usuario = this.authService.usuarioActual();
    return !!usuario && !usuario.cupon_bienvenida_usado;
  });

  protected readonly creditoDisponible = computed(
    () => Number(this.authService.usuarioActual()?.credito_disponible ?? 0),
  );

  protected readonly precioVip = computed(
    () => Math.round(this.precioUnitario() * (100 + this.recargoVip())) / 100,
  );

  protected readonly subtotal = computed(() =>
    this.butacasSeleccionadas().reduce(
      (acc, b) => acc + (b.tipo === 'vip' ? this.precioVip() : this.precioUnitario()),
      0,
    ),
  );

  protected readonly subtotalCandy = computed(() => {
    const cantidadesP = this.cantidadesProductos();
    const cantidadesC = this.cantidadesCombos();

    const totalProductos = this.productosCandy().reduce(
      (acc, p) => acc + (cantidadesP.get(p.id) ?? 0) * p.precio,
      0,
    );
    const totalCombos = this.combosCandy().reduce(
      (acc, c) => acc + (cantidadesC.get(c.id) ?? 0) * c.precio,
      0,
    );

    return totalProductos + totalCombos;
  });

  protected readonly itemsCandySeleccionados = computed<ItemCandyBar[]>(() => {
    const items: ItemCandyBar[] = [];

    for (const [productoId, cantidad] of this.cantidadesProductos()) {
      if (cantidad > 0) items.push({ producto_id: productoId, combo_id: null, cantidad });
    }
    for (const [comboId, cantidad] of this.cantidadesCombos()) {
      if (cantidad > 0) items.push({ producto_id: null, combo_id: comboId, cantidad });
    }

    return items;
  });

  protected readonly totalEstimado = computed(() => {
    const sub = this.subtotal();
    const conDescuento =
      this.usarCuponBienvenida() && this.puedeUsarCupon()
        ? Math.round((sub - (sub * this.porcentajeCupon()) / 100) * 100) / 100
        : sub;

    return conDescuento + this.subtotalCandy();
  });

  protected readonly creditoAUsar = computed(() =>
    this.usarCredito() ? Math.min(this.creditoDisponible(), this.totalEstimado()) : 0,
  );

  protected readonly totalAPagar = computed(
    () => Math.round((this.totalEstimado() - this.creditoAUsar()) * 100) / 100,
  );

  protected readonly puedeConfirmar = computed(
    () => this.seleccionadas().size > 0 && (!this.hayVipSeleccionada() || this.confirmoVip()),
  );

  constructor() {
    if (this.usarCredito()) this.authService.refrescarUsuarioActual();
    this.cargar();
  }

  ngOnDestroy(): void {
    if (this.canal) this.supabaseService.client.removeChannel(this.canal);
    if (this.intervalo) clearInterval(this.intervalo);

    for (const butacaId of this.seleccionadas()) {
      this.butacasService.liberar(this.funcionId, butacaId, this.sessionId).catch(() => {});
    }
  }

  protected estadoDe(butaca: Butaca): string {
    if (this.vendidas().has(butaca.id)) return 'vendida';
    if (this.seleccionadas().has(butaca.id)) return 'seleccionada';
    if (this.reservasAjenas().has(butaca.id)) return 'ocupada';
    return butaca.tipo;
  }

  protected async toggleButaca(butaca: Butaca): Promise<void> {
    if (this.vendidas().has(butaca.id) || this.reservasAjenas().has(butaca.id)) return;

    const actuales = new Set(this.seleccionadas());
    const estabaSeleccionada = actuales.has(butaca.id);

    if (estabaSeleccionada) {
      actuales.delete(butaca.id);
    } else {
      actuales.add(butaca.id);
    }
    this.seleccionadas.set(actuales);

    try {
      if (estabaSeleccionada) {
        await this.butacasService.liberar(this.funcionId, butaca.id, this.sessionId);
      } else {
        await this.butacasService.reservar(this.funcionId, butaca.id, this.sessionId);
      }
    } catch (err) {
      const revertidas = new Set(this.seleccionadas());
      if (estabaSeleccionada) {
        revertidas.add(butaca.id);
      } else {
        revertidas.delete(butaca.id);
      }
      this.seleccionadas.set(revertidas);
      this.toastService.error(mensajeDeError(err, 'No se pudo actualizar la butaca.'));
      await this.actualizarEstadoOcupacion();
    }
  }

  protected cambiarCantidadProducto(productoId: string, delta: number): void {
    const actuales = new Map(this.cantidadesProductos());
    const nueva = Math.max(0, (actuales.get(productoId) ?? 0) + delta);
    actuales.set(productoId, nueva);
    this.cantidadesProductos.set(actuales);
  }

  protected cambiarCantidadCombo(comboId: string, delta: number): void {
    const actuales = new Map(this.cantidadesCombos());
    const nueva = Math.max(0, (actuales.get(comboId) ?? 0) + delta);
    actuales.set(comboId, nueva);
    this.cantidadesCombos.set(actuales);
  }

  private itemsCandyPdf(): ItemCandyBarPdf[] {
    const items: ItemCandyBarPdf[] = [];

    for (const producto of this.productosCandy()) {
      const cantidad = this.cantidadesProductos().get(producto.id) ?? 0;
      if (cantidad > 0) items.push({ nombre: producto.nombre, cantidad });
    }
    for (const combo of this.combosCandy()) {
      const cantidad = this.cantidadesCombos().get(combo.id) ?? 0;
      if (cantidad > 0) items.push({ nombre: combo.nombre, cantidad });
    }

    return items;
  }

  async confirmar(): Promise<void> {
    if (!this.puedeConfirmar()) return;

    const ventanaEntrada = window.open('', '_blank');

    this.procesando.set(true);
    const butacasElegidas = this.butacasSeleccionadas();
    const candyBar = this.itemsCandyPdf();

    const codigo = this.codigoCupon().trim();

    try {
      const resultado = await this.comprasService.confirmarCompra(
        this.funcionId,
        butacasElegidas.map((b) => b.id),
        this.sessionId,
        this.usarCuponBienvenida() && this.puedeUsarCupon() && !codigo,
        this.itemsCandySeleccionados(),
        codigo || null,
        this.usarCredito() && this.creditoDisponible() > 0,
      );

      this.seleccionadas.set(new Set());
      this.compraConfirmada.set({
        compraId: resultado.compraId,
        total: resultado.total,
        creditoUsado: resultado.creditoUsado,
        butacas: butacasElegidas.map((b) => ({ fila: b.fila, columna: b.columna })),
        candyBar,
      });

      await this.descargarPdf(ventanaEntrada);
      this.toastService.exito('¡Compra confirmada! Descargamos tu entrada en PDF.');

      if (this.authService.usuarioActual()) {
        await this.authService.refrescarUsuarioActual();
      }
    } catch (err) {
      ventanaEntrada?.close();
      this.toastService.error(mensajeDeError(err, 'No se pudo confirmar la compra.'));
      await this.actualizarEstadoOcupacion();
    } finally {
      this.procesando.set(false);
    }
  }

  async descargarPdf(ventana?: Window | null): Promise<void> {
    const ventanaEntrada = ventana === undefined ? window.open('', '_blank') : ventana;

    const compra = this.compraConfirmada();
    const pelicula = this.pelicula();
    const funcion = this.funcion();
    const sala = this.sala();

    if (!compra || !pelicula || !funcion || !sala) {
      ventanaEntrada?.close();
      return;
    }

    await generarEntradaPdf({
      compraId: compra.compraId,
      qrCodigo: compra.compraId,
      peliculaNombre: pelicula.nombre,
      funcionInicio: funcion.inicio,
      salaNombre: sala.nombre,
      butacas: compra.butacas,
      candyBar: compra.candyBar,
      total: compra.total,
      ventana: ventanaEntrada,
    });
  }

  private async cargar(): Promise<void> {
    try {
      const funcion = await this.funcionesService.obtenerPorId(this.funcionId);

      if (!funcion) {
        this.toastService.error('No se encontró la función.');
        this.router.navigateByUrl('/peliculas');
        return;
      }

      this.funcion.set(funcion);

      const [pelicula, sala] = await Promise.all([
        this.peliculasService.obtenerPorId(funcion.pelicula_id),
        this.salasService.obtenerPorId(funcion.sala_id),
      ]);

      this.pelicula.set(pelicula);
      this.sala.set(sala);

      if (pelicula) {
        this.precioUnitario.set(
          calcularPrecioVigente(
            funcion.precio_base,
            pelicula.preventa_apertura,
            pelicula.preventa_precio,
            pelicula.estreno_fecha,
            new Date(),
          ),
        );

        if (pelicula.restriccion_edad > 0) {
          this.toastService.info(
            `Esta función es +${pelicula.restriccion_edad}. Los menores deben ir acompañados de un adulto.`,
          );
        }
      }

      if (sala) {
        this.butacas.set(await this.butacasService.listarPorSala(sala.id));
      }

      const [productosCandy, combosCandy] = await Promise.all([
        this.candyBarService.listarProductosActivos(),
        this.candyBarService.listarCombosActivos(),
      ]);
      this.productosCandy.set(productosCandy);
      this.combosCandy.set(combosCandy);

      await this.cargarBufferConfig();
      await this.actualizarEstadoOcupacion();

      this.canal = this.butacasService.suscribirse(this.funcionId, () => {
        this.actualizarEstadoOcupacion();
      });

      this.intervalo = setInterval(() => this.actualizarEstadoOcupacion(), 30000);
    } catch (err) {
      this.toastService.error(mensajeDeError(err, 'No se pudo cargar la función.'));
    } finally {
      this.cargando.set(false);
    }
  }

  private async cargarBufferConfig(): Promise<void> {
    const { data } = await this.supabaseService.client
      .from('configuracion')
      .select('clave, valor')
      .in('clave', ['cupon_bienvenida_porcentaje', 'recargo_vip_porcentaje']);

    for (const fila of data ?? []) {
      if (fila.clave === 'cupon_bienvenida_porcentaje') this.porcentajeCupon.set(Number(fila.valor));
      if (fila.clave === 'recargo_vip_porcentaje') this.recargoVip.set(Number(fila.valor));
    }
  }

  protected async anotarseEnEspera(): Promise<void> {
    this.gestionandoEspera.set(true);

    try {
      const posicion = await this.listaEsperaService.anotarse(this.funcionId);
      this.toastService.exito(
        `Te anotamos en la lista de espera (posición ${posicion}). Te avisamos si se libera una butaca.`,
      );
      await this.actualizarEstadoOcupacion();
    } catch (err) {
      this.toastService.error(mensajeDeError(err, 'No se pudo anotarte en la lista de espera.'));
    } finally {
      this.gestionandoEspera.set(false);
    }
  }

  protected async salirDeEspera(): Promise<void> {
    const listaId = this.estadoEspera()?.lista_id;
    if (!listaId) return;

    this.gestionandoEspera.set(true);

    try {
      await this.listaEsperaService.salir(listaId);
      this.toastService.exito('Saliste de la lista de espera.');
      await this.actualizarEstadoOcupacion();
    } catch (err) {
      this.toastService.error(mensajeDeError(err, 'No se pudo salir de la lista de espera.'));
    } finally {
      this.gestionandoEspera.set(false);
    }
  }

  private async actualizarEstadoOcupacion(): Promise<void> {
    const [vendidas, reservas, espera] = await Promise.all([
      this.butacasService.listarVendidas(this.funcionId),
      this.butacasService.listarReservasVigentes(this.funcionId),
      this.listaEsperaService.estadoEnFuncion(this.funcionId).catch(() => null),
    ]);

    this.vendidas.set(vendidas);
    this.estadoEspera.set(espera);
    const butacaDeMiTurno = espera?.estado === 'notificado' ? espera.butaca_id : null;

    const ajenas = new Map<string, string>();
    for (const reserva of reservas) {
      if (reserva.session_id !== this.sessionId && reserva.butaca_id !== butacaDeMiTurno) {
        ajenas.set(reserva.butaca_id, reserva.session_id);
      }
    }
    this.reservasAjenas.set(ajenas);

    const seleccionValida = [...this.seleccionadas()].filter(
      (id) => !vendidas.has(id) && !ajenas.has(id),
    );
    if (seleccionValida.length !== this.seleccionadas().size) {
      this.seleccionadas.set(new Set(seleccionValida));
    }
  }
}
