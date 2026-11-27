import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { MatTableModule } from '@angular/material/table';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { catchError, forkJoin, of } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { CampanaService } from '../../../core/services/campana.service';
import { ProductoService } from '../../../core/services/producto.service';
import { SedeService } from '../../../core/services/sede.service';
import { Sede } from '../../../core/models/sede.model';
import { Campana, CampanaRequest } from '../../../core/models/campana.model';
import { Producto } from '../../../core/models/producto.model';
import { CampanaFormDialogComponent } from './campana-form-dialog.component';
import { ConfirmDialogComponent } from '../../../shared/confirm-dialog/confirm-dialog.component';
import { LoadingSpinnerComponent } from '../../../shared/loading-spinner/loading-spinner.component';

@Component({
  selector: 'app-campana-list',
  standalone: true,
  imports: [
    CommonModule,
    MatTableModule,
    MatButtonModule,
    MatIconModule,
    MatChipsModule,
    MatDialogModule,
    MatSnackBarModule,
    MatToolbarModule,
    MatSlideToggleModule,
    LoadingSpinnerComponent
  ],
  templateUrl: './campana-list.component.html'
})
export class CampanaListComponent {
  protected readonly auth = inject(AuthService);
  private readonly campanaService = inject(CampanaService);
  private readonly productoService = inject(ProductoService);
  private readonly sedeService = inject(SedeService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly router = inject(Router);

  readonly columnas = ['nombre', 'sede', 'producto', 'anio', 'fechaInicio', 'fechaFin', 'activa', 'acciones'];
  readonly campanas = signal<Campana[]>([]);
  readonly productos = signal<Producto[]>([]);
  readonly sedes = signal<Sede[]>([]);
  readonly cargando = signal(true);
  readonly mostrarInactivas = signal(false);

  constructor() {
    this.cargarDatos();
  }

  onToggleMostrarInactivas(valor: boolean): void {
    this.mostrarInactivas.set(valor);
    this.cargarDatos();
  }

  private cargarDatos(): void {
    this.cargando.set(true);
    forkJoin({
      campanas: this.campanaService.listar(this.mostrarInactivas()),
      productos: this.productoService.listar(),
      // Si las sedes no cargan (sin conexion) la lista de campanas debe seguir funcionando.
      sedes: this.sedeService.listar().pipe(catchError(() => of([] as Sede[])))
    }).subscribe({
      next: ({ campanas, productos, sedes }) => {
        this.sedes.set(sedes);
        this.campanas.set(campanas);
        this.productos.set(productos);
        this.cargando.set(false);
      },
      error: () => {
        this.cargando.set(false);
        this.snackBar.open('No se pudieron cargar las campañas', 'Cerrar', { duration: 4000 });
      }
    });
  }

  abrirNuevaCampana(): void {
    const ref = this.dialog.open(CampanaFormDialogComponent, {
      width: '480px',
      data: { campana: null, productos: this.productos(), sedes: this.sedes() }
    });

    ref.afterClosed().subscribe((request: CampanaRequest | null) => {
      if (!request) return;

      this.confirmarReemplazo(request.productoId, request.sedeId, () =>
        this.campanaService.crear(request).subscribe({
          next: () => {
            this.snackBar.open('Campaña creada', 'Cerrar', { duration: 3000 });
            this.cargarDatos();
          },
          error: (err) => {
            this.snackBar.open(err.error?.message ?? 'Error al crear la campaña', 'Cerrar', { duration: 4000 });
          }
        })
      );
    });
  }

  /**
   * Solo hay una campana activa por producto y sede: si la accion va a desactivar otra, se avisa antes.
   * Se consulta la lista de activas al momento, porque la tabla puede estar desactualizada.
   */
  private confirmarReemplazo(productoId: number, sedeId: number | null | undefined, continuar: () => void): void {
    this.campanaService.listar().subscribe({
      next: (activas) => {
        const actual = activas.find((c) => c.activa && c.productoId === productoId && c.sedeId === sedeId);
        if (!actual) {
          continuar();
          return;
        }
        this.dialog
          .open(ConfirmDialogComponent, {
            width: '420px',
            data: {
              titulo: 'Reemplazar campaña activa',
              mensaje: `"${actual.nombre}" es la campaña activa de ${actual.productoNombre} en ${actual.sedeNombre}. Si continúas, quedará inactiva.`,
              textoConfirmar: 'Continuar',
              color: 'warn'
            }
          })
          .afterClosed()
          .subscribe((confirmado: boolean) => {
            if (confirmado) continuar();
          });
      },
      error: () =>
        this.snackBar.open('No se pudieron verificar las campañas activas. Intenta de nuevo.', 'Cerrar', { duration: 4000 })
    });
  }

  editarCampana(campana: Campana): void {
    const ref = this.dialog.open(CampanaFormDialogComponent, {
      width: '480px',
      data: { campana, productos: this.productos(), sedes: this.sedes() }
    });

    ref.afterClosed().subscribe((request: CampanaRequest | null) => {
      if (!request) return;

      this.campanaService.actualizar(campana.id, request).subscribe({
        next: () => {
          this.snackBar.open('Campaña actualizada', 'Cerrar', { duration: 3000 });
          this.cargarDatos();
        },
        error: (err) => {
          this.snackBar.open(err.error?.message ?? 'Error al actualizar la campaña', 'Cerrar', { duration: 4000 });
        }
      });
    });
  }

  verMaquinas(campana: Campana): void {
    this.router.navigate(['/admin/campanas', campana.id, 'maquinas']);
  }

  verProcesoDeHoy(campana: Campana): void {
    this.router.navigate(['/procesos', campana.id]);
  }

  verHistorial(campana: Campana): void {
    this.router.navigate(['/procesos/historial', campana.id]);
  }

  desactivar(campana: Campana): void {
    const ref = this.dialog.open(ConfirmDialogComponent, {
      width: '360px',
      data: {
        titulo: 'Desactivar campaña',
        mensaje: `¿Desactivar la campaña "${campana.nombre}"?`,
        textoConfirmar: 'Desactivar',
        color: 'warn'
      }
    });

    ref.afterClosed().subscribe((confirmado: boolean) => {
      if (!confirmado) return;

      this.campanaService.desactivar(campana.id).subscribe({
        next: () => {
          this.snackBar.open('Campaña desactivada', 'Cerrar', { duration: 3000 });
          this.cargarDatos();
        },
        error: () => {
          this.snackBar.open('Error al desactivar la campaña', 'Cerrar', { duration: 4000 });
        }
      });
    });
  }

  reactivar(campana: Campana): void {
    this.confirmarReemplazo(campana.productoId, campana.sedeId, () => this.ejecutarReactivacion(campana));
  }

  private ejecutarReactivacion(campana: Campana): void {
    this.campanaService.reactivar(campana.id).subscribe({
      next: () => {
        this.snackBar.open('Campaña reactivada', 'Cerrar', { duration: 3000 });
        this.cargarDatos();
      },
      error: (err) => {
        this.snackBar.open(err.error?.message ?? 'Error al reactivar la campaña', 'Cerrar', { duration: 4000 });
      }
    });
  }

  volver(): void {
    this.router.navigate(['/']);
  }
}
