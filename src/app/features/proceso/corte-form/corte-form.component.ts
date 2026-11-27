import { supervisoresDeSede } from '../../../core/utils/sede.util';
import { CalculadoraSumasDirective } from '../../../shared/calculadora-sumas/calculadora-sumas.directive';
import { Component, ElementRef, ViewChild, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { AbstractControl, FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ObservacionRapida } from '../../../core/models/observacion-rapida.model';
import { ObservacionRapidaService } from '../../../core/services/observacion-rapida.service';
import { agregarFrase } from '../../../core/utils/texto.util';
import { ObservacionesRapidasComponent } from './observaciones-rapidas.component';
import { SelectorSupervisorComponent } from './selector-supervisor.component';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

import { CorteService } from '../../../core/services/corte.service';
import { ProcesoDiarioService } from '../../../core/services/proceso-diario.service';
import { CampanaService } from '../../../core/services/campana.service';
import { MaquinaService } from '../../../core/services/maquina.service';
import { MaquinaKatoService } from '../../../core/services/maquina-kato.service';
import { UsuarioService } from '../../../core/services/usuario.service';
import { VariedadService } from '../../../core/services/variedad.service';
import { ProductoService } from '../../../core/services/producto.service';
import { IngresoMateriaPrimaService } from '../../../core/services/ingreso-materia-prima.service';
import { CorteRequest, CorteSupervisor } from '../../../core/models/corte.model';
import { UsuarioResumen } from '../../../core/models/usuario.model';
import { Maquina } from '../../../core/models/maquina.model';
import { MaquinaKato } from '../../../core/models/maquina-kato.model';
import { Variedad } from '../../../core/models/variedad.model';
import { Producto } from '../../../core/models/producto.model';
import { LoadingSpinnerComponent } from '../../../shared/loading-spinner/loading-spinner.component';

/** Una tarjeta del carrusel: las filas (indices dentro del FormArray) de una misma maquina/modulo. */
export interface GrupoMaquina {
  maquinaId: number | null;
  indices: number[];
}

@Component({
  selector: 'app-corte-form',
  standalone: true,
  imports: [CalculadoraSumasDirective, 
    CommonModule,
    ReactiveFormsModule,
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSnackBarModule,
    MatCardModule,
    MatChipsModule,
    MatCheckboxModule,
    MatProgressSpinnerModule,
    LoadingSpinnerComponent,
    SelectorSupervisorComponent,
    ObservacionesRapidasComponent
  ],
  templateUrl: './corte-form.component.html',
  styleUrl: './corte-form.component.scss'
})
export class CorteFormComponent {
  private readonly fb = inject(FormBuilder);
  private readonly corteService = inject(CorteService);
  private readonly procesoDiarioService = inject(ProcesoDiarioService);
  private readonly campanaService = inject(CampanaService);
  private readonly maquinaService = inject(MaquinaService);
  private readonly maquinaKatoService = inject(MaquinaKatoService);
  private readonly usuarioService = inject(UsuarioService);
  private readonly variedadService = inject(VariedadService);
  private readonly productoService = inject(ProductoService);
  private readonly ingresoService = inject(IngresoMateriaPrimaService);
  private readonly observacionRapidaService = inject(ObservacionRapidaService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly procesoDiarioId = Number(this.route.snapshot.paramMap.get('procesoId'));
  private readonly corteIdParam = this.route.snapshot.paramMap.get('corteId');
  readonly esEdicion = this.corteIdParam !== null;
  readonly corteId = this.esEdicion ? Number(this.corteIdParam) : null;

  readonly numeroCorteSugerido = signal<number | null>(null);
  readonly cargandoPlantilla = signal(true);
  readonly guardando = signal(false);
  readonly maquinasDisponibles = signal<Maquina[]>([]);

  /** Tarjetas del carrusel (una por maquina). Se recalcula cuando cambian las filas o su maquina. */
  readonly grupos = signal<GrupoMaquina[]>([]);
  readonly tarjetaActiva = signal(0);
  @ViewChild('carrusel') private carrusel?: ElementRef<HTMLElement>;
  readonly supervisoresDisponibles = signal<UsuarioResumen[]>([]);
  readonly variedadesDisponibles = signal<Variedad[]>([]);
  /** Frases de uso frecuente del cultivo de la campana. */
  readonly observacionesRapidas = signal<ObservacionRapida[]>([]);
  readonly hayIngresoRegistrado = signal(false);
  readonly procesoEstado = signal<'ABIERTO' | 'CERRADO' | null>(null);
  readonly requiereRevision = signal(false);

  /** El producto de la campana usa la plantilla Vid: modulo + personas + jabas (sin kato ni kg). */
  readonly esVid = signal(false);

  private campanaId: number | null = null;

  /** variedadId -> peso promedio por jaba, segun el ultimo ingreso reportado. */
  private pesosPromedio = new Map<number, number>();

  /** maquinaId -> katos activos de esa maquina, para el select dependiente. */
  private katosPorMaquina = new Map<number, MaquinaKato[]>();

  /**
   * maquinaId -> supervisorId elegido para ESTE corte (null = sin supervisor).
   * Un solo supervisor por maquina y por hora. Se precarga con el del corte
   * anterior (plantilla) y, para una maquina nueva, con el sugerido de la maquina.
   */
  private supervisorPorMaquina = new Map<number, number | null>();

  /**
   * maquinaId -> observacion de ESTA maquina en ESTA hora. Nunca se hereda del corte
   * anterior: cada hora se anota lo que paso en esa hora.
   */
  private observacionPorMaquina = new Map<number, string>();

  /** Maquinas que salen a almorzar en ESTA hora. Nunca se hereda del corte anterior. */
  private almuerzoPorMaquina = new Set<number>();

  readonly form = this.fb.group({
    horaInicio: ['', Validators.required],
    horaFin: ['', Validators.required],
    observacion: [''],
    motivoAjuste: [''],
    detalles: this.fb.array([])
  });

  get detalles(): FormArray {
    return this.form.get('detalles') as FormArray;
  }

  constructor() {
    this.cargarDatosIniciales();
  }

  katosDisponiblesPara(maquinaId: number | null): MaquinaKato[] {
    if (maquinaId === null) return [];
    return this.katosPorMaquina.get(maquinaId) ?? [];
  }

  /** Maquinas que aparecen en el detalle, sin repetir y en orden de aparicion. */
  maquinasEnUso(): { id: number; nombre: string }[] {
    const vistas = new Set<number>();
    const resultado: { id: number; nombre: string }[] = [];

    for (const control of this.detalles.controls) {
      const id = control.get('maquinaId')?.value as number | null;
      if (id === null || id === undefined || vistas.has(id)) continue;
      vistas.add(id);
      const maquina = this.maquinasDisponibles().find((m) => m.id === id);
      resultado.push({ id, nombre: maquina?.nombre ?? `Máquina ${id}` });
    }
    return resultado;
  }

  supervisorDe(maquinaId: number): number | null {
    return this.supervisorPorMaquina.get(maquinaId) ?? null;
  }

  almuerzoDe(maquinaId: number): boolean {
    return this.almuerzoPorMaquina.has(maquinaId);
  }

  /** Todas las maquinas del corte estan en almuerzo: el reporte mostrara la barra "ALMUERZO DEL PERSONAL". */
  todoElPersonalAlmuerza(): boolean {
    const maquinas = this.maquinasEnUso();
    return maquinas.length > 0 && maquinas.every((m) => this.almuerzoDe(m.id));
  }

  onAlmuerzoChange(maquinaId: number, almuerza: boolean): void {
    if (almuerza) {
      this.almuerzoPorMaquina.add(maquinaId);
      // Una maquina en almuerzo no produce: sus filas quedan en 0.
      for (const control of this.detalles.controls) {
        if (control.get('maquinaId')?.value === maquinaId) {
          control.patchValue({ jabas: 0, pesoTotal: 0, kgPorEmpacador: 0 }, { emitEvent: false });
        }
      }
    } else {
      this.almuerzoPorMaquina.delete(maquinaId);
    }
  }

  marcarTodoElPersonalEnAlmuerzo(): void {
    this.maquinasEnUso().forEach((m) => this.onAlmuerzoChange(m.id, true));
  }

  observacionDe(maquinaId: number): string {
    return this.observacionPorMaquina.get(maquinaId) ?? '';
  }

  onObservacionChange(maquinaId: number, texto: string): void {
    this.observacionPorMaquina.set(maquinaId, texto);
  }

  agregarObservacionRapida(maquinaId: number, frase: string): void {
    this.onObservacionChange(maquinaId, agregarFrase(this.observacionDe(maquinaId), frase));
  }

  onSupervisorChange(maquinaId: number, supervisorId: number | null): void {
    this.supervisorPorMaquina.set(maquinaId, supervisorId ?? null);
  }

  /** Si la maquina aun no tiene supervisor definido en este corte, propone el sugerido de la maquina. */
  private asegurarSupervisor(maquinaId: number | null): void {
    if (maquinaId === null || maquinaId === undefined || this.supervisorPorMaquina.has(maquinaId)) return;
    const maquina = this.maquinasDisponibles().find((m) => m.id === maquinaId);
    this.supervisorPorMaquina.set(maquinaId, maquina?.supervisorId ?? null);
  }

  /** Los de la sede de la campana, mas el sugerido de alguna maquina aunque luego haya cambiado de sede. */
  private supervisoresParaCampana(
    todos: UsuarioResumen[], sedeId: number | undefined, maquinas: Maquina[]
  ): UsuarioResumen[] {
    const opciones = [...supervisoresDeSede(todos, sedeId)];
    maquinas.forEach((m) => {
      if (m.supervisorId && !opciones.some((u) => u.id === m.supervisorId)) {
        opciones.push({ id: m.supervisorId, nombreCompleto: m.supervisorNombre ?? `Usuario ${m.supervisorId}`, rol: 'SUPERVISOR' });
      }
    });
    return opciones;
  }

  /** Carga los supervisores del corte (plantilla o corte existente) y agrega a la lista a los que ya no estan activos. */
  private precargarSupervisores(supervisores: CorteSupervisor[] | undefined, activos: UsuarioResumen[]): void {
    const opciones = [...activos];
    this.supervisorPorMaquina.clear();
    this.observacionPorMaquina.clear();
    this.almuerzoPorMaquina.clear();

    (supervisores ?? []).forEach((s) => {
      if (s.almuerzo) {
        this.almuerzoPorMaquina.add(s.maquinaId);
      }
      this.supervisorPorMaquina.set(s.maquinaId, s.supervisorId);
      if (s.observacion) {
        this.observacionPorMaquina.set(s.maquinaId, s.observacion);
      }
      if (s.supervisorId !== null && !opciones.some((u) => u.id === s.supervisorId)) {
        opciones.push({
          id: s.supervisorId,
          nombreCompleto: s.supervisorNombre ?? `Usuario ${s.supervisorId}`,
          rol: 'SUPERVISOR'
        });
      }
    });

    this.supervisoresDisponibles.set(opciones);
  }

  private cargarDatosIniciales(): void {
    this.cargandoPlantilla.set(true);

    this.procesoDiarioService.obtener(this.procesoDiarioId).subscribe({
      next: (proceso) => {
        this.campanaId = proceso.campanaId;
        this.procesoEstado.set(proceso.estado);

        this.campanaService.obtener(proceso.campanaId).subscribe({
          next: (campana) => {
            // Aparte del resto: si fallan, el corte se puede registrar igual.
            this.observacionRapidaService.listar(campana.productoId).subscribe({
              next: (lista) => this.observacionesRapidas.set(lista),
              error: () => this.observacionesRapidas.set([])
            });

            const datosBase$ = forkJoin({
              ingresos: this.ingresoService.listar(this.procesoDiarioId),
              productos: this.productoService.listar().pipe(catchError(() => of([] as Producto[]))),
              variedades: this.variedadService.listarPorProducto(campana.productoId),
              maquinas: this.maquinaService.listarPorCampana(proceso.campanaId),
              supervisores: this.usuarioService.listarSupervisores().pipe(
                catchError(() => of([] as UsuarioResumen[]))
              )
            });

            const contenidoCorte$ = this.esEdicion
              ? this.corteService.obtener(this.procesoDiarioId, this.corteId!)
              : this.corteService.obtenerPlantillaSiguiente(this.procesoDiarioId);

            forkJoin({ base: datosBase$, corte: contenidoCorte$ }).subscribe({
              next: ({ base, corte }) => {
                const { ingresos, variedades, maquinas, supervisores, productos } = base;

                // Debe fijarse ANTES de crear las filas: define si el kato es obligatorio.
                this.esVid.set(productos.find((p) => p.id === campana.productoId)?.plantillaReporte === 'VID');

                this.variedadesDisponibles.set(variedades);
                this.maquinasDisponibles.set(maquinas);

                this.pesosPromedio.clear();
                ingresos.forEach((i) => {
                  if (i.pesoPromedioPorJaba !== null) {
                    this.pesosPromedio.set(i.variedadId, i.pesoPromedioPorJaba);
                  }
                });
                this.hayIngresoRegistrado.set(ingresos.length > 0);

                const cargasKatos = maquinas.map((m) =>
                  this.maquinaKatoService.listarPorMaquina(m.id, true).pipe(
                    catchError(() => of([] as MaquinaKato[]))
                  )
                );

                forkJoin(cargasKatos.length > 0 ? cargasKatos : [of([] as MaquinaKato[])]).subscribe({
                  next: (listas) => {
                    maquinas.forEach((m, i) => this.katosPorMaquina.set(m.id, listas[i] ?? []));

                    // Primero los supervisores del corte: al agregar filas, las maquinas
                    // que ya tienen supervisor lo conservan y solo las nuevas usan el sugerido.
                    this.precargarSupervisores((corte as any).supervisores, this.supervisoresParaCampana(supervisores, campana.sedeId, maquinas));

                    if (this.esEdicion) {
                      const c = corte as any;
                      this.numeroCorteSugerido.set(c.numeroCorte);
                      this.requiereRevision.set(c.requiereRevision);
                      this.form.patchValue({
                        horaInicio: c.horaInicio.substring(0, 5),
                        horaFin: c.horaFin.substring(0, 5),
                        observacion: c.observacion ?? ''
                      });
                      c.detalles.forEach((d: any) =>
                        this.agregarDetalle(
                          d.maquinaId, d.maquinaKatoId, d.variedadId,
                          d.jabas, d.pesoTotal, d.empacadores, d.kgPorEmpacador
                        )
                      );
                    } else {
                      const p = corte as any;
                      this.numeroCorteSugerido.set(p.numeroCorteSugerido);
                      this.form.patchValue({
                        horaInicio: p.horaInicio.substring(0, 5),
                        horaFin: p.horaFin.substring(0, 5)
                      });
                      if (p.detalles.length > 0) {
                        p.detalles.forEach((d: any) =>
                          this.agregarDetalle(
                            d.maquinaId, d.maquinaKatoId, d.variedadId,
                            d.jabas, d.pesoTotal, d.empacadores, d.kgPorEmpacador
                          )
                        );
                      } else {
                        this.agregarDetalle();
                      }
                    }

                    this.cargandoPlantilla.set(false);
                  }
                });
              },
              error: () => {
                this.cargandoPlantilla.set(false);
                this.snackBar.open('Error al cargar el corte', 'Cerrar', { duration: 4000 });
              }
            });
          }
        });
      }
    });
  }

  agregarDetalle(
    maquinaId: number | null = null,
    maquinaKatoId: number | null = null,
    variedadId: number | null = null,
    jabas = 0,
    pesoTotal = 0,
    empacadores = 0,
    kgPorEmpacador = 0,
    posicion?: number
  ): void {
    const grupo = this.fb.group({
      maquinaId: [maquinaId, Validators.required],
      maquinaKatoId: [maquinaKatoId, this.esVid() ? [] : Validators.required],
      variedadId: [variedadId, Validators.required],
      jabas: [jabas, [Validators.required, Validators.min(0)]],
      pesoTotal: [pesoTotal, [Validators.required, Validators.min(0)]],
      empacadores: [empacadores, [Validators.required, Validators.min(0)]],
      kgPorEmpacador: [kgPorEmpacador, [Validators.required, Validators.min(0)]]
    });

    this.configurarAutoCalculo(grupo);
    this.asegurarSupervisor(maquinaId);
    if (posicion === undefined) {
      this.detalles.push(grupo);
    } else {
      this.detalles.insert(posicion, grupo);
    }
    this.refrescarGrupos();
  }

  /** Agrupa las filas por maquina (orden de aparicion). Las filas sin maquina eligen cada una su tarjeta. */
  refrescarGrupos(): void {
    const grupos: GrupoMaquina[] = [];
    this.detalles.controls.forEach((g, i) => {
      const id = g.get('maquinaId')?.value as number | null;
      const existente = id !== null && id !== undefined ? grupos.find((x) => x.maquinaId === id) : undefined;
      if (existente) existente.indices.push(i);
      else grupos.push({ maquinaId: id ?? null, indices: [i] });
    });
    this.grupos.set(grupos);
    if (this.tarjetaActiva() >= grupos.length) this.tarjetaActiva.set(Math.max(0, grupos.length - 1));
  }

  /** Atajo para la plantilla: el FormGroup de la fila `i` del FormArray. */
  grupo(i: number): AbstractControl {
    return this.detalles.at(i);
  }

  nombreMaquina(id: number | null): string {
    return id === null ? 'Elegir máquina' : this.maquinasDisponibles().find((m) => m.id === id)?.nombre ?? `#${id}`;
  }

  /** Nueva fila (otro kato/variedad) dentro de la tarjeta de una maquina; queda pegada a sus filas. */
  agregarFilaEnGrupo(g: GrupoMaquina): void {
    const ultimo = g.indices[g.indices.length - 1];
    this.agregarDetalle(g.maquinaId, null, null, 0, 0, 0, 0, ultimo + 1);
  }

  /** Nueva tarjeta vacia al final del carrusel. */
  agregarMaquina(): void {
    this.agregarDetalle();
    setTimeout(() => this.irATarjeta(this.grupos().length - 1));
  }

  /** Elegir la maquina de una tarjeta nueva (todas sus filas pasan a esa maquina). */
  asignarMaquinaAGrupo(g: GrupoMaquina, maquinaId: number): void {
    g.indices.forEach((i) => this.detalles.at(i).get('maquinaId')?.setValue(maquinaId));
  }

  totalGrupo(g: GrupoMaquina): { jabas: number; peso: number } {
    let jabas = 0;
    let peso = 0;
    for (const i of g.indices) {
      jabas += Number(this.detalles.at(i).get('jabas')?.value) || 0;
      peso += Number(this.detalles.at(i).get('pesoTotal')?.value) || 0;
    }
    return { jabas, peso: Math.round(peso * 100) / 100 };
  }

  irATarjeta(indice: number): void {
    const el = this.carrusel?.nativeElement;
    const tarjeta = el?.querySelectorAll<HTMLElement>('.tarjeta-maquina')[indice];
    if (!el || !tarjeta) return;
    el.scrollTo({ left: tarjeta.offsetLeft + tarjeta.offsetWidth / 2 - el.clientWidth / 2, behavior: 'smooth' });
    this.tarjetaActiva.set(indice);
  }

  /** Marca como activa la tarjeta mas cercana al centro mientras se desliza. */
  alDeslizar(): void {
    const el = this.carrusel?.nativeElement;
    if (!el) return;
    const centro = el.scrollLeft + el.clientWidth / 2;
    let mejor = 0;
    let distancia = Infinity;
    el.querySelectorAll<HTMLElement>('.tarjeta-maquina').forEach((t, i) => {
      const d = Math.abs(t.offsetLeft + t.offsetWidth / 2 - centro);
      if (d < distancia) {
        distancia = d;
        mejor = i;
      }
    });
    this.tarjetaActiva.set(mejor);
  }

  private configurarAutoCalculo(grupo: FormGroup): void {
    grupo.get('maquinaId')?.valueChanges.subscribe((maquinaId) => {
      grupo.get('maquinaKatoId')?.setValue(null);
      this.asegurarSupervisor(maquinaId);
      this.sincronizarKatos();
      this.refrescarGrupos();
    });

    const recalcularPesoTotal = () => {
      const variedadId = grupo.get('variedadId')?.value;
      const jabas = grupo.get('jabas')?.value;
      const pesoPromedio = variedadId !== null ? this.pesosPromedio.get(variedadId) : undefined;

      if (pesoPromedio !== undefined && jabas !== null && jabas !== undefined && jabas > 0) {
        const pesoCalculado = Math.round(jabas * pesoPromedio * 100) / 100;
        grupo.get('pesoTotal')?.setValue(pesoCalculado, { emitEvent: true });
      }
    };

    // Arandano: el equipo de empacadores es UNO por kato (aunque la kato haya pasado varias variedades),
    // asi que el calculo se hace por kato, no por fila. Vid sigue calculando por fila.
    const recalcularKgPorEmpacador = () => {
      if (!this.esVid()) {
        this.sincronizarKatos();
        return;
      }
      const pesoTotal = grupo.get('pesoTotal')?.value;
      const empacadores = grupo.get('empacadores')?.value;

      if (pesoTotal !== null && pesoTotal !== undefined && empacadores) {
        const kg = Math.round((pesoTotal / empacadores) * 100) / 100;
        grupo.get('kgPorEmpacador')?.setValue(kg, { emitEvent: false });
      }
    };

    grupo.get('jabas')?.valueChanges.subscribe(recalcularPesoTotal);
    grupo.get('variedadId')?.valueChanges.subscribe(recalcularPesoTotal);
    grupo.get('pesoTotal')?.valueChanges.subscribe(recalcularKgPorEmpacador);
    grupo.get('empacadores')?.valueChanges.subscribe(recalcularKgPorEmpacador);
    grupo.get('maquinaKatoId')?.valueChanges.subscribe(() => this.sincronizarKatos());
  }

  /** Clave de la kato de una fila (maquina + kato); null si todavia no se eligio o es Vid. */
  private claveKato(grupo: AbstractControl): string | null {
    if (this.esVid()) return null;
    const m = grupo.get('maquinaId')?.value;
    const k = grupo.get('maquinaKatoId')?.value;
    return m && k ? `${m}|${k}` : null;
  }

  /**
   * True si la fila es una variedad adicional de una kato que ya aparece mas arriba. Esa fila NO pide
   * empacadores: el equipo es el de la primera fila de la kato (una sola cantidad por kato).
   */
  repiteKato(index: number): boolean {
    const clave = this.claveKato(this.detalles.at(index));
    if (!clave) return false;
    return this.detalles.controls.slice(0, index).some((g) => this.claveKato(g) === clave);
  }

  /**
   * Deja consistente cada kato: todas sus filas llevan los empacadores de la primera, y kg/empacador
   * se calcula con el peso de TODA la kato (suma de variedades) entre esos empacadores.
   */
  private sincronizarKatos(): void {
    const porKato = new Map<string, AbstractControl[]>();
    for (const g of this.detalles.controls) {
      const clave = this.claveKato(g);
      if (!clave) {
        const emp = Number(g.get('empacadores')?.value) || 0;
        const peso = Number(g.get('pesoTotal')?.value) || 0;
        if (emp > 0) {
          g.get('kgPorEmpacador')?.setValue(Math.round((peso / emp) * 100) / 100, { emitEvent: false });
        }
        continue;
      }
      porKato.set(clave, [...(porKato.get(clave) ?? []), g]);
    }
    for (const filas of porKato.values()) {
      const empacadores = Number(filas[0].get('empacadores')?.value) || 0;
      const peso = filas.reduce((t, g) => t + (Number(g.get('pesoTotal')?.value) || 0), 0);
      const kg = empacadores > 0 ? Math.round((peso / empacadores) * 100) / 100 : 0;
      for (const g of filas) {
        g.get('empacadores')?.setValue(empacadores, { emitEvent: false });
        g.get('kgPorEmpacador')?.setValue(kg, { emitEvent: false });
      }
    }
  }

  /** Rend/persona = jabas / personas (siempre calculado, igual que en el reporte). */
  rendimiento(grupo: AbstractControl): number | null {
    const jabas = Number(grupo.get('jabas')?.value) || 0;
    const personas = Number(grupo.get('empacadores')?.value) || 0;
    return personas > 0 ? Math.round(jabas / personas) : null;
  }

  /** Minutos entre "Desde" y "Hasta" (null si falta alguno o el rango es invalido). */
  duracionMinutos(): number | null {
    const { horaInicio, horaFin } = this.form.getRawValue();
    if (!horaInicio || !horaFin) return null;
    const [h1, m1] = horaInicio.split(':').map(Number);
    const [h2, m2] = horaFin.split(':').map(Number);
    const minutos = h2 * 60 + m2 - (h1 * 60 + m1);
    return minutos > 0 ? minutos : null;
  }

  /**
   * Avisos en vivo (solo Vid). No bloquean el guardado: son las mismas reglas que valida
   * el servidor, mostradas antes de guardar para corregir el dato a tiempo.
   */
  avisosVid(): string[] {
    if (!this.esVid()) return [];
    const avisos: string[] = [];

    const minutos = this.duracionMinutos();
    if (minutos !== null && (minutos < 55 || minutos > 65)) {
      avisos.push(`Esta hora dura ${minutos} min; lo normal es 60. Verifica el horario.`);
    }

    this.detalles.controls.forEach((grupo) => {
      const maquinaId = grupo.get('maquinaId')?.value as number | null;
      if (maquinaId === null || maquinaId === undefined || this.almuerzoDe(maquinaId)) return;

      const nombre = this.maquinasDisponibles().find((m) => m.id === maquinaId)?.nombre ?? `Módulo ${maquinaId}`;
      const jabas = Number(grupo.get('jabas')?.value) || 0;
      const personas = Number(grupo.get('empacadores')?.value) || 0;

      if (jabas > 0 && personas === 0) {
        avisos.push(`${nombre}: hay jabas pero 0 personas.`);
      }
      if (personas > 0 && jabas === 0 && !this.observacionDe(maquinaId).trim()) {
        avisos.push(`${nombre}: hay personas pero 0 jabas. Si fue un paro, anótalo en la observación.`);
      }
    });
    return avisos;
  }

  eliminarDetalle(index: number): void {
    this.detalles.removeAt(index);
    this.sincronizarKatos();
    this.refrescarGrupos();
  }

  private construirRequest(): CorteRequest {
    if (!this.esVid()) this.sincronizarKatos();
    const raw = this.form.getRawValue();

    return {
      clienteUuid: crypto.randomUUID(),
      horaInicio: raw.horaInicio!,
      horaFin: raw.horaFin!,
      observacion: raw.observacion || null,
      motivoAjuste: raw.motivoAjuste || null,
      detalles: raw.detalles!.map((d: any, i: number) => ({
        clienteUuid: null,
        maquinaId: d.maquinaId,
        maquinaNombre: null,
        maquinaKatoId: d.maquinaKatoId,
        katoNombre: null,
        variedadId: d.variedadId,
        variedadNombre: null,
        jabas: Number(d.jabas) || 0,
        pesoTotal: d.pesoTotal,
        empacadores: d.empacadores,
        kgPorEmpacador: d.kgPorEmpacador,
        orden: i + 1
      })),
      supervisores: this.maquinasEnUso().map((m) => ({
        maquinaId: m.id,
        maquinaNombre: null,
        supervisorId: this.supervisorDe(m.id),
        supervisorNombre: null,
        observacion: this.observacionDe(m.id).trim() || null,
        almuerzo: this.almuerzoDe(m.id)
      }))
    };
  }

  guardar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.snackBar.open('Revisa los campos marcados en rojo', 'Cerrar', { duration: 3000 });
      return;
    }

    if (this.esEdicion && this.procesoEstado() === 'CERRADO' && !this.form.getRawValue().motivoAjuste) {
      this.snackBar.open('Este proceso ya está cerrado: indica un motivo para editar este corte', 'Cerrar', { duration: 4000 });
      return;
    }

    this.guardando.set(true);
    const request = this.construirRequest();

    const accion$ = this.esEdicion
      ? this.corteService.actualizar(this.procesoDiarioId, this.corteId!, request)
      : this.corteService.crear(this.procesoDiarioId, request);

    accion$.subscribe({
      next: () => {
        this.guardando.set(false);
        this.snackBar.open(this.esEdicion ? 'Corte actualizado' : 'Corte guardado', 'Cerrar', { duration: 3000 });
        this.volver();
      },
      error: (err) => {
        this.guardando.set(false);
        this.snackBar.open(err.error?.message ?? 'Error al guardar el corte', 'Cerrar', { duration: 4000 });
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
