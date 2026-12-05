/**
 * Los avances de Vid de un dia (uno por planta) calculados en el dispositivo. Espejo de la parte de planta de
 * AvanceVidService.calcular (servidor): mismas reglas, para que el avance sin conexion sea igual al del servidor.
 * Funciones puras, sin Angular.
 */
import { Advertencia } from '../models/advertencia.model';
import { Arrastre } from '../models/proceso-diario.model';
import {
  HoraVid, LayoutAvance, LoteVid, ResultadoVid, calcularVid, porPlantaVid, validarHorasVid, validarResultadoVid
} from './vid-calculo';

/** Una planta activa de la sede con su configuracion de avance. */
export interface PlantaAvance {
  id: number;
  nombre: string;
  orden: number;
  principal: boolean;
  layout: LayoutAvance;
  mensajePlantilla: string | null;
}

/** Un avance listo para dibujar: lo de UNA planta (o, en el layout combinado, el de todas). */
export interface AvancePlanta {
  plantaId: number;
  nombre: string;
  principal: boolean;
  layout: LayoutAvance;
  mensajePlantilla: string | null;
  /** Texto que cierra el resumen por supervisor ("TOTAL FRESCO"); null = "TOTAL". */
  etiquetaTotal: string | null;
  horas: HoraVid[];
  resultado: ResultadoVid;
}

export interface EntradaAvancesVid {
  fechaProceso: string;
  /** Todas las horas del dia, numeradas, con la planta de cada modulo. */
  horas: HoraVid[];
  /** Plantas activas de la sede, de menor a mayor orden. */
  plantas: PlantaAvance[];
  /** Ingreso del dia; plantaId null = la principal (copias anteriores al V23). */
  ingresos: (LoteVid & { plantaId: number | null })[];
  arrastre: Arrastre;
  /** Proyeccion (o meta) digitada por planta. */
  proyeccionDe: (plantaId: number) => number | null;
  stockAnterior: number | null;
  stockAnteriorFecha: string | null;
  descontarOtrasPlantas: boolean;
}

const suma = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
const lote = (l: { fechaCosecha: string; jabas: number }): LoteVid => ({ fecha: l.fechaCosecha, jabas: Number(l.jabas) || 0 });

export function construirAvancesVid(e: EntradaAvancesVid): { reportes: AvancePlanta[]; advertencias: Advertencia[] } {
  const principal = e.plantas[0];
  const idPrincipal = principal.id;
  const dePlanta = (i: { plantaId: number | null }): number => i.plantaId ?? idPrincipal;
  const reportes: AvancePlanta[] = [];
  const combinado = e.plantas.length === 1 || principal.layout === 'COMBINADO';

  if (combinado) {
    // Un solo avance con todos los modulos (sedes de una planta, o layout combinado del V22).
    const lotes = e.ingresos.map((i) => ({ fecha: i.fecha, jabas: i.jabas }));
    const resultado = calcularVid(e.horas, {
      fechaProceso: e.fechaProceso,
      ingresoDia: suma(lotes.map((l) => l.jabas)),
      ingresoAnterior: Number(e.arrastre.ingresoAnteriorJabas) || 0,
      acumuladoAnterior: Number(e.arrastre.acumuladoAnteriorJabas) || 0,
      proyeccion: e.proyeccionDe(idPrincipal),
      stockAnterior: e.stockAnterior,
      stockAnteriorFecha: e.stockAnteriorFecha,
      ingresosDia: lotes,
      ingresosAnteriores: e.arrastre.ingresosAnteriores?.map(lote) ?? null
    });
    reportes.push({
      plantaId: idPrincipal, nombre: principal.nombre, principal: true, mensajePlantilla: principal.mensajePlantilla,
      layout: e.plantas.length === 1 ? principal.layout : 'COMBINADO', etiquetaTotal: null, horas: e.horas, resultado
    });
  } else {
    for (const p of e.plantas) {
      const esPrincipal = p.id === idPrincipal;
      const horasP = porPlantaVid(e.horas, p.id);
      const ingresosP = e.ingresos.filter((i) => dePlanta(i) === p.id);
      const trabajo = horasP.length > 0 || ingresosP.length > 0 || e.proyeccionDe(p.id) != null;
      if (!esPrincipal && !trabajo) continue; // Una planta que hoy no hizo nada no genera avance.

      const previo = e.arrastre.porPlanta?.find((a) => a.plantaId === p.id);
      let descuentoDia = 0;
      let descuentoAnterior = 0;
      if (esPrincipal && e.descontarOtrasPlantas) {
        // Lo procesado por las demas plantas sale del stock de la principal.
        for (const h of e.horas) {
          for (const m of h.modulos) {
            if (m.planta && !m.planta.principal) descuentoDia += Number(m.jabas) || 0;
          }
        }
        for (const a of e.arrastre.porPlanta ?? []) {
          if (a.plantaId !== idPrincipal) descuentoAnterior += Number(a.acumuladoAnteriorJabas) || 0;
        }
      }
      const resultado = calcularVid(horasP, {
        fechaProceso: e.fechaProceso,
        ingresoDia: suma(ingresosP.map((i) => i.jabas)),
        ingresoAnterior: Number(previo?.ingresoAnteriorJabas) || 0,
        acumuladoAnterior: Number(previo?.acumuladoAnteriorJabas) || 0,
        proyeccion: e.proyeccionDe(p.id),
        stockAnterior: esPrincipal ? e.stockAnterior : null,
        stockAnteriorFecha: esPrincipal ? e.stockAnteriorFecha : null,
        ingresosDia: ingresosP.map((i) => ({ fecha: i.fecha, jabas: i.jabas })),
        ingresosAnteriores: previo?.ingresosAnteriores.map(lote) ?? [],
        descuentoOtrasDia: descuentoDia,
        descuentoOtrasAnterior: descuentoAnterior
      });
      reportes.push({
        plantaId: p.id, nombre: p.nombre, principal: esPrincipal, layout: p.layout,
        mensajePlantilla: p.mensajePlantilla, etiquetaTotal: `TOTAL ${p.nombre.toLocaleUpperCase('es')}`,
        horas: horasP, resultado
      });
    }
  }

  const advertencias: Advertencia[] = [...validarHorasVid(e.horas)];
  for (const r of reportes) {
    for (const a of validarResultadoVid(r.resultado, r.layout !== 'META_PROCESO')) {
      advertencias.push(reportes.length > 1 ? { ...a, mensaje: `${r.nombre}: ${a.mensaje}` } : a);
    }
  }
  return { reportes, advertencias };
}
