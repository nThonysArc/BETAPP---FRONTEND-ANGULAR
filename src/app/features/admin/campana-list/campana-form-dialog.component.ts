import { Component, inject } from '@angular/core';
import { CALENDARIO_EN_ESPANOL } from '../../../core/config/calendario-es';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatButtonModule } from '@angular/material/button';

import { Campana, CampanaRequest } from '../../../core/models/campana.model';
import { Producto } from '../../../core/models/producto.model';
import { Sede } from '../../../core/models/sede.model';
import { fromIsoDateString, toIsoDateString } from '../../../core/utils/date.util';

export interface CampanaFormDialogData {
  campana: Campana | null; // null = creando nueva, con valor = editando
  productos: Producto[];
  /** Sedes activas a las que el usuario tiene acceso. */
  sedes: Sede[];
}

@Component({
  selector: 'app-campana-form-dialog',
  standalone: true,
  providers: [CALENDARIO_EN_ESPANOL],
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatDatepickerModule,
    MatButtonModule
  ],
  templateUrl: './campana-form-dialog.component.html',
  styles: [`
    .form-grid {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding-top: 8px;
    }
  `]
})
export class CampanaFormDialogComponent {
  /** Evita que un anio mal escrito (por ejemplo "26") se guarde como el anio 26. */
  readonly fechaMinima = new Date(2000, 0, 1);
  private readonly fb = inject(FormBuilder);
  private readonly dialogRef = inject(MatDialogRef<CampanaFormDialogComponent>);
  readonly data = inject<CampanaFormDialogData>(MAT_DIALOG_DATA);

  readonly esEdicion = this.data.campana !== null;

  /** Al editar, la sede actual se muestra aunque haya sido desactivada. */
  readonly sedes: { id: number; nombre: string }[] = this.opcionesDeSede();

  readonly form = this.fb.group({
    sedeId: [
      this.data.campana?.sedeId ?? (this.data.sedes.length === 1 ? this.data.sedes[0].id : null),
      Validators.required
    ],
    productoId: [this.data.campana?.productoId ?? null, Validators.required],
    nombre: [this.data.campana?.nombre ?? '', Validators.required],
    anio: [this.data.campana?.anio ?? new Date().getFullYear(), Validators.required],
    fechaInicio: [
      this.data.campana ? fromIsoDateString(this.data.campana.fechaInicio) : null,
      Validators.required
    ],
    fechaFin: [this.data.campana?.fechaFin ? fromIsoDateString(this.data.campana.fechaFin) : null]
  });

  private opcionesDeSede(): { id: number; nombre: string }[] {
    const opciones: { id: number; nombre: string }[] = [...this.data.sedes];
    const c = this.data.campana;
    if (c?.sedeId && !opciones.some((s) => s.id === c.sedeId)) {
      opciones.push({ id: c.sedeId, nombre: c.sedeNombre ?? `Sede ${c.sedeId}` });
    }
    return opciones;
  }

  guardar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();

    const request: CampanaRequest = {
      productoId: raw.productoId!,
      sedeId: raw.sedeId!,
      nombre: raw.nombre!,
      anio: raw.anio!,
      fechaInicio: toIsoDateString(raw.fechaInicio!),
      fechaFin: raw.fechaFin ? toIsoDateString(raw.fechaFin) : null
    };

    this.dialogRef.close(request);
  }

  cancelar(): void {
    this.dialogRef.close(null);
  }
}
