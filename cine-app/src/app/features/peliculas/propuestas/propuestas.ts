import { Component, computed, inject, signal } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { PropuestasService } from '../../../core/services/propuestas.service';
import { ToastService } from '../../../core/services/toast.service';
import { mensajeDeError } from '../../../core/utils/error.util';
import { PropuestaPelicula } from '../../../core/models/database.types';

@Component({
  selector: 'app-propuestas',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe],
  templateUrl: './propuestas.html',
  styleUrl: './propuestas.scss',
})
export class Propuestas {
  private readonly fb = inject(FormBuilder);
  private readonly propuestasService = inject(PropuestasService);
  private readonly toastService = inject(ToastService);

  protected readonly misPropuestas = signal<PropuestaPelicula[]>([]);
  protected readonly cargando = signal(true);
  protected readonly enviando = signal(false);
  protected readonly errorCarga = signal(false);
  protected readonly tienePendiente = computed(() =>
    this.misPropuestas().some((p) => p.estado === 'pendiente'),
  );

  protected readonly form = this.fb.group({
    titulo: ['', [Validators.required, Validators.maxLength(150)]],
    descripcion: ['', [Validators.required, Validators.maxLength(1000)]],
    motivo: ['', [Validators.required, Validators.maxLength(1000)]],
  });

  constructor() {
    this.cargar();
  }

  protected async cargar(): Promise<void> {
    this.errorCarga.set(false);

    try {
      this.misPropuestas.set(await this.propuestasService.listarMias());
    } catch (err) {
      this.errorCarga.set(true);
      this.toastService.error(mensajeDeError(err, 'No se pudieron cargar tus propuestas.'));
    } finally {
      this.cargando.set(false);
    }
  }

  protected mostrarError(campo: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[campo];
    return control.invalid && control.touched;
  }

  async enviar(): Promise<void> {
    const { titulo, descripcion, motivo } = this.form.getRawValue();

    if (this.form.invalid || !titulo?.trim() || !descripcion?.trim() || !motivo?.trim()) {
      this.form.markAllAsTouched();
      this.toastService.error('Completá los tres campos de la propuesta.');
      return;
    }

    this.enviando.set(true);

    try {
      await this.propuestasService.proponer(titulo, descripcion, motivo);
      this.form.reset();
      this.toastService.exito('¡Gracias! Recibimos tu propuesta.');
      await this.cargar();
    } catch (err) {
      this.toastService.error(mensajeDeError(err, 'No se pudo enviar la propuesta.'));
    } finally {
      this.enviando.set(false);
    }
  }
}
