import { Component, inject, signal } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, FormControl, Validators } from '@angular/forms';
import { RolesService } from '../../../core/services/roles.service';
import { ToastService } from '../../../core/services/toast.service';
import { mensajeDeError } from '../../../core/utils/error.util';
import { PERMISOS_ADMIN, PermisoAdmin, Rol } from '../../../core/models/permisos';
import { Usuario } from '../../../core/models/database.types';

@Component({
  selector: 'app-roles-admin',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './roles-admin.html',
  styleUrl: './roles-admin.scss',
})
export class RolesAdmin {
  private readonly fb = inject(FormBuilder);
  private readonly rolesService = inject(RolesService);
  private readonly toastService = inject(ToastService);

  protected readonly permisosDisponibles = PERMISOS_ADMIN;
  protected readonly roles = signal<Rol[]>([]);
  protected readonly usuarios = signal<Usuario[]>([]);
  protected readonly cargando = signal(true);
  protected readonly creando = signal(false);
  protected readonly guardando = signal<string | null>(null);

  protected readonly form = this.fb.group({
    nombre: ['', [Validators.required, Validators.maxLength(50)]],
    permisos: this.fb.array<FormControl<boolean>>(
      PERMISOS_ADMIN.map(() => this.fb.control(false, { nonNullable: true })),
    ),
  });

  protected get permisosArray() {
    return this.form.controls.permisos;
  }

  constructor() {
    this.cargar();
  }

  private async cargar(): Promise<void> {
    try {
      const [roles, usuarios] = await Promise.all([
        this.rolesService.listar(),
        this.rolesService.listarUsuarios(),
      ]);
      this.roles.set(roles);
      this.usuarios.set(usuarios);
    } catch (err) {
      this.toastService.error(mensajeDeError(err, 'No se pudieron cargar los roles.'));
    } finally {
      this.cargando.set(false);
    }
  }

  protected etiqueta(permiso: PermisoAdmin): string {
    return PERMISOS_ADMIN.find((p) => p.valor === permiso)?.etiqueta ?? permiso;
  }

  async crear(): Promise<void> {
    const { nombre, permisos } = this.form.getRawValue();
    const seleccionados = PERMISOS_ADMIN.filter((_, i) => permisos[i]).map((p) => p.valor);

    if (this.form.invalid || !nombre?.trim()) {
      this.form.markAllAsTouched();
      this.toastService.error('Ingresá un nombre para el rol.');
      return;
    }

    if (seleccionados.length === 0) {
      this.toastService.error('Elegí al menos una sección del panel.');
      return;
    }

    this.creando.set(true);

    try {
      await this.rolesService.crear(nombre, seleccionados);
      this.form.reset({ nombre: '', permisos: PERMISOS_ADMIN.map(() => false) });
      this.toastService.exito(`Rol "${nombre.trim()}" creado.`);
      await this.cargar();
    } catch (err) {
      this.toastService.error(mensajeDeError(err, 'No se pudo crear el rol.'));
    } finally {
      this.creando.set(false);
    }
  }

  async alternarPermiso(rol: Rol, permiso: PermisoAdmin, evento: Event): Promise<void> {
    const casilla = evento.target as HTMLInputElement;
    const teniaPermiso = rol.permisos.includes(permiso);
    const permisos = teniaPermiso
      ? rol.permisos.filter((p) => p !== permiso)
      : [...rol.permisos, permiso];

    if (permisos.length === 0) {
      casilla.checked = teniaPermiso;
      this.toastService.error('Un rol tiene que tener al menos una sección. Si no lo necesitás, eliminalo.');
      return;
    }

    this.guardando.set(rol.id);

    try {
      await this.rolesService.actualizarPermisos(rol.id, permisos);
      await this.cargar();
    } catch (err) {
      casilla.checked = teniaPermiso;
      this.toastService.error(mensajeDeError(err, 'No se pudo actualizar el rol.'));
    } finally {
      this.guardando.set(null);
    }
  }

  async eliminar(rol: Rol): Promise<void> {
    if (!confirm(`¿Eliminar el rol "${rol.nombre}"? Los usuarios que lo tengan pierden esos accesos.`)) {
      return;
    }

    this.guardando.set(rol.id);

    try {
      await this.rolesService.eliminar(rol.id);
      this.toastService.exito('Rol eliminado.');
      await this.cargar();
    } catch (err) {
      this.toastService.error(mensajeDeError(err, 'No se pudo eliminar el rol.'));
    } finally {
      this.guardando.set(null);
    }
  }

  async asignar(usuario: Usuario, evento: Event): Promise<void> {
    const selector = evento.target as HTMLSelectElement;
    const rolId = selector.value || null;
    this.guardando.set(usuario.id);

    try {
      await this.rolesService.asignar(usuario.id, rolId);
      const rol = this.roles().find((r) => r.id === rolId);
      this.toastService.exito(
        rol ? `${usuario.email} ahora tiene el rol "${rol.nombre}".` : `${usuario.email} ya no tiene rol asignado.`,
      );
      await this.cargar();
    } catch (err) {
      selector.value = usuario.rol_personalizado_id ?? '';
      this.toastService.error(mensajeDeError(err, 'No se pudo asignar el rol.'));
    } finally {
      this.guardando.set(null);
    }
  }
}
