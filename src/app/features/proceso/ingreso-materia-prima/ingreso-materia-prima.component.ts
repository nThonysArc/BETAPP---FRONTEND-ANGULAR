import { CalculadoraSumasDirective } from '../../../shared/calculadora-sumas/calculadora-sumas.directive';
import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { MatCardModule } from '@angular/material/card';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';

import { IngresoMateriaPrimaService } from '../../../core/services/ingreso-materia-prima.service';
import { ProcesoDiarioService } from '../../../core/services/proceso-diario.service';
import { CampanaService } from '../../../core/services/campana.service';
import { VariedadService } from '../../../core/services/variedad.service';
import { ProductoService } from '../../../core/services/producto.service';
import { IngresoMateriaPrima } from '../../../core/models/ingreso-materia-prima.model';
import { PlantaService } from '../../../core/services/planta.service';
import { Planta } from '../../../core/models/planta.model';
import { Variedad } from '../../../core/models/variedad.model';
import { FilaPegada, parsearPegado, pareceTabla } from '../../../shared/pegado-excel/pegado-excel.util';
import { fromIsoDateString, toIsoDateString } from '../../../core/utils/date.util';
import { LoadingSpinnerComponent } from '../../../shared/loading-spinner/loading-spinner.component';
import { CALENDARIO_EN_ESPANOL } from '../../../core/config/calendario-es';

