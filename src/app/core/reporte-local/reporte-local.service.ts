import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { Advertencia } from '../models/advertencia.model';
import { AvanceVivoResponse } from '../models/avance-vivo.model';
import { Corte } from '../models/corte.model';
import { Maquina } from '../models/maquina.model';
import { CampanaService } from '../services/campana.service';
import { CorteService } from '../services/corte.service';
import { IngresoMateriaPrimaService } from '../services/ingreso-materia-prima.service';
import { MaquinaService } from '../services/maquina.service';
import { ProcesoDiarioService } from '../services/proceso-diario.service';
import { ProductoService } from '../services/producto.service';
import { respuestaAvanceLocal } from './avance-vivo-local';
import { Imagen, cargarImagen, renderizarReportePng } from './reporte-canvas';
import { ReporteDatos, construirDatosReporte } from './reporte-datos';
import { HoraVid, PLANTA_UNICA, PlantaVid, fusionarPorModuloVid, numerarHorasVid } from './vid-calculo';
import { AvancePlanta, PlantaAvance, construirAvancesVid } from './vid-avances';
import { Planta } from '../models/planta.model';
import { PlantaService } from '../services/planta.service';
import { Arrastre } from '../models/proceso-diario.model';
import { renderizarReporteVidPng } from './vid-canvas';

export interface ReporteLocal {
  /** Datos de la plantilla Arandano (null si el producto usa la de Vid). */
  datos: ReporteDatos | null;
  /** Calculo de la plantilla Vid (null si es Arandano): un avance por planta y las advertencias del dia. */
  vid: { reportes: AvancePlanta[]; advertencias: Advertencia[] } | null;
  estado: 'ABIERTO' | 'CERRADO';
  plantilla: 'ARANDANO' | 'VID';
  producto: string;
  anio: number | null;
  sede: string | null;
  fecha: string;
  version: string;
}

