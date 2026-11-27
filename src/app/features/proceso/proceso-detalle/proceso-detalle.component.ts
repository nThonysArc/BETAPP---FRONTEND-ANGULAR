import { sufijoSede } from '../../../core/utils/sede.util';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatChipsModule } from '@angular/material/chips';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { HttpErrorResponse } from '@angular/common/http';

import { AuthService } from '../../../core/auth/auth.service';
import { ProcesoDiarioService } from '../../../core/services/proceso-diario.service';
import { CorteService } from '../../../core/services/corte.service';
import { ReporteService } from '../../../core/services/reporte.service';
import { ProcesoDiario } from '../../../core/models/proceso-diario.model';
import { Corte } from '../../../core/models/corte.model';
import { Advertencia } from '../../../core/models/advertencia.model';
import { OfflinePrecargaService } from '../../../core/offline/offline-precarga.service';
import { OfflineSyncService } from '../../../core/offline/offline-sync.service';
import { numerosDeHora } from '../../../core/utils/horas-corte.util';
import { toIsoDateString } from '../../../core/utils/date.util';
import { ConfirmDialogComponent } from '../../../shared/confirm-dialog/confirm-dialog.component';
import { ReporteCompartirDialogComponent } from '../../../shared/reporte-compartir-dialog/reporte-compartir-dialog.component';
import { MotivoDialogComponent } from '../../../shared/motivo-dialog/motivo-dialog.component';
import { LoadingSpinnerComponent } from '../../../shared/loading-spinner/loading-spinner.component';

