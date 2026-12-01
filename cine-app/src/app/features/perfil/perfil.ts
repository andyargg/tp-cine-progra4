import { Component, computed, inject, signal } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { SupabaseService } from '../../core/services/supabase.service';
import { ComprasService } from '../../core/services/compras.service';
import { FuncionesService } from '../../core/services/funciones.service';
import { PeliculasService } from '../../core/services/peliculas.service';
import { SalasService } from '../../core/services/salas.service';
import { ButacasService } from '../../core/services/butacas.service';
import { CandyBarService } from '../../core/services/candy-bar.service';
import { RecompensasService } from '../../core/services/recompensas.service';
import { ListaEsperaService } from '../../core/services/lista-espera.service';
import { ToastService } from '../../core/services/toast.service';
import { calcularEdad } from '../../core/utils/edad.util';
import { generarCanjePdf, generarEntradaPdf } from '../../core/utils/entrada-pdf.util';
import { mensajeDeError } from '../../core/utils/error.util';
import { Canje, Compra, MiListaEspera, Recompensa } from '../../core/models/database.types';
import { SelectorFecha } from '../../shared/selector-fecha/selector-fecha';

type EstadoGuardado = 'inicial' | 'guardando' | 'guardado' | 'error';

@Component({
  selector: 'app-perfil',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, SelectorFecha],
  templateUrl: './perfil.html',
  styleUrl: './perfil.scss',
})
export class Perfil {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly supabaseService = inject(SupabaseService);
  private readonly comprasService = inject(ComprasService);
  private readonly funcionesService = inject(FuncionesService);
  private readonly peliculasService = inject(PeliculasService);
  private readonly salasService = inject(SalasService);
  private readonly butacasService = inject(ButacasService);
  private readonly candyBarService = inject(CandyBarService);
  private readonly recompensasService = inject(RecompensasService);
  private readonly listaEsperaService = inject(ListaEsperaService);
  private readonly toastService = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly usuario = this.authService.usuarioActual;
  protected readonly estado = signal<EstadoGuardado>('inicial');
  protected readonly misCompras = signal<Compra[]>([]);
  protected readonly cancelando = signal<string | null>(null);
  protected readonly recompensas = signal<Recompensa[]>([]);
  protected readonly misCanjes = signal<Canje[]>([]);
  protected readonly canjeando = signal<string | null>(null);
  protected readonly misListasEspera = signal<MiListaEspera[]>([]);
  protected readonly saliendoDeLista = signal<string | null>(null);
  protected readonly recompensasActivas = computed(() => this.recompensas().filter((r) => r.activa));

  protected readonly edad = computed(() => {
    const fechaNacimiento = this.usuario()?.fecha_nacimiento;
    return fechaNacimiento ? calcularEdad(fechaNacimiento) : null;
  });

  protected readonly form = this.fb.group({
    nombre: [this.usuario()?.nombre ?? '', Validators.required],
    apellido: [this.usuario()?.apellido ?? '', Validators.required],
    fechaNacimiento: [this.usuario()?.fecha_nacimiento ?? '', Validators.required],
  });

  constructor() {
    this.cargarCompras();
    this.cargarFidelizacion();
    this.cargarListasEspera();
  }

  private async cargarListasEspera(): Promise<void> {
    try {
      this.misListasEspera.set(await this.listaEsperaService.listarMias());
    } catch (err) {
      this.toastService.error(mensajeDeError(err, 'No se pudieron cargar tus listas de espera.'));
    }
  }

  async salirDeLista(lista: MiListaEspera): Promise<void> {
    this.saliendoDeLista.set(lista.id);

    try {
      await this.listaEsperaService.salir(lista.id);
      this.toastService.exito('Saliste de la lista de espera.');
      await this.cargarListasEspera();
    } catch (err) {
      this.toastService.error(mensajeDeError(err, 'No se pudo salir de la lista de espera.'));
    } finally {
      this.saliendoDeLista.set(null);
    }
  }

  protected turnoVigente(lista: MiListaEspera): boolean {
    return lista.estado === 'notificado' && !!lista.expira_at && new Date(lista.expira_at) > new Date();
  }

  comprarTurno(lista: MiListaEspera): void {
    this.router.navigate(['/funciones', lista.funcion_id, 'butacas']);
  }

  private async cargarCompras(): Promise<void> {
    this.misCompras.set(await this.comprasService.listarMisCompras());
  }

  private async cargarFidelizacion(): Promise<void> {
    const [recompensas, canjes] = await Promise.all([
      this.recompensasService.listarTodas(),
      this.recompensasService.listarMisCanjes(),
    ]);

    this.recompensas.set(recompensas);
    this.misCanjes.set(canjes);
  }

  protected nombreRecompensa(recompensaId: string): string {
    return this.recompensas().find((r) => r.id === recompensaId)?.nombre ?? 'Recompensa';
  }