/** Nombre del archivo de foto a partir del producto ("Vid" -> "vid"), como en el servidor. */
export function slugProducto(nombre: string): string {
  return nombre.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

/** Planta de cada modulo; las maquinas guardadas antes de existir las plantas no la traen. */
export function plantasPorMaquina(maquinas: Maquina[]): Map<number, PlantaVid> {
  return new Map(maquinas.filter((m) => m.plantaId != null).map((m) => [m.id, {
    id: m.plantaId!, nombre: m.plantaNombre ?? '', orden: m.plantaOrden ?? 0, principal: m.plantaPrincipal ?? true
  }]));
}

/**
 * Plantas activas con su configuracion de avance. Sin la lista de la sede (copia antigua sin conexion) se deducen de
 * los modulos: la principal usa "ingresos y stock" y las demas "meta de proceso", como en el servidor.
 */
export function plantasDeAvance(sede: Planta[], porMaquina: Map<number, PlantaVid>): PlantaAvance[] {
  const activas = sede.filter((p) => p.activa).sort((a, b) => a.orden - b.orden || a.id - b.id);
  if (activas.length) {
    return activas.map((p, i) => ({
      id: p.id, nombre: p.nombre, orden: p.orden, principal: i === 0,
      layout: p.layout ?? (i === 0 ? 'INGRESOS_STOCK' : 'META_PROCESO'), mensajePlantilla: p.mensajePlantilla ?? null
    }));
  }
  const vistas = new Map<number, PlantaVid>();
  for (const p of porMaquina.values()) if (p.id != null) vistas.set(p.id, p);
  const lista = [...vistas.values()].sort((a, b) => a.orden - b.orden || a.id! - b.id!);
  if (!lista.length) {
    return [{ id: 0, nombre: '', orden: 0, principal: true, layout: 'INGRESOS_STOCK', mensajePlantilla: null }];
  }
  return lista.map((p, i) => ({
    id: p.id!, nombre: p.nombre, orden: p.orden, principal: i === 0,
    layout: i === 0 ? 'INGRESOS_STOCK' : 'META_PROCESO', mensajePlantilla: null
  }));
}

/** Corte guardado -> hora de Vid (espejo de AvanceVidService.mapearHora): un modulo por detalle. */
export function horaVidDeCorte(
  c: Corte,
  supervisorPorMaquina: Map<number, string | null>,
  plantaPorMaquina: Map<number, PlantaVid> = new Map(),
  plantaPorDefecto: PlantaVid = PLANTA_UNICA
): HoraVid {
  const porMaquina = new Map((c.supervisores ?? []).map((s) => [s.maquinaId, s]));
  const detalles = c.detalles
    .map((d, i) => ({ d, i }))
    .sort((a, b) => (a.d.orden ?? 0) - (b.d.orden ?? 0) || a.i - b.i)
    .map((x) => x.d);
  return {
    numero: c.numeroCorte,
    inicio: c.horaInicio,
    fin: c.horaFin,
    fechaCosecha: c.fechaCosecha ?? null,
    totalAjustado: c.jabasTotalAjustado ?? null,
    modulos: fusionarPorModuloVid(detalles.map((d) => {
      const cm = porMaquina.get(d.maquinaId);
      return {
        maquinaId: d.maquinaId,
        modulo: d.maquinaNombre ?? '',
        variedad: d.variedadNombre ?? '',
        personas: d.empacadores ?? 0,
        jabas: d.jabas,
        // Con fila de supervisor del corte manda esa (aunque venga vacia); sin fila, el de la maquina.
        supervisor: cm ? cm.supervisorNombre : supervisorPorMaquina.get(d.maquinaId) ?? null,
        observacion: cm ? cm.observacion : null,
        almuerzo: !!cm?.almuerzo,
        planta: plantaPorMaquina.get(d.maquinaId) ?? plantaPorDefecto
      };
    }))
  };
}

/**
 * Arma el reporte (PNG, avance en vivo y advertencias) en el dispositivo, con lo que haya guardado.
 *
 * Por que reutiliza los servicios HTTP normales: el interceptor offline ya responde esas lecturas
 * desde IndexedDB (incluyendo los cortes pendientes de sync), asi que este servicio no toca la
 * base directamente y siempre ve lo mismo que el resto de pantallas.
 */
@Injectable({ providedIn: 'root' })
export class ReporteLocalService {
  private readonly procesos = inject(ProcesoDiarioService);
  private readonly campanas = inject(CampanaService);
  private readonly cortes = inject(CorteService);
  private readonly ingresos = inject(IngresoMateriaPrimaService);
  private readonly maquinas = inject(MaquinaService);
  private readonly productos = inject(ProductoService);
  private readonly plantasSvc = inject(PlantaService);

  obtener(procesoId: number): Observable<ReporteLocal> {
    return this.procesos.obtener(procesoId).pipe(
      switchMap((proceso) =>
        this.campanas.obtener(proceso.campanaId).pipe(
          switchMap((campana) =>
            forkJoin({
              ingresos: this.ingresos.listar(procesoId),
              lista: this.cortes.listar(procesoId),
              // Con las inactivas: un modulo dado de baja durante el dia conserva su planta y supervisor.
              maquinas: this.maquinas.listarPorCampana(proceso.campanaId, true).pipe(
                catchError(() => this.maquinas.listarPorCampana(proceso.campanaId)),
                catchError(() => of([] as Maquina[]))),
              productos: this.productos.listar().pipe(catchError(() => of([]))),
              // Layout y mensaje de cada planta; sin ellos (copia antigua) se deducen de los modulos.
              plantasSede: (proceso.sedeId != null
                ? this.plantasSvc.listar(proceso.sedeId).pipe(catchError(() => of([] as Planta[])))
                : of([] as Planta[])),
              arrastre: this.procesos.arrastre(procesoId).pipe(
                catchError(() => of<Arrastre>({ ingresoAnteriorJabas: 0, acumuladoAnteriorJabas: 0 })))
            }).pipe(
              map(({ ingresos, lista, maquinas, productos, arrastre, plantasSede }) => {
                const plantilla = productos.find((p) => p.id === campana.productoId)?.plantillaReporte
                  ?? (/vid|uva/i.test(campana.productoNombre) ? 'VID' : 'ARANDANO');
                const supervisorPorMaquina = new Map(maquinas.map((m) => [m.id, m.supervisorNombre]));
                const cortes = lista as Corte[];
                const base = {
                  estado: proceso.estado as 'ABIERTO' | 'CERRADO', plantilla, producto: campana.productoNombre,
                  anio: campana.anio ?? null, sede: proceso.sedeNombre ?? null, fecha: proceso.fecha,
                  version: `local:${proceso.proyeccionJabas ?? ''}:${(proceso.proyecciones ?? []).map((x) => `${x.plantaId}=${x.jabas}`).join(',')}:` +
                    `${proceso.descontarOtrasPlantas ? 1 : 0}:${proceso.stockAnteriorJabas ?? ''}:${proceso.stockAnteriorFecha ?? ''}:${lista.length}:${ingresos.length}:` +
                    lista.map((c) => `${c.pesoTotalEfectivo}/${c.jabasTotalEfectivo}`).join(',')
                };
                if (plantilla === 'VID') {
                  const plantas = plantasPorMaquina(maquinas);
                  const config = plantasDeAvance(plantasSede, plantas);
                  const principal = plantas.size ? [...plantas.values()].find((p) => p.principal) ?? PLANTA_UNICA : PLANTA_UNICA;
                  const horas = numerarHorasVid([...cortes].sort((a, b) => a.numeroCorte - b.numeroCorte)
                    .map((c) => horaVidDeCorte(c, supervisorPorMaquina, plantas, principal)));
                  const idPrincipal = config[0].id;
                  const { reportes, advertencias } = construirAvancesVid({
                    fechaProceso: proceso.fecha,
                    horas,
                    plantas: config,
                    ingresos: ingresos.map((i) => ({
                      fecha: i.fechaCosecha ?? proceso.fecha, jabas: Number(i.jabas) || 0, plantaId: i.plantaId ?? null
                    })),
                    arrastre,
                    // Con el detalle por planta manda; una copia antigua solo conocia la de la planta principal.
                    proyeccionDe: (id) => proceso.proyecciones
                      ? proceso.proyecciones.find((x) => x.plantaId === id)?.jabas ?? null
                      : id === idPrincipal ? proceso.proyeccionJabas ?? null : null,
                    stockAnterior: proceso.stockAnteriorJabas ?? null,
                    stockAnteriorFecha: proceso.stockAnteriorFecha ?? null,
                    descontarOtrasPlantas: !!proceso.descontarOtrasPlantas
                  });
                  return { ...base, datos: null, vid: { reportes, advertencias } };
                }
                const datos = construirDatosReporte(
                  {
                    fechaProceso: proceso.fecha, productoNombre: campana.productoNombre, anio: campana.anio ?? null,
                    sedeNombre: proceso.sedeNombre, supervisorPorMaquina
                  },
                  ingresos, cortes
                );
                return { ...base, datos, vid: null };
              })
            )
          )
        )
      )
    );
  }

  /** PNG del reporte dibujado en el dispositivo (Arandano, o el avance de una planta de Vid; sin planta, el primero). */
  imagen(procesoId: number, plantaId?: number | null): Observable<Blob> {
    return this.obtener(procesoId).pipe(
      switchMap(async (r) => {
        if (r.plantilla === 'VID' && r.vid) {
          const avance = r.vid.reportes.find((a) => a.plantaId === plantaId) ?? r.vid.reportes[0];
          const slug = slugProducto(r.producto);
          const [logo, izq, der] = await Promise.all([
            cargarImagen('reporte/logo-beta-transparente.png'),
            this.foto(slug, '-izq'),
            this.foto(slug, '')
          ]);
          return renderizarReporteVidPng({
            titulo: 'AVANCE POR HORA DE SELECCIÓN ' + r.producto.toLocaleUpperCase('en-US') + (r.anio != null ? ' ' + r.anio : ''),
            fechaProceso: r.fecha, resultado: avance.resultado, logo, fotoIzquierda: izq ?? der, fotoDerecha: der,
            layout: avance.layout, etiquetaTotal: avance.etiquetaTotal
          });
        }
        const [logo, foto] = await Promise.all([cargarImagen('reporte/logo-beta.png'), cargarImagen('reporte/producto-arandano.png')]);
        return renderizarReportePng(r.datos!, { logo, foto });
      })
    );
  }

  /** Los avances del dia (uno por planta que trabajo). Vacio si el producto no usa la plantilla Vid. */
  reportesVid(procesoId: number): Observable<AvancePlanta[]> {
    return this.obtener(procesoId).pipe(map((r) => r.vid?.reportes ?? []));
  }

  /** Foto del producto ("Vid" -> producto-vid.png; si el nombre termina en "s", tambien sin ella). */
  private async foto(slug: string, sufijo: string): Promise<Imagen | null> {
    let img = await cargarImagen(`reporte/producto-${slug}${sufijo}.png`);
    if (!img && slug.endsWith('s')) img = await cargarImagen(`reporte/producto-${slug.slice(0, -1)}${sufijo}.png`);
    return img;
  }

  avance(procesoId: number): Observable<AvanceVivoResponse> {
    return this.obtener(procesoId).pipe(
      map((r) =>
        r.plantilla === 'VID'
          ? ({
              procesoDiarioId: procesoId, plantilla: 'VID', estadoProceso: r.estado, disponible: false,
              mensaje: 'La vista en linea de Vid aun no esta disponible. Use la imagen del reporte.',
              version: r.version, generadoEn: new Date().toISOString(), avance: null
            } as AvanceVivoResponse)
          : respuestaAvanceLocal(procesoId, r.estado, r.datos!, r.version)
      )
    );
  }

  /** Advertencias de consistencia de Vid (lista vacia en Arandano). */
  advertencias(procesoId: number): Observable<Advertencia[]> {
    return this.obtener(procesoId).pipe(map((r) => r.vid?.advertencias ?? []));
  }
}
