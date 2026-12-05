import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Observable } from 'rxjs';

import { LayoutAvance, NOMBRES_LAYOUT, Planta } from '../../../core/models/planta.model';
import { Sede } from '../../../core/models/sede.model';
import { PlantaService } from '../../../core/services/planta.service';

/** Plantas de proceso de una sede (Fresco, Congelado...). Solo super admin. */
@Component({
  selector: 'app-plantas-dialog',
  standalone: true,
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule, MatSelectModule],
  template: `
    <h2 mat-dialog-title>Plantas de {{ sede.nombre }}</h2>
    <mat-dialog-content>
      <p class="ayuda">La activa con el número de orden más bajo es la principal; las demás se resaltan en el avance.</p>
      @for (p of plantas(); track p.id) {
        <div class="fila" [class.inactiva]="!p.activa">
          <span class="nombre">{{ p.orden }}. {{ p.nombre }}{{ p.principal ? ' (principal)' : '' }} · {{ nombreLayout(p.layout) }}{{ p.activa ? '' : ' (inactiva)' }}</span>
          <button mat-icon-button type="button" (click)="editar(p)" title="Editar"><mat-icon>edit</mat-icon></button>
          @if (p.activa) {
            <button mat-icon-button type="button" (click)="desactivar(p)" title="Desactivar"><mat-icon>block</mat-icon></button>
          } @else {
            <button mat-icon-button type="button" (click)="reactivar(p)" title="Reactivar"><mat-icon>restart_alt</mat-icon></button>
          }
        </div>
      }
      @if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      }
      <form class="alta" (ngSubmit)="guardar()">
        <mat-form-field appearance="outline">
          <mat-label>{{ editando() ? 'Nuevo nombre' : 'Nueva planta' }}</mat-label>
          <input matInput name="nombre" maxlength="60" [(ngModel)]="nombre" placeholder="Ej: Congelado" />
        </mat-form-field>
        <mat-form-field appearance="outline" class="orden">
          <mat-label>Orden</mat-label>
          <input matInput type="number" name="orden" min="1" [(ngModel)]="orden" />
        </mat-form-field>
        <mat-form-field appearance="outline" class="layout">
          <mat-label>Formato del avance</mat-label>
          <mat-select name="layout" [(ngModel)]="layout">
            @for (l of layouts; track l) {
              <mat-option [value]="l">{{ nombreLayout(l) }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline" class="mensaje">
          <mat-label>Mensaje al compartir (opcional)</mat-label>
          <textarea matInput name="mensaje" rows="2" maxlength="300" [(ngModel)]="mensajePlantilla"
                    placeholder="{saludo}, se envía avance de Selección Vid {planta} - {sede}:&#10;{hora}"></textarea>
          <mat-hint>Variables: {{ '{saludo} {hora} {planta} {sede} {fecha} {producto}' }}. Vacío = mensaje por defecto.</mat-hint>
        </mat-form-field>
        <button mat-flat-button color="primary" type="submit" [disabled]="!valido || guardando()">
          {{ editando() ? 'Guardar' : 'Agregar' }}
        </button>
        @if (editando()) {
          <button mat-button type="button" (click)="limpiar()">Cancelar</button>
        }
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cerrar</button>
    </mat-dialog-actions>
  `,
  styles: [`
    .ayuda { margin-top: 0; opacity: 0.75; }
    .fila { display: flex; align-items: center; gap: 4px; }
    .nombre { flex: 1; }
    .inactiva .nombre { opacity: 0.6; }
    .alta { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 12px; }
    .orden { width: 90px; }
    .layout { min-width: 230px; }
    .mensaje { width: 100%; }
    .error { color: var(--mat-sys-error, #b3261e); }
  `]
})
export class PlantasDialogComponent {
  private readonly servicio = inject(PlantaService);
  readonly sede = inject<Sede>(MAT_DIALOG_DATA);

  readonly plantas = signal<Planta[]>([]);
  readonly editando = signal<Planta | null>(null);
  readonly guardando = signal(false);
  readonly error = signal<string | null>(null);
  nombre = '';
  orden = 1;
  layout: LayoutAvance = 'META_PROCESO';
  mensajePlantilla = '';
  readonly layouts: LayoutAvance[] = ['INGRESOS_STOCK', 'META_PROCESO'];

  nombreLayout(l: LayoutAvance | undefined): string {
    return NOMBRES_LAYOUT[l ?? 'INGRESOS_STOCK'];
  }

  constructor() {
    this.cargar();
  }

  get valido(): boolean {
    return !!this.nombre.trim() && Number.isInteger(this.orden) && this.orden >= 1;
  }

  guardar(): void {
    if (!this.valido || this.guardando()) return;
    const actual = this.editando();
    const request = {
      sedeId: this.sede.id, nombre: this.nombre.trim(), orden: this.orden,
      layout: this.layout, mensajePlantilla: this.mensajePlantilla.trim() || null
    };
    this.ejecutar(actual ? this.servicio.actualizar(actual.id, request) : this.servicio.crear(request), () => this.limpiar());
  }

  editar(p: Planta): void {
    this.editando.set(p);
    this.nombre = p.nombre;
    this.orden = p.orden;
    this.layout = p.layout ?? 'INGRESOS_STOCK';
    this.mensajePlantilla = p.mensajePlantilla ?? '';
  }

  limpiar(): void {
    this.editando.set(null);
    this.nombre = '';
    this.mensajePlantilla = '';
    this.orden = this.siguienteOrden();
    this.layout = this.plantas().length ? 'META_PROCESO' : 'INGRESOS_STOCK';
  }

  desactivar(p: Planta): void {
    this.ejecutar(this.servicio.desactivar(p.id));
  }

  reactivar(p: Planta): void {
    this.ejecutar(this.servicio.reactivar(p.id));
  }

  private siguienteOrden(): number {
    return Math.max(0, ...this.plantas().map((p) => p.orden)) + 1;
  }

  private ejecutar(operacion: Observable<unknown>, despues?: () => void): void {
    this.guardando.set(true);
    this.error.set(null);
    operacion.subscribe({
      next: () => {
        this.guardando.set(false);
        this.cargar(despues);
      },
      error: (e) => {
        this.guardando.set(false);
        this.error.set(e?.error?.message ?? 'No se pudo guardar la planta');
      }
    });
  }

  private cargar(despues?: () => void): void {
    this.servicio.listar(this.sede.id, true).subscribe({
      next: (plantas) => {
        this.plantas.set(plantas);
        despues?.();
        if (!this.editando() && !this.nombre) this.orden = this.siguienteOrden();
      },
      error: () => this.error.set('No se pudieron cargar las plantas')
    });
  }
}