  async canjear(recompensa: Recompensa): Promise<void> {
    const usuarioActual = this.usuario();
    if (!usuarioActual || usuarioActual.puntos_acumulados < recompensa.costo_puntos) return;

    const ventana = window.open('', '_blank');
    this.canjeando.set(recompensa.id);

    try {
      const canjeId = await this.recompensasService.canjear(recompensa.id);
      await generarCanjePdf({
        canjeId,
        recompensaNombre: recompensa.nombre,
        puntosUsados: recompensa.costo_puntos,
        fecha: new Date().toISOString(),
        ventana,
      });
      this.toastService.exito(`Canjeaste "${recompensa.nombre}". Presentá el QR en el cine para retirarlo.`);
      await Promise.all([this.cargarFidelizacion(), this.authService.refrescarUsuarioActual()]);
    } catch (err) {
      ventana?.close();
      this.toastService.error(mensajeDeError(err, 'No se pudo canjear la recompensa.'));
    } finally {
      this.canjeando.set(null);
    }
  }

  async descargarCanje(canje: Canje): Promise<void> {
    const ventana = window.open('', '_blank');

    try {
      await generarCanjePdf({
        canjeId: canje.id,
        recompensaNombre: this.nombreRecompensa(canje.recompensa_id),
        puntosUsados: canje.puntos_usados,
        fecha: canje.created_at,
        ventana,
      });
    } catch (err) {
      ventana?.close();
      this.toastService.error(mensajeDeError(err, 'No se pudo generar el QR del canje.'));
    }
  }

  async guardar(): Promise<void> {
    const usuarioActual = this.usuario();

    if (this.form.invalid || !usuarioActual) {
      this.form.markAllAsTouched();
      return;
    }

    const { nombre, apellido, fechaNacimiento } = this.form.getRawValue();
    this.estado.set('guardando');

    const { error } = await this.supabaseService.client
      .from('usuarios')
      .update({ nombre, apellido, fecha_nacimiento: fechaNacimiento })
      .eq('id', usuarioActual.id);

    if (error) {
      this.estado.set('error');
      return;
    }

    await this.authService.refrescarUsuarioActual();
    this.estado.set('guardado');
  }

  async cancelar(compra: Compra): Promise<void> {
    this.cancelando.set(compra.id);

    try {
      await this.comprasService.cancelarCompra(compra.id);
      this.toastService.exito('Compra cancelada, el crédito ya está disponible en tu cuenta.');
      await Promise.all([this.cargarCompras(), this.authService.refrescarUsuarioActual()]);
    } catch (err) {
      this.toastService.error(mensajeDeError(err, 'No se pudo cancelar la compra.'));
    } finally {
      this.cancelando.set(null);
    }
  }

  async reubicar(compra: Compra): Promise<void> {
    try {
      const entradas = await this.comprasService.listarEntradasDeCompra(compra.id);
      const funcion = entradas.length > 0
        ? await this.funcionesService.obtenerPorId(entradas[0].funcion_id)
        : null;

      if (!funcion) {
        this.toastService.error('No se encontró la función de esta compra.');
        return;
      }

      this.router.navigate(['/peliculas', funcion.pelicula_id], { queryParams: { reubicar: 1 } });
    } catch (err) {
      this.toastService.error(mensajeDeError(err, 'No se pudo abrir la reubicación.'));
    }
  }

  async descargarEntrada(compra: Compra): Promise<void> {
    const ventana = window.open('', '_blank');

    try {
      const entradas = await this.comprasService.listarEntradasDeCompra(compra.id);
      if (entradas.length === 0) {
        ventana?.close();
        this.toastService.error('Esta compra no tiene entradas asociadas.');
        return;
      }

      const funcion = await this.funcionesService.obtenerPorId(entradas[0].funcion_id);
      if (!funcion) {
        ventana?.close();
        return;
      }

      const [pelicula, sala, butacas, productosCompra] = await Promise.all([
        this.peliculasService.obtenerPorId(funcion.pelicula_id),
        this.salasService.obtenerPorId(funcion.sala_id),
        this.butacasService.obtenerPorIds(entradas.map((e) => e.butaca_id)),
        this.comprasService.listarProductosDeCompra(compra.id),
      ]);

      if (!pelicula || !sala) {
        ventana?.close();
        return;
      }

      const candyBar = await this.candyBarService.nombrarItemsDeCompra(productosCompra);

      await generarEntradaPdf({
        compraId: compra.id,
        qrCodigo: compra.id,
        peliculaNombre: pelicula.nombre,
        funcionInicio: funcion.inicio,
        salaNombre: sala.nombre,
        butacas: butacas.map((b) => ({ fila: b.fila, columna: b.columna })),
        candyBar,
        total: compra.total,
        ventana,
      });
    } catch (err) {
      ventana?.close();
      this.toastService.error(mensajeDeError(err, 'No se pudo generar el PDF.'));
    }
  }
}
