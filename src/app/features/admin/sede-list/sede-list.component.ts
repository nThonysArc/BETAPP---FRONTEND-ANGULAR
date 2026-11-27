import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Observable } from 'rxjs';

import { Sede } from '../../../core/models/sede.model';
import { SedeService } from '../../../core/services/sede.service';
import { PlantasDialogComponent } from './plantas-dialog.component';
import { ConfirmDialogComponent } from '../../../shared/confirm-dialog/confirm-dialog.component';
import { LoadingSpinnerComponent } from '../../../shared/loading-spinner/loading-spinner.component';

/** Catalogo de sedes y sus plantas (solo super admin). El mismo campo sirve para crear y para renombrar. */
@Component({
  selector: 'app-sede-list',
  standalone: true,
  imports: [
    FormsModule,
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    MatTableModule,
    MatChipsModule,
    MatFormFieldModule,
    MatInputModule,
    MatDialogModule,
    MatSnackBarModule,
    LoadingSpinnerComponent
  ],
  template: `
    <mat-toolbar color="primary">
      <button mat-icon-button (click)="volver()" aria-label="Volver"><mat-icon>arrow_back</mat-icon></button>
      <span>Sedes y plantas</span>
    </mat-toolbar>

    <div class="contenido">
      <form class="acciones-header" (ngSubmit)="guardar()">
        <mat-form-field appearance="outline">
          <mat-label>{{ editando() ? 'Nuevo nombre' : 'Nombre de la sede' }}</mat-label>
          <input matInput name="nombre" maxlength="60" [(ngModel)]="nombre" placeholder="Ej: Chincha" />
        </mat-form-field>
        <button mat-flat-button color="primary" type="submit" [disabled]="!nombre.trim() || guardando()">
          {{ editando() ? 'Guardar' : 'Agregar sede' }}
        </button>
        @if (editando()) {
          <button mat-button type="button" (click)="cancelarEdicion()">Cancelar</button>
        }
      </form>

      @if (cargando()) {
        <app-loading-spinner mensaje="Cargando sedes..." />
      } @else {
        <table mat-table [dataSource]="sedes()" class="tabla tabla-apilada">
          <ng-container matColumnDef="nombre">
            <th mat-header-cell *matHeaderCellDef>Nombre</th>
            <td mat-cell *matCellDef="let s" data-label="Nombre" data-titulo>{{ s.nombre }}</td>
          </ng-container>
          <ng-container matColumnDef="activa">
            <th mat-header-cell *matHeaderCellDef>Estado</th>
            <td mat-cell *matCellDef="let s" data-label="Estado">
              <mat-chip [highlighted]="s.activa">{{ s.activa ? 'Activa' : 'Inactiva' }}</mat-chip>
            </td>
          </ng-container>
          <ng-container matColumnDef="acciones">
            <th mat-header-cell *matHeaderCellDef>Acciones</th>
            <td mat-cell *matCellDef="let s" data-acciones>
              <button mat-icon-button (click)="verPlantas(s)" title="Plantas de proceso"><mat-icon>factory</mat-icon></button>
              <button mat-icon-button (click)="editar(s)" title="Renombrar"><mat-icon>edit</mat-icon></button>
              @if (s.activa) {
                <button mat-icon-button (click)="desactivar(s)" title="Desactivar"><mat-icon>block</mat-icon></button>
              } @else {
                <button mat-icon-button (click)="reactivar(s)" title="Reactivar"><mat-icon>restart_alt</mat-icon></button>
              }
            </td>
          </ng-container>
          <tr mat-header-row *matHeaderRowDef="columnas"></tr>
          <tr mat-row *matRowDef="let row; columns: columnas;"></tr>
        </table>
      }
    </div>
  `
})
export class SedeListComponent {
  private readonly servicio = inject(SedeService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly router = inject(Router);

  readonly columnas = ['nombre', 'activa', 'acciones'];
  readonly sedes = signal<Sede[]>([]);
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly editando = signal<Sede | null>(null);
  nombre = '';

  constructor() {
    this.cargar();
  }

  guardar(): void {
    const nombre = this.nombre.trim();
    if (!nombre || this.guardando()) return;
    const actual = this.editando();
    this.guardando.set(true);
    this.ejecutar(
      actual ? this.servicio.actualizar(actual.id, nombre) : this.servicio.crear(nombre),
      actual ? 'Sede actualizada' : 'Sede creada',
      () => this.cancelarEdicion()
    );
  }

  verPlantas(sede: Sede): void {
    this.dialog.open(PlantasDialogComponent, { width: '480px', data: sede });
  }

  editar(sede: Sede): void {
    this.editando.set(sede);
    this.nombre = sede.nombre;
  }

  cancelarEdicion(): void {
    this.editando.set(null);
    this.nombre = '';
  }

  desactivar(sede: Sede): void {
    this.dialog
      .open(ConfirmDialogComponent, {
        width: '400px',
        data: {
          titulo: 'Desactivar sede',
          mensaje: `¿Desactivar "${sede.nombre}"? No se podrán crear campañas nuevas en ella; el historial se conserva.`,
          textoConfirmar: 'Desactivar',
          color: 'warn'
        }
      })
      .afterClosed()
      .subscribe((confirmado: boolean) => {
        if (confirmado) this.ejecutar(this.servicio.desactivar(sede.id), 'Sede desactivada');
      });
  }

  reactivar(sede: Sede): void {
    this.ejecutar(this.servicio.reactivar(sede.id), 'Sede reactivada');
  }

  volver(): void {
    this.router.navigate(['/']);
  }

  private ejecutar(operacion: Observable<unknown>, exito: string, despues?: () => void): void {
    operacion.subscribe({
      next: () => {
        this.guardando.set(false);
        despues?.();
        this.snackBar.open(exito, 'Cerrar', { duration: 3000 });
        this.cargar();
      },
      error: (err) => {
        this.guardando.set(false);
        this.snackBar.open(err.error?.message ?? 'No se pudo guardar la sede', 'Cerrar', { duration: 5000 });
      }
    });
  }

  private cargar(): void {
    this.cargando.set(true);
    this.servicio.listar(true).subscribe({
      next: (sedes) => {
        this.sedes.set(sedes);
        this.cargando.set(false);
      },
      error: () => {
        this.cargando.set(false);
        this.snackBar.open('Error al cargar las sedes', 'Cerrar', { duration: 4000 });
      }
    });
  }
}