@Component({
  selector: 'app-proceso-detalle',
  standalone: true,
  imports: [
    CommonModule,
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    MatTableModule,
    MatChipsModule,
    MatSnackBarModule,
    MatDialogModule,
    LoadingSpinnerComponent
  ],
  templateUrl: './proceso-detalle.component.html',
  styleUrl: './proceso-detalle.component.scss'
})
export class ProcesoDetalleComponent {
  protected readonly auth = inject(AuthService);
  private readonly procesoDiarioService = inject(ProcesoDiarioService);
  private readonly corteService = inject(CorteService);
  private readonly reporteService = inject(ReporteService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly sync = inject(OfflineSyncService);
  private readonly precarga = inject(OfflinePrecargaService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly columnas = ['numeroCorte', 'horaInicio', 'horaFin', 'jabas', 'peso', 'acciones'];

  /**
   * Dos formas de llegar a esta pantalla:
   * - '/procesos/:campanaId' -> atajo "proceso de hoy" (busca o permite abrir)
   * - '/procesos/detalle/:procesoId' -> acceso directo a un proceso especifico
   *   (desde el historial), sin importar la fecha ni si esta abierto o cerrado.
   */
  private readonly procesoIdDirecto = this.route.snapshot.paramMap.get('procesoId');
  private readonly campanaIdParam = this.route.snapshot.paramMap.get('campanaId');
  readonly esModoDirecto = this.procesoIdDirecto !== null;
  readonly campanaId = this.campanaIdParam !== null ? Number(this.campanaIdParam) : null;

  readonly proceso = signal<ProcesoDiario | null>(null);
  readonly descargandoExcel = signal(false);
  readonly cortes = signal<Corte[]>([]);
  /** Numero de hora de proceso por corte (null = almuerzo del personal, no ocupa numero). */
  readonly horaDeCorte = computed(() => numerosDeHora(this.cortes()));
  /** Hallazgos de consistencia del dia (solo productos con plantilla Vid). */
  readonly advertencias = signal<Advertencia[]>([]);
  readonly cargando = signal(true);
  readonly buscandoProceso = signal(true);

  private readonly fechaHoy = toIsoDateString(new Date());

  constructor() {
    // Al terminar de enviar lo pendiente, se vuelve a leer el estado real del servidor
    // (reemplaza lo provisional guardado sin conexion).
    let primera = true;
    effect(() => {
      this.sync.version();
      if (primera) { primera = false; return; }
      const id = untracked(() => this.proceso()?.id);
      if (id) untracked(() => this.recargarTrasSincronizar(id));
    });

    if (this.esModoDirecto) {
      this.cargarProcesoDirecto(Number(this.procesoIdDirecto));
    } else {
      this.buscarProcesoDeHoy();
    }
  }

  private recargarTrasSincronizar(procesoId: number): void {
    this.procesoDiarioService.obtener(procesoId).subscribe({
      next: (proceso) => this.proceso.set(proceso),
      error: () => undefined
    });
    this.cargarCortes(procesoId);
  }

  private cargarProcesoDirecto(procesoId: number): void {
    this.buscandoProceso.set(true);

    this.procesoDiarioService.obtener(procesoId).subscribe({
      next: (proceso) => {
        this.proceso.set(proceso);
        this.buscandoProceso.set(false);
        this.cargarCortes(proceso.id);
      },
      error: () => {
        this.buscandoProceso.set(false);
        this.cargando.set(false);
        this.snackBar.open('No se pudo cargar el proceso', 'Cerrar', { duration: 4000 });
      }
    });
  }

  private buscarProcesoDeHoy(): void {
    this.buscandoProceso.set(true);

    this.procesoDiarioService.buscarPorCampanaYFecha(this.campanaId!, this.fechaHoy).subscribe({
      next: (proceso) => {
        this.proceso.set(proceso);
        this.buscandoProceso.set(false);
        this.cargarCortes(proceso.id);
      },
      error: (err: HttpErrorResponse) => {
        this.buscandoProceso.set(false);
        this.cargando.set(false);
        if (err.status !== 404) {
          this.snackBar.open('Error al buscar el proceso del día', 'Cerrar', { duration: 4000 });
        }
        // 404 es esperado: significa que aun no se ha abierto el proceso de hoy.
      }
    });
  }

  abrirProcesoDeHoy(): void {
    this.procesoDiarioService.crear({ campanaId: this.campanaId!, fecha: this.fechaHoy }).subscribe({
      next: (proceso) => {
        this.proceso.set(proceso);
        this.cargarCortes(proceso.id);
      },
      error: (err) => {
        this.snackBar.open(err.error?.message ?? 'Error al abrir el proceso', 'Cerrar', { duration: 4000 });
      }
    });
  }

  private cargarCortes(procesoDiarioId: number): void {
    this.cargando.set(true);
    this.corteService.listar(procesoDiarioId).subscribe({
      next: (cortes) => {
        this.cortes.set(cortes);
        this.cargando.set(false);
        this.cargarAdvertencias(procesoDiarioId);
        // Con red, se deja en el dispositivo todo lo necesario para seguir trabajando si se corta.
        this.precarga.precargar(procesoDiarioId);
      },
      error: () => {
        this.cargando.set(false);
        this.snackBar.open('Error al cargar los cortes', 'Cerrar', { duration: 4000 });
      }
    });
  }

  /** Es informativo: si falla (o no hay permiso) simplemente no se muestran avisos. */
  private cargarAdvertencias(procesoDiarioId: number): void {
    if (!this.auth.tiene('CORTES_VER')) return;
    this.reporteService.obtenerAdvertencias(procesoDiarioId).subscribe({
      next: (lista) => this.advertencias.set(lista),
      error: () => this.advertencias.set([])
    });
  }

  nuevoCorte(): void {
    const proceso = this.proceso();
    if (!proceso) return;
    this.router.navigate(['/procesos', proceso.id, 'cortes', 'nuevo']);
  }

  verCorte(corteId: number): void {
    const proceso = this.proceso();
    if (!proceso) return;
    this.router.navigate(['/procesos', proceso.id, 'cortes', corteId, 'editar']);
  }

  /** Pide el motivo y elimina el corte (queda auditado). Sin red, se encola y se envia al volver. */
  eliminarCorte(corte: Corte, evento: Event): void {
    evento.stopPropagation(); // no abrir el corte al pulsar el icono
    const proceso = this.proceso();
    if (!proceso) return;
    const hora = this.horaDeCorte().get(corte.id);
    const nombre = hora === null || hora === undefined ? 'el almuerzo' : `la hora ${hora}`;

    this.dialog.open(MotivoDialogComponent, {
      width: '440px',
      data: {
        titulo: 'Eliminar corte',
        mensaje: `Se eliminará ${nombre} (${corte.horaInicio} a ${corte.horaFin}) con todo su detalle. Esto cambia el avance acumulado y no se puede deshacer.`,
        textoConfirmar: 'Eliminar',
        color: 'warn'
      }
    }).afterClosed().subscribe((motivo?: string) => {
      if (!motivo) return;
      this.corteService.eliminar(proceso.id, corte.id, motivo).subscribe({
        next: () => {
          this.cargarCortes(proceso.id);
          this.procesoDiarioService.obtener(proceso.id).subscribe({
            next: (p) => this.proceso.set(p),
            error: () => undefined
          });
          this.snackBar.open('Corte eliminado', 'Cerrar', { duration: 3000 });
        },
        error: (err: HttpErrorResponse) => {
          this.snackBar.open(err.error?.message ?? 'No se pudo eliminar el corte', 'Cerrar', { duration: 5000 });
        }
      });
    });
  }

  verIngreso(): void {
    const proceso = this.proceso();
    if (!proceso) return;
    this.router.navigate(['/procesos', proceso.id, 'ingreso']);
  }

  verAvanceEnVivo(): void {
    const proceso = this.proceso();
    if (!proceso) return;
    this.router.navigate(['/procesos', proceso.id, 'avance']);
  }

  /** Abre la imagen del reporte dentro del sistema (dialogo), con opciones para compartirla. */
  verReporte(): void {
    const proceso = this.proceso();
    if (!proceso) return;
    this.dialog.open(ReporteCompartirDialogComponent, {
      data: { procesoDiarioId: proceso.id, fecha: proceso.fecha },
      width: '900px',
      maxWidth: '95vw'
    });
  }

  /** Descarga el avance como .xlsx editable (formulas vivas). El backend rechaza los productos no soportados. */
  descargarExcel(): void {
    const proceso = this.proceso();
    if (!proceso || this.descargandoExcel()) return;
    this.descargandoExcel.set(true);
    this.reporteService.descargarExcel(proceso.id).subscribe({
      next: (resp) => {
        this.descargandoExcel.set(false);
        if (!resp.body) return;
        const nombre = ReporteService.nombreDeArchivo(resp.headers.get('Content-Disposition'))
          ?? `AVANCE POR HORA PROCESO${sufijoSede(proceso.sedeNombre)} - ${proceso.fecha}.xlsx`;
        const url = URL.createObjectURL(resp.body);
        const enlace = document.createElement('a');
        enlace.href = url;
        enlace.download = nombre;
        enlace.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: async (err: HttpErrorResponse) => {
        this.descargandoExcel.set(false);
        let mensaje = 'No se pudo generar el Excel';
        try {
          // Con responseType blob, el cuerpo del error llega como Blob: hay que leerlo como texto.
          const texto = err.error instanceof Blob ? await err.error.text() : '';
          mensaje = (texto ? JSON.parse(texto).message : err.error?.message) ?? mensaje;
        } catch {
          /* se queda el mensaje generico */
        }
        this.snackBar.open(mensaje, 'Cerrar', { duration: 5000 });
      }
    });
  }

  cerrarProceso(): void {
    const proceso = this.proceso();
    if (!proceso) return;

    const ref = this.dialog.open(ConfirmDialogComponent, {
      width: '420px',
      data: {
        titulo: 'Cerrar proceso del día',
        mensaje: 'Después de cerrarlo, editar cualquier corte de este proceso exigirá indicar un motivo. ¿Deseas continuar?',
        textoConfirmar: 'Cerrar proceso',
        color: 'warn'
      }
    });

    ref.afterClosed().subscribe((confirmado: boolean) => {
      if (!confirmado) return;

      this.procesoDiarioService.cerrar(proceso.id).subscribe({
        next: (actualizado) => {
          this.proceso.set(actualizado);
          this.snackBar.open('Proceso cerrado', 'Cerrar', { duration: 3000 });
        },
        error: (err) => {
          this.snackBar.open(err.error?.message ?? 'Error al cerrar el proceso', 'Cerrar', { duration: 4000 });
        }
      });
    });
  }

  reabrirProceso(): void {
    const proceso = this.proceso();
    if (!proceso) return;

    const ref = this.dialog.open(ConfirmDialogComponent, {
      width: '420px',
      data: {
        titulo: 'Reabrir proceso del día',
        mensaje: 'Esto permite volver a agregar cortes nuevos a este día. ¿Deseas continuar?',
        textoConfirmar: 'Reabrir'
      }
    });

    ref.afterClosed().subscribe((confirmado: boolean) => {
      if (!confirmado) return;

      this.procesoDiarioService.reabrir(proceso.id).subscribe({
        next: (actualizado) => {
          this.proceso.set(actualizado);
          this.snackBar.open('Proceso reabierto', 'Cerrar', { duration: 3000 });
        },
        error: (err) => {
          this.snackBar.open(err.error?.message ?? 'Error al reabrir el proceso', 'Cerrar', { duration: 4000 });
        }
      });
    });
  }

  volver(): void {
    const proceso = this.proceso();
    if (this.esModoDirecto && proceso) {
      this.router.navigate(['/procesos/historial', proceso.campanaId]);
    } else {
      this.router.navigate(['/admin/campanas']);
    }
  }
}