@Component({
  selector: 'app-ingreso-materia-prima',
  standalone: true,
  providers: [CALENDARIO_EN_ESPANOL],
  imports: [CalculadoraSumasDirective, 
    CommonModule,
    ReactiveFormsModule,
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatDatepickerModule,
    MatSelectModule,
    MatTableModule,
    MatCardModule,
    MatSnackBarModule,
    MatProgressSpinnerModule,
    MatSlideToggleModule,
    LoadingSpinnerComponent
  ],
  templateUrl: './ingreso-materia-prima.component.html',
  styleUrl: './ingreso-materia-prima.component.scss'
})
export class IngresoMateriaPrimaComponent {
  private readonly fb = inject(FormBuilder);
  private readonly ingresoService = inject(IngresoMateriaPrimaService);
  private readonly procesoDiarioService = inject(ProcesoDiarioService);
  private readonly campanaService = inject(CampanaService);
  private readonly variedadService = inject(VariedadService);
  private readonly productoService = inject(ProductoService);
  private readonly plantaService = inject(PlantaService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly procesoDiarioId = Number(this.route.snapshot.paramMap.get('procesoId'));
  readonly ingresos = signal<IngresoMateriaPrima[]>([]);
  readonly variedadesDisponibles = signal<Variedad[]>([]);
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  private readonly columnasConKilos = ['variedad', 'jabas', 'kilos', 'pesoPromedio', 'actualizadoEn'];
  private readonly columnasSoloJabas = ['variedad', 'cosecha', 'jabas', 'actualizadoEn'];

  private campanaId: number | null = null;

  /** Proyeccion del dia: solo la plantilla Vid la usa (aparece en el encabezado del reporte). */
  readonly esVid = signal(false);
  readonly guardandoProyeccion = signal(false);
  readonly proyeccionGuardada = signal<number | null>(null);
  readonly proyeccion = new FormControl<number | null>(null, [Validators.min(0)]);

  get proyeccionCambio(): boolean {
    const v = this.proyeccion.value;
    return (v === null || v === undefined ? null : Number(v)) !== this.proyeccionGuardada();
  }

  /** Plantas activas de la sede (la primera es la principal: Fresco). Con una sola no se muestra nada de plantas. */
  readonly plantas = signal<Planta[]>([]);
  readonly variasPlantas = computed(() => this.plantas().length > 1);
  /** Planta a la que va el ingreso que se digita (por defecto, la principal). */
  readonly plantaDestino = new FormControl<number | null>(null);
  /** Proyeccion (o meta de proceso) de cada planta cuando hay varias. */
  readonly proyeccionesPlanta = signal<{ planta: Planta; control: FormControl<number | null>; guardada: number | null }[]>([]);
  readonly guardandoPlantaId = signal<number | null>(null);
  readonly descontarOtrasPlantas = signal(false);

  /** Etiqueta de la proyeccion de una planta segun su layout. */
  etiquetaProyeccion(p: Planta): string {
    return p.layout === 'META_PROCESO' ? `Proyección de proceso de ${p.nombre} (jabas)` : `Proyección de ${p.nombre} (jabas)`;
  }

  cambioProyeccionPlanta(f: { control: FormControl<number | null>; guardada: number | null }): boolean {
    const v = f.control.value;
    return (v === null || v === undefined || (v as unknown) === '' ? null : Number(v)) !== f.guardada;
  }

  /** Filas detectadas al pegar desde Excel, pendientes de confirmar (varias variedades a la vez). */
  readonly pegado = signal<FilaPegada[]>([]);
  private readonly columnasPegadoConKilos = ['variedad', 'jabas', 'kilos', 'promedio'];
  private readonly columnasPegadoSoloJabas = ['variedad', 'cosecha', 'jabas'];

  /** En Vid el avance se maneja por jabas: no se piden ni se muestran los kilos. */
  get columnas(): string[] {
    if (!this.esVid()) return this.columnasConKilos;
    // Con varias plantas, cada ingreso muestra a cual va (Fresco o el envio a Congelado).
    return this.variasPlantas() ? ['variedad', 'cosecha', 'planta', 'jabas', 'actualizadoEn'] : this.columnasSoloJabas;
  }

  get columnasPegado(): string[] {
    return this.esVid() ? this.columnasPegadoSoloJabas : this.columnasPegadoConKilos;
  }

  readonly form = this.fb.group({
    variedadId: [null as number | null, Validators.required],
    jabas: [null as number | null, [Validators.required, Validators.min(0)]],
    kilos: [null as number | null, [Validators.required, Validators.min(0)]]
  });

  /** Vid: fecha de cosecha del ingreso que se digita (por defecto, la del proceso). */
  readonly fechaCosecha = new FormControl<Date | null>(null, [Validators.required]);
  readonly fechaMaximaCosecha = signal<Date | null>(null);

  /** La fecha de cosecha elegida ('' si falta, no es valida o es posterior al proceso). */
  private cosechaIso(): string {
    const f = this.fechaCosecha.value;
    if (!f || Number.isNaN(f.getTime())) return '';
    const iso = toIsoDateString(f);
    return this.fechaProceso && iso > this.fechaProceso ? '' : iso;
  }

  /** Fecha que le toca a una fila pegada: la que traia o la elegida en el formulario. */
  cosechaDe(f: FilaPegada): string {
    return f.fechaCosecha ?? this.cosechaIso();
  }

  private avisarCosechaInvalida(): void {
    this.snackBar.open('Revisa la fecha de cosecha: no puede ser posterior a la del proceso', 'Cerrar', { duration: 4000 });
  }

  get totalJabas(): number {
    return this.ingresos().reduce((t, i) => t + Number(i.jabas || 0), 0);
  }

  get totalKilos(): number {
    return this.ingresos().reduce((t, i) => t + Number(i.kilos || 0), 0);
  }

  /** Promedio ponderado: kilos totales / jabas totales (no el promedio de los promedios). */
  get pesoPromedioGeneral(): number | null {
    return this.totalJabas > 0 ? this.totalKilos / this.totalJabas : null;
  }

  get pesoPromedioPreview(): number | null {
    if (this.esVid()) return null;
    const { jabas, kilos } = this.form.getRawValue();
    const nJabas = Number(jabas);
    if (!nJabas || nJabas <= 0 || kilos === null) return null;
    return Math.round((kilos / nJabas) * 1000) / 1000;
  }

  constructor() {
    this.cargarIngresos();

    this.procesoDiarioService.obtener(this.procesoDiarioId).subscribe({
      next: (proceso) => {
        this.campanaId = proceso.campanaId;
        this.proyeccionGuardada.set(proceso.proyeccionJabas ?? null);
        this.proyeccion.setValue(proceso.proyeccionJabas ?? null);
        this.fechaProceso = proceso.fecha;
        this.descontarOtrasPlantas.set(!!proceso.descontarOtrasPlantas);
        if (proceso.sedeId != null) {
          this.plantaService.listar(proceso.sedeId).subscribe({
            next: (plantas) => {
              const activas = plantas.filter((p) => p.activa).sort((a, b) => a.orden - b.orden || a.id - b.id);
              this.plantas.set(activas);
              if (activas.length > 1) {
                this.plantaDestino.setValue(activas[0].id);
                this.proyeccionesPlanta.set(activas.map((planta, i) => {
                  const g = proceso.proyecciones
                    ? proceso.proyecciones.find((x) => x.plantaId === planta.id)?.jabas ?? null
                    : i === 0 ? proceso.proyeccionJabas ?? null : null;
                  return { planta, control: new FormControl<number | null>(g, [Validators.min(0)]), guardada: g };
                }));
              }
            }
          });
        }
        if (proceso.fecha) {
          this.fechaCosecha.setValue(fromIsoDateString(proceso.fecha));
          this.fechaMaximaCosecha.set(fromIsoDateString(proceso.fecha));
        }
        this.stockAnteriorGuardado.set(this.stockDe(proceso));
        this.aplicarStockAlFormulario(proceso);
        this.campanaService.obtener(proceso.campanaId).subscribe({
          next: (campana) => {
            this.productoService.listar().subscribe({
              next: (productos) => {
                const vid = productos.find((p) => p.id === campana.productoId)?.plantillaReporte === 'VID';
                this.esVid.set(vid);
                this.form.controls.kilos.setValidators(vid ? [Validators.min(0)] : [Validators.required, Validators.min(0)]);
                this.form.controls.kilos.updateValueAndValidity();
              }
            });
            this.variedadService.listarPorProducto(campana.productoId).subscribe({
              next: (variedades) => this.variedadesDisponibles.set(variedades)
            });
          }
        });
      }
    });
  }

  /** Stock que quedo de un dia previo (Vid): se digita aqui, junto con la materia prima. */
  readonly guardandoStock = signal(false);
  readonly stockAnteriorGuardado = signal<{ jabas: number; fecha: string } | null>(null);
  readonly stockAnterior = new FormControl<number | null>(null, [Validators.min(0)]);
  readonly stockAnteriorFecha = new FormControl<Date | null>(null, [Validators.required]);
  readonly fechaMinima = new Date(2000, 0, 1);
  private fechaProceso = '';

  private stockDe(p: { stockAnteriorJabas?: number | null; stockAnteriorFecha?: string | null }) {
    return p.stockAnteriorJabas == null
      ? null
      : { jabas: Number(p.stockAnteriorJabas), fecha: p.stockAnteriorFecha ?? '' };
  }

  /** Por defecto la fecha es el dia anterior al del proceso, pero se puede cambiar. */
  private aplicarStockAlFormulario(p: { fecha: string; stockAnteriorJabas?: number | null; stockAnteriorFecha?: string | null }): void {
    const s = this.stockDe(p);
    this.stockAnterior.setValue(s ? s.jabas : null);
    const fecha = s?.fecha || diaAnterior(p.fecha);
    this.stockAnteriorFecha.setValue(fecha ? fromIsoDateString(fecha) : null);
  }

  get stockAnteriorCambio(): boolean {
    const g = this.stockAnteriorGuardado();
    const v = this.stockAnterior.value;
    const jabas = v === null || v === undefined || (v as unknown) === '' ? null : Number(v);
    if (jabas === null) return g !== null;
    return g === null || g.jabas !== jabas || g.fecha !== this.fechaStockIso();
  }

  /** La fecha elegida como 'YYYY-MM-DD' ('' si falta o no es valida). */
  private fechaStockIso(): string {
    const f = this.stockAnteriorFecha.value;
    return f && !Number.isNaN(f.getTime()) ? toIsoDateString(f) : '';
  }

  guardarStockAnterior(): void {
    if (this.stockAnterior.invalid || this.stockAnteriorFecha.invalid) return;
    const bruto = this.stockAnterior.value;
    const jabas = bruto === null || bruto === undefined || (bruto as unknown) === '' ? null : Number(bruto);
    if (jabas !== null && !Number.isFinite(jabas)) return;
    if (jabas !== null && this.fechaProceso && this.fechaStockIso() >= this.fechaProceso) {
      this.snackBar.open('La fecha del stock debe ser anterior a la del proceso', 'Cerrar', { duration: 4000 });
      return;
    }
    this.guardandoStock.set(true);
    this.procesoDiarioService
      .actualizarStockAnterior(this.procesoDiarioId, jabas, jabas === null ? null : this.fechaStockIso())
      .subscribe({
        next: (proceso) => {
          this.guardandoStock.set(false);
          this.stockAnteriorGuardado.set(this.stockDe(proceso));
          this.aplicarStockAlFormulario(proceso);
          this.snackBar.open(jabas === null ? 'Stock anterior quitado' : 'Stock anterior guardado', 'Cerrar', { duration: 2500 });
        },
        error: (e) => {
          this.guardandoStock.set(false);
          this.snackBar.open(e?.error?.message ?? 'No se pudo guardar el stock anterior', 'Cerrar', { duration: 4000 });
        }
      });
  }

  quitarStockAnterior(): void {
    this.stockAnterior.setValue(null);
    this.guardarStockAnterior();
  }

  guardarProyeccion(): void {
    if (this.proyeccion.invalid) return;
    const bruto = this.proyeccion.value;
    const jabas = bruto === null || bruto === undefined || (bruto as unknown) === '' ? null : Number(bruto);
    if (jabas !== null && !Number.isFinite(jabas)) return;
    this.guardandoProyeccion.set(true);
    this.procesoDiarioService.actualizarProyeccion(this.procesoDiarioId, jabas).subscribe({
      next: (proceso) => {
        this.guardandoProyeccion.set(false);
        this.proyeccionGuardada.set(proceso.proyeccionJabas ?? null);
        this.proyeccion.setValue(proceso.proyeccionJabas ?? null);
        this.snackBar.open('Proyección guardada', 'Cerrar', { duration: 2500 });
      },
      error: (e) => {
        this.guardandoProyeccion.set(false);
        this.snackBar.open(e?.error?.message ?? 'No se pudo guardar la proyección', 'Cerrar', { duration: 4000 });
      }
    });
  }

  guardarProyeccionPlanta(planta: Planta): void {
    const f = this.proyeccionesPlanta().find((x) => x.planta.id === planta.id);
    if (!f || f.control.invalid) return;
    const bruto = f.control.value;
    const jabas = bruto === null || bruto === undefined || (bruto as unknown) === '' ? null : Number(bruto);
    if (jabas !== null && !Number.isFinite(jabas)) return;
    this.guardandoPlantaId.set(planta.id);
    this.procesoDiarioService.actualizarProyeccion(this.procesoDiarioId, jabas, planta.id).subscribe({
      next: (proceso) => {
        this.guardandoPlantaId.set(null);
        const g = proceso.proyecciones?.find((x) => x.plantaId === planta.id)?.jabas ?? null;
        this.proyeccionesPlanta.update((l) => l.map((x) => (x.planta.id === planta.id ? { ...x, guardada: g } : x)));
        f.control.setValue(g);
        this.snackBar.open(`Proyección de ${planta.nombre} guardada`, 'Cerrar', { duration: 2500 });
      },
      error: (e) => {
        this.guardandoPlantaId.set(null);
        this.snackBar.open(e?.error?.message ?? 'No se pudo guardar la proyección', 'Cerrar', { duration: 4000 });
      }
    });
  }

  /** Interruptor del dia: ¿el avance de Congelado tambien se descuenta del stock de Fresco? */
  cambiarDescuento(activo: boolean): void {
    const anterior = this.descontarOtrasPlantas();
    this.descontarOtrasPlantas.set(activo);
    this.procesoDiarioService.actualizarDescuentoPlantas(this.procesoDiarioId, activo).subscribe({
      next: (proceso) => this.descontarOtrasPlantas.set(!!proceso.descontarOtrasPlantas),
      error: (e) => {
        this.descontarOtrasPlantas.set(anterior);
        this.snackBar.open(e?.error?.message ?? 'No se pudo cambiar la opción', 'Cerrar', { duration: 4000 });
      }
    });
  }

  private plantaDeIngreso(): { plantaId?: number } {
    const id = this.variasPlantas() ? this.plantaDestino.value : null;
    return id != null ? { plantaId: id } : {};
  }

  private cargarIngresos(): void {
    this.cargando.set(true);
    this.ingresoService.listar(this.procesoDiarioId).subscribe({
      next: (ingresos) => {
        this.ingresos.set(ingresos);
        this.cargando.set(false);
      },
      error: () => {
        this.cargando.set(false);
        this.snackBar.open('Error al cargar el ingreso de materia prima', 'Cerrar', { duration: 4000 });
      }
    });
  }

  /**
   * Pegar datos copiados de Excel en cualquier parte de la pantalla. Si es un solo valor ("500") se deja
   * que el campo lo reciba normal; si trae varias celdas/filas se interpreta como tabla.
   */
  @HostListener('paste', ['$event'])
  alPegar(evento: ClipboardEvent): void {
    const texto = evento.clipboardData?.getData('text') ?? '';
    if (!pareceTabla(texto)) return;
    evento.preventDefault();
    this.procesarPegado(texto);
  }

  procesarPegado(texto: string): void {
    const filas = parsearPegado(
      texto,
      this.variedadesDisponibles().map((v) => ({ id: v.id, nombre: v.nombre })),
      this.esVid(),
      this.esVid() ? this.fechaProceso : ''
    );
    if (filas.length === 0) {
      this.snackBar.open('No se encontraron jabas' + (this.esVid() ? '' : ' y kilos') + ' en lo pegado', 'Cerrar', { duration: 4000 });
      return;
    }
    // Una sola fila: se llena el formulario (si no trae variedad, se respeta la elegida) para revisar y guardar.
    if (filas.length === 1) {
      const f = filas[0];
      this.form.patchValue({
        variedadId: f.variedadId ?? this.form.getRawValue().variedadId,
        jabas: f.jabas,
        kilos: f.kilos
      });
      if (f.fechaCosecha) this.fechaCosecha.setValue(fromIsoDateString(f.fechaCosecha));
      this.pegado.set([]);
      this.snackBar.open('Datos pegados: revisa y pulsa Guardar', 'Cerrar', { duration: 3000 });
      return;
    }
    this.pegado.set(filas);
  }

  asignarVariedadPegada(indice: number, variedadId: number): void {
    this.pegado.update((filas) => filas.map((f, i) => (i === indice ? { ...f, variedadId } : f)));
  }

  /** Jabas y kilos vienen al reves con frecuencia: un clic los intercambia en todas las filas. */
  intercambiarPegado(): void {
    this.pegado.update((filas) => filas.map((f) => ({ ...f, jabas: f.kilos, kilos: f.jabas })));
  }

  promedioDe(f: FilaPegada): number | null {
    return f.jabas > 0 ? Math.round((f.kilos / f.jabas) * 1000) / 1000 : null;
  }

  nombreVariedad(id: number): string {
    return this.variedadesDisponibles().find((v) => v.id === id)?.nombre ?? '';
  }

  get pegadoListo(): boolean {
    const filas = this.pegado();
    return filas.length > 0 && filas.every((f) => f.variedadId !== null);
  }

  descartarPegado(): void {
    this.pegado.set([]);
  }

  guardarPegado(): void {
    if (!this.pegadoListo) return;
    if (this.esVid() && this.pegado().some((f) => {
      const c = this.cosechaDe(f);
      return !c || c > this.fechaProceso;
    })) {
      this.avisarCosechaInvalida();
      return;
    }
    this.guardando.set(true);
    forkJoin(
      this.pegado().map((f) =>
        this.ingresoService.actualizar(this.procesoDiarioId, {
          variedadId: f.variedadId!,
          jabas: f.jabas,
          kilos: f.kilos,
          ...(this.esVid() ? { fechaCosecha: this.cosechaDe(f) } : {}),
          ...this.plantaDeIngreso()
        })
      )
    ).subscribe({
      next: () => {
        this.guardando.set(false);
        this.snackBar.open(`${this.pegado().length} variedades actualizadas`, 'Cerrar', { duration: 3000 });
        this.pegado.set([]);
        this.cargarIngresos();
      },
      error: (err) => {
        this.guardando.set(false);
        this.snackBar.open(err.error?.message ?? 'Error al guardar lo pegado', 'Cerrar', { duration: 4000 });
      }
    });
  }

  editarVariedad(ingreso: IngresoMateriaPrima): void {
    this.form.patchValue({
      variedadId: ingreso.variedadId,
      jabas: ingreso.jabas,
      kilos: this.esVid() ? null : ingreso.kilos
    });
    if (ingreso.fechaCosecha) this.fechaCosecha.setValue(fromIsoDateString(ingreso.fechaCosecha));
    if (ingreso.plantaId != null && this.variasPlantas()) this.plantaDestino.setValue(ingreso.plantaId);
  }

  guardar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const cosecha = this.esVid() ? this.cosechaIso() : '';
    if (this.esVid() && !cosecha) {
      this.avisarCosechaInvalida();
      return;
    }

    this.guardando.set(true);
    const raw = this.form.getRawValue();

    this.ingresoService
      .actualizar(this.procesoDiarioId, {
        variedadId: raw.variedadId!,
        jabas: Number(raw.jabas),
        kilos: this.esVid() ? 0 : raw.kilos!,
        ...(cosecha ? { fechaCosecha: cosecha } : {}),
        ...this.plantaDeIngreso()
      })
      .subscribe({
        next: () => {
          this.guardando.set(false);
          this.snackBar.open('Ingreso actualizado', 'Cerrar', { duration: 3000 });
          this.form.reset();
          this.cargarIngresos();
        },
        error: (err) => {
          this.guardando.set(false);
          this.snackBar.open(err.error?.message ?? 'Error al actualizar el ingreso', 'Cerrar', { duration: 4000 });
        }
      });
  }

  volver(): void {
    if (this.campanaId !== null) {
      this.router.navigate(['/procesos', this.campanaId]);
    } else {
      this.router.navigate(['/']);
    }
  }
}

/** "2026-11-04" -> "2026-11-03" (UTC: no depende de la zona horaria del dispositivo). */
function diaAnterior(iso: string): string {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
