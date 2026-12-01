import { Component, inject, signal } from '@angular/core';
import {
  ReactiveFormsModule,
  FormBuilder,
  FormControl,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { PeliculasService } from '../../../core/services/peliculas.service';
import { PropuestasService } from '../../../core/services/propuestas.service';
import { ToastService } from '../../../core/services/toast.service';
import { mensajeDeError } from '../../../core/utils/error.util';
import { FormatoPelicula, Genero } from '../../../core/models/database.types';
import { SelectorFecha } from '../../../shared/selector-fecha/selector-fecha';

@Component({
  selector: 'app-pelicula-form',
  standalone: true,
  imports: [ReactiveFormsModule, SelectorFecha],
  templateUrl: './pelicula-form.html',
  styleUrl: './pelicula-form.scss',
})
export class PeliculaForm {
  private readonly fb = inject(FormBuilder);
  private readonly peliculasService = inject(PeliculasService);
  private readonly propuestasService = inject(PropuestasService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toastService = inject(ToastService);

  protected readonly generos = signal<Genero[]>([]);
  protected readonly cargando = signal(true);
  protected readonly guardando = signal(false);
  protected readonly esEdicion = signal(false);
  protected readonly propuestaTitulo = signal<string | null>(null);

  private peliculaId: string | null = null;
  private propuestaId: string | null = null;

  protected readonly form = this.fb.group({
    nombre: ['', Validators.required],
    imagen_url: [''],
    sinopsis: [''],
    duracion_minutos: [90, [Validators.required, Validators.min(1)]],
    formato: ['2D' as FormatoPelicula, Validators.required],
    idioma: ['Castellano', Validators.required],
    restriccion_edad: [0, Validators.required],
    estreno_fecha: [''],
    preventa_habilitada: [false],
    preventa_precio: [null as number | null, Validators.min(1)],
    preventa_dias: [7, [Validators.min(1), Validators.max(30)]],
    generos: this.fb.array<FormControl<boolean>>([]),
  });

  protected get generosArray() {
    return this.form.controls.generos;
  }

  constructor() {
    this.inicializar();
  }

  private async inicializar(): Promise<void> {
    const generos = await this.peliculasService.listarGeneros();
    this.generos.set(generos);
    generos.forEach(() => this.generosArray.push(this.fb.control(false, { nonNullable: true })));

    const id = this.route.snapshot.paramMap.get('id');

    if (id) {
      this.peliculaId = id;
      this.esEdicion.set(true);
      const pelicula = await this.peliculasService.obtenerPorId(id);

      if (pelicula) {
        this.form.patchValue({
          nombre: pelicula.nombre,
          imagen_url: pelicula.imagen_url ?? '',
          sinopsis: pelicula.sinopsis ?? '',
          duracion_minutos: pelicula.duracion_minutos,
          formato: pelicula.formato,
          idioma: pelicula.idioma,
          restriccion_edad: pelicula.restriccion_edad,
          estreno_fecha: pelicula.estreno_fecha ?? '',
          preventa_habilitada: !!pelicula.preventa_apertura,
          preventa_precio: pelicula.preventa_precio,
          preventa_dias: this.diasDePreventa(pelicula.estreno_fecha, pelicula.preventa_apertura),
        });

        const idsSeleccionados = new Set(pelicula.generos.map((g) => g.id));
        generos.forEach((genero, i) =>
          this.generosArray.at(i).setValue(idsSeleccionados.has(genero.id)),
        );
      }
    } else {
      await this.precargarPropuesta(this.route.snapshot.queryParamMap.get('propuesta'));
    }

    this.cargando.set(false);
  }

  private async precargarPropuesta(propuestaId: string | null): Promise<void> {
    if (!propuestaId) return;

    try {
      const propuesta = await this.propuestasService.obtenerPorId(propuestaId);

      if (!propuesta || propuesta.estado !== 'pendiente') {
        this.toastService.error('La propuesta ya fue resuelta o no existe.');
        this.router.navigateByUrl('/admin/propuestas');
        return;
      }

      this.propuestaId = propuesta.id;
      this.propuestaTitulo.set(propuesta.titulo);
      this.form.patchValue({ nombre: propuesta.titulo, sinopsis: propuesta.descripcion });
    } catch (err) {
      this.toastService.error(mensajeDeError(err, 'No se pudo cargar la propuesta.'));
      this.router.navigateByUrl('/admin/propuestas');
    }
  }

  private diasDePreventa(estreno: string | null, apertura: string | null): number {
    if (!estreno || !apertura) return 7;
    const diferencia = new Date(`${estreno}T00:00:00`).getTime() - new Date(apertura).getTime();
    return Math.max(1, Math.round(diferencia / (24 * 60 * 60 * 1000)));
  }

  async guardar(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.toastService.error('Revisá los campos del formulario.');
      return;
    }

    const preventa = this.form.getRawValue();
    if (preventa.preventa_habilitada) {
      if (!preventa.estreno_fecha) {
        this.toastService.error('Para habilitar la preventa cargá la fecha de estreno.');
        return;
      }
      if (!preventa.preventa_precio || preventa.preventa_precio <= 0) {
        this.toastService.error('Ingresá el precio especial de preventa.');
        return;
      }
      if (!preventa.preventa_dias || preventa.preventa_dias < 1 || preventa.preventa_dias > 30) {
        this.toastService.error('Los días de preventa deben estar entre 1 y 30.');
        return;
      }
    }

    this.guardando.set(true);

    const valores = this.form.getRawValue();
    const generoIds = this.generos()
      .filter((_, i) => valores.generos[i])
      .map((g) => g.id);

    const datos = {
      nombre: valores.nombre!,
      imagen_url: valores.imagen_url || null,
      sinopsis: valores.sinopsis || null,
      duracion_minutos: valores.duracion_minutos!,
      formato: valores.formato!,
      idioma: valores.idioma!,
      restriccion_edad: valores.restriccion_edad!,
      estreno_fecha: valores.estreno_fecha || null,
      preventa_apertura:
        valores.preventa_habilitada && valores.estreno_fecha
          ? new Date(
              new Date(`${valores.estreno_fecha}T00:00:00`).getTime() -
                valores.preventa_dias! * 24 * 60 * 60 * 1000,
            ).toISOString()
          : null,
      preventa_precio: valores.preventa_habilitada ? valores.preventa_precio : null,
    };

    try {
      if (this.peliculaId) {
        await this.peliculasService.actualizar(this.peliculaId, datos, generoIds);
      } else {
        if (this.propuestaId) {
          const propuesta = await this.propuestasService.obtenerPorId(this.propuestaId);
          if (!propuesta || propuesta.estado !== 'pendiente') {
            this.toastService.error('La propuesta ya fue resuelta por otro administrador.');
            this.router.navigateByUrl('/admin/propuestas');
            return;
          }
        }

        const nuevaId = await this.peliculasService.crear(datos, generoIds);

        if (this.propuestaId) {
          try {
            await this.propuestasService.aceptar(this.propuestaId, nuevaId);
          } catch (err) {
            this.toastService.error(
              mensajeDeError(err, 'La película se creó pero no se pudo marcar la propuesta como aceptada.'),
            );
            this.router.navigate(['/admin/peliculas', nuevaId, 'editar']);
            return;
          }
        }
      }

      this.toastService.exito(`"${datos.nombre}" guardada.`);
      this.router.navigateByUrl('/admin/peliculas');
    } catch (err) {
      this.toastService.error(
        mensajeDeError(err, 'No se pudo guardar la película.'),
      );
      this.guardando.set(false);
    }
  }
}
