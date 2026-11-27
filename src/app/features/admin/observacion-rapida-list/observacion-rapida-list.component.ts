import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Observable } from 'rxjs';

import { ObservacionRapida } from '../../../core/models/observacion-rapida.model';
import { Producto } from '../../../core/models/producto.model';
import { ObservacionRapidaService } from '../../../core/services/observacion-rapida.service';
import { ProductoService } from '../../../core/services/producto.service';
import { ConfirmDialogComponent } from '../../../shared/confirm-dialog/confirm-dialog.component';
import { LoadingSpinnerComponent } from '../../../shared/loading-spinner/loading-spinner.component';

/** Catalogo por cultivo de los botones de observacion que aparecen al registrar un corte. */
@Component({
  selector: 'app-observacion-rapida-list',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    MatTableModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatDialogModule,
    MatSnackBarModule,
    LoadingSpinnerComponent
  ],
  template: `
    <mat-toolbar color="primary">
      <button mat-icon-button (click)="volver()" aria-label="Volver"><mat-icon>arrow_back</mat-icon></button>
      <span>Observaciones rápidas</span>
    </mat-toolbar>

    <div class="contenido">
      <mat-form-field appearance="outline">
        <mat-label>Cultivo</mat-label>
        <mat-select [value]="productoId()" (selectionChange)="elegirProducto($event.value)">
          @for (p of productos(); track p.id) {
            <mat-option [value]="p.id">{{ p.nombre }}</mat-option>
          }
        </mat-select>
      </mat-form-field>

      @if (productoId() !== null) {
        <form class="acciones-header" [formGroup]="form" (ngSubmit)="guardar()">
          <mat-form-field appearance="outline">
            <mat-label>Botón</mat-label>
            <input matInput formControlName="etiqueta" maxlength="30" placeholder="Ej: 8.2 kg" />
          </mat-form-field>
          <mat-form-field appearance="outline" class="campo-texto">
            <mat-label>Texto que se agrega</mat-label>
            <input matInput formControlName="texto" maxlength="200" placeholder="Ej: Trabajando presentación 8.2 KG" />
          </mat-form-field>
          <button mat-flat-button color="primary" type="submit" [disabled]="form.invalid || guardando()">
            {{ editando() ? 'Guardar' : 'Agregar' }}
          </button>
          @if (editando()) {
            <button mat-button type="button" (click)="limpiar()">Cancelar</button>
          }
        </form>

        @if (cargando()) {
          <app-loading-spinner mensaje="Cargando observaciones..." />
        } @else if (observaciones().length === 0) {
          <p>Este cultivo todavía no tiene observaciones rápidas.</p>
        } @else {
          <table mat-table [dataSource]="observaciones()" class="tabla tabla-apilada">
            <ng-container matColumnDef="etiqueta">
              <th mat-header-cell *matHeaderCellDef>Botón</th>
              <td mat-cell *matCellDef="let o" data-label="Botón" data-titulo>{{ o.etiqueta }}</td>
            </ng-container>
            <ng-container matColumnDef="texto">
              <th mat-header-cell *matHeaderCellDef>Texto</th>
              <td mat-cell *matCellDef="let o" data-label="Texto">{{ o.texto }}</td>
            </ng-container>
            <ng-container matColumnDef="acciones">
              <th mat-header-cell *matHeaderCellDef>Acciones</th>
              <td mat-cell *matCellDef="let o" data-acciones>
                <button mat-icon-button (click)="editar(o)" title="Editar"><mat-icon>edit</mat-icon></button>
                <button mat-icon-button (click)="eliminar(o)" title="Eliminar"><mat-icon>delete</mat-icon></button>
              </td>
            </ng-container>
            <tr mat-header-row *matHeaderRowDef="columnas"></tr>
            <tr mat-row *matRowDef="let row; columns: columnas;"></tr>
          </table>
        }
      }
    </div>
  `,
  styles: [`.campo-texto { flex: 1 1 280px; }`]
})
export class ObservacionRapidaListComponent {
  private readonly servicio = inject(ObservacionRapidaService);
  private readonly productoService = inject(ProductoService);
  private readonly fb = inject(FormBuilder);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly router = inject(Router);

  readonly columnas = ['etiqueta', 'texto', 'acciones'];
  readonly productos = signal<Producto[]>([]);
  readonly productoId = signal<number | null>(null);
  readonly observaciones = signal<ObservacionRapida[]>([]);
  readonly cargando = signal(false);
  readonly guardando = signal(false);
  readonly editando = signal<ObservacionRapida | null>(null);

  readonly form = this.fb.nonNullable.group({
    etiqueta: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(30)]],
    texto: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(200)]]
  });

  constructor() {
    this.productoService.listar().subscribe({
      next: (productos) => {
        this.productos.set(productos);
        if (productos.length === 1) this.elegirProducto(productos[0].id);
      },
      error: () => this.avisar('Error al cargar los cultivos')
    });
  }

  elegirProducto(id: number): void {
    this.productoId.set(id);
    this.limpiar();
    this.cargar();
  }

  guardar(): void {
    const productoId = this.productoId();
    if (productoId === null || this.form.invalid || this.guardando()) return;
    const { etiqueta, texto } = this.form.getRawValue();
    const request = { productoId, etiqueta: etiqueta.trim(), texto: texto.trim() };
    const actual = this.editando();
    this.guardando.set(true);
    this.ejecutar(
      actual ? this.servicio.actualizar(actual.id, request) : this.servicio.crear(request),
      actual ? 'Observación actualizada' : 'Observación agregada',
      () => this.limpiar()
    );
  }

  editar(o: ObservacionRapida): void {
    this.editando.set(o);
    this.form.setValue({ etiqueta: o.etiqueta, texto: o.texto });
  }

  limpiar(): void {
    this.editando.set(null);
    this.form.reset();
  }

  eliminar(o: ObservacionRapida): void {
    this.dialog
      .open(ConfirmDialogComponent, {
        width: '400px',
        data: {
          titulo: 'Eliminar observación rápida',
          mensaje: `¿Eliminar el botón "${o.etiqueta}"? Los cortes ya registrados conservan su texto.`,
          textoConfirmar: 'Eliminar',
          color: 'warn'
        }
      })
      .afterClosed()
      .subscribe((confirmado: boolean) => {
        if (!confirmado) return;
        if (this.editando()?.id === o.id) this.limpiar();
        this.ejecutar(this.servicio.eliminar(o.id), 'Observación eliminada');
      });
  }

  volver(): void {
    this.router.navigate(['/']);
  }

  private ejecutar(operacion: Observable<unknown>, exito: string, despues?: () => void): void {
    operacion.subscribe({
      next: () => {
        this.guardando.set(false);
        despues?.();
        this.avisar(exito);
        this.cargar();
      },
      error: (err) => {
        this.guardando.set(false);
        this.avisar(err.error?.message ?? 'No se pudo guardar la observación');
      }
    });
  }

  private cargar(): void {
    const id = this.productoId();
    if (id === null) return;
    this.cargando.set(true);
    this.servicio.listar(id).subscribe({
      next: (lista) => {
        // Si mientras tanto se cambio de cultivo, esta respuesta ya no corresponde.
        if (this.productoId() !== id) return;
        this.observaciones.set(lista);
        this.cargando.set(false);
      },
      error: () => {
        this.cargando.set(false);
        this.avisar('Error al cargar las observaciones');
      }
    });
  }

  private avisar(mensaje: string): void {
    this.snackBar.open(mensaje, 'Cerrar', { duration: 4000 });
  }
}
