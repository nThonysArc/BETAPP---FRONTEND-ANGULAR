/**
 * Calculo del "Avance por hora de seleccion" de Vid en el dispositivo (espejo de AvanceVid.java y
 * ValidadorAvanceVid.java). Funciones puras, sin Angular: la aritmetica del reporte vive aqui y en el
 * servidor con las mismas reglas, y se verifica contra el servidor con la prueba de paridad.
 */
import { Advertencia } from '../models/advertencia.model';

/** Planta de proceso de un modulo. La principal es la de la sede; las demas se resaltan en el resumen. */
export interface PlantaVid {
  id: number | null;
  nombre: string;
  orden: number;
  principal: boolean;
}

/** Formato del avance de una planta (catalogo cerrado, igual que LayoutAvance en el servidor). */
export type LayoutAvance = 'INGRESOS_STOCK' | 'META_PROCESO' | 'COMBINADO';

export const PLANTA_UNICA: PlantaVid = { id: null, nombre: '', orden: 0, principal: true };

export interface LoteVid {
  fecha: string; // 'YYYY-MM-DD'
  jabas: number;
}

export interface ModuloHora {
  maquinaId: number | null;
  modulo: string;
  variedad: string;
  personas: number;
  jabas: number;
  supervisor: string | null;
  observacion: string | null;
  almuerzo: boolean;
  /** Sin planta = sede de una sola planta. */
  planta?: PlantaVid;
}

/**
 * Un modulo puede pasar dos variedades en la misma hora (una fila por variedad). En el avance es UN modulo con UN
 * total: jabas sumadas, el mismo equipo (personas: el mayor, no se suman) y las variedades que si pasaron con "/".
 * Espejo de AvanceVid.fusionarPorModulo (servidor).
 */
export function fusionarPorModuloVid(filas: ModuloHora[]): ModuloHora[] {
  const grupos = new Map<number | string, ModuloHora[]>();
  for (const m of filas) {
    const clave = m.maquinaId ?? m.modulo;
    const g = grupos.get(clave);
    if (g) g.push(m); else grupos.set(clave, [m]);
  }
  return [...grupos.values()].map((g) => {
    if (g.length === 1) return g[0];
    const primero = g[0];
    const variedades = [...new Set(g.filter((m) => !blanco(m.variedad) && nz(m.jabas) > 0).map((m) => m.variedad.trim()))];
    return {
      ...primero,
      variedad: variedades.length ? variedades.join('/') : primero.variedad,
      personas: Math.max(...g.map((m) => m.personas)),
      jabas: g.reduce((t, m) => t + nz(m.jabas), 0),
      supervisor: g.map((m) => m.supervisor).find((x) => !blanco(x)) ?? primero.supervisor,
      observacion: g.map((m) => m.observacion).find((x) => !blanco(x)) ?? primero.observacion,
      almuerzo: g.some((m) => m.almuerzo)
    };
  });
}

export interface HoraVid {
  numero: number;
  inicio: string; // 'HH:mm' o 'HH:mm:ss'
  fin: string;
  fechaCosecha: string | null; // 'YYYY-MM-DD'
  totalAjustado: number | null;
  modulos: ModuloHora[];
}

export interface ContextoVid {
  fechaProceso: string;
  ingresoDia: number;
  ingresoAnterior: number;
  acumuladoAnterior: number;
  /** Jabas proyectadas del dia (digitadas con la MP); null = se usa el ingreso del dia. */
  proyeccion: number | null;
  /** Stock digitado a mano que quedo de un dia previo; null = se deduce del historial. */
  stockAnterior?: number | null;
  stockAnteriorFecha?: string | null;
  /** El ingreso de este proceso por fecha de cosecha; sin dato = todo es del dia. */
  ingresosDia?: LoteVid[] | null;
  /** El ingreso anterior por fecha de cosecha; sin dato = sin detalle. */
  ingresosAnteriores?: LoteVid[] | null;
  /** Jabas que procesaron HOY las otras plantas y se descuentan de este stock; sin dato = 0 (avances independientes). */
  descuentoOtrasDia?: number | null;
  /** Lo mismo, de los dias previos de la campana. */
  descuentoOtrasAnterior?: number | null;
}

export interface FilaModuloVid {
  modulo: string;
  personas: number;
  jabas: number;
  rendimiento: number | null;
  observacion: string | null;
  almuerzo: boolean;
}

/** Una celda de "TOTAL JABAS POR HORA": abarca `filas` filas del bloque desde `primeraFila`. */
export interface SubtotalVid {
  primeraFila: number;
  filas: number;
  total: number;
}

export interface BloqueHoraVid {
  numero: number;
  inicio: string;
  fin: string;
  totalHora: number;
  acumulado: number;
  filas: FilaModuloVid[];
  subtotales: SubtotalVid[];
}

/** Una fila de la tabla de ingresos: lo disponible de una fecha de cosecha al iniciar el dia y su estado. */
export interface LoteIngresoVid {
  fecha: string;
  jabas: number;
  estatus: 'PROCESADO' | 'STOCK';
}

export interface ResumenSupervisorVid {
  supervisor: string;
  modulo: string;
  variedades: string;
  jabas: number;
  /** El modulo es de una planta distinta de la principal. */
  resaltado: boolean;
}

export interface ResultadoVid {
  bloques: BloqueHoraVid[];
  proyeccion: number;
  /** Jabas que ingresaron HOY (separado del stock heredado). */
  ingresoDia: number;
  /** Stock que quedo de dias previos de la campana (ingresado - procesado). */
  stockAnterior: number;
  /** Dia del stock anterior digitado (solo si fue digitado); null si se dedujo del historial. */
  stockAnteriorFecha: string | null;
  procesadoDia: number;
  acumuladoAnterior: number;
  totalAcumulado: number;
  stock: number;
  ingresos: LoteIngresoVid[];
  /** Lo procesado en dias previos por encima de lo ingresado (0 normalmente). */
  deficitAnterior: number;
  supervisores: ResumenSupervisorVid[];
  totalSupervisores: number;
  /** true = la proyeccion (o meta) se digito; false = `proyeccion` es solo el ingreso del dia. */
  proyeccionDigitada: boolean;
}

export const SIN_SUPERVISOR = 'SIN SUPERVISOR';

const nz = (n: number | null | undefined): number => (n == null || Number.isNaN(n) ? 0 : n);
const blanco = (s: string | null | undefined): boolean => !s || s.trim() === '';

/** 'HH:mm[:ss]' -> minutos desde medianoche. */
export function minutosDe(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function minutosHora(h: HoraVid): number {
  return minutosDe(h.fin) - minutosDe(h.inicio);
}

export function totalCalculado(h: HoraVid): number {
  return h.modulos.reduce((a, m) => a + nz(m.jabas), 0);
}

export function totalHora(h: HoraVid): number {
  return h.totalAjustado != null ? h.totalAjustado : totalCalculado(h);
}

/**
 * Las horas de UNA planta: solo sus modulos, sin las horas en que no trabajo. La numeracion es la del corte. El total
 * ajustado a mano es uno por corte y no se reparte: solo se conserva si TODOS los modulos del corte son de la planta.
 * (Espejo de AvanceVid.porPlanta.)
 */
export function porPlantaVid(horas: HoraVid[], plantaId: number | null): HoraVid[] {
  const out: HoraVid[] = [];
  for (const h of horas) {
    const propios = h.modulos.filter((m) => plantaDe(m).id === plantaId);
    if (!propios.length) continue;
    out.push({ ...h, totalAjustado: propios.length === h.modulos.length ? h.totalAjustado : null, modulos: propios });
  }
  return out;
}

const plantaDe = (m: ModuloHora): PlantaVid => m.planta ?? PLANTA_UNICA;

/** Los modulos quedan agrupados por planta, sin alterar su orden dentro de cada una (como HoraVid en Java). */
function agruparPorPlanta(h: HoraVid): HoraVid {
  const modulos = [...h.modulos].sort((a, b) =>
    plantaDe(a).orden - plantaDe(b).orden || (plantaDe(a).id ?? 0) - (plantaDe(b).id ?? 0));
  return { ...h, modulos };
}

/**
 * Una celda por planta. Si el total de la hora se ajusto a mano y no coincide con la suma, no se sabe como
 * repartir la diferencia: queda una sola celda con el total ajustado.
 */
function subtotales(h: HoraVid): SubtotalVid[] {
  const mods = h.modulos;
  const unica = [{ primeraFila: 0, filas: mods.length, total: totalHora(h) }];
  const ajustado = h.totalAjustado != null && h.totalAjustado !== totalCalculado(h);
  if (ajustado || mods.length === 0) return unica;
  const out: SubtotalVid[] = [];
  let desde = 0;
  let suma = 0;
  mods.forEach((m, i) => {
    suma += nz(m.jabas);
    if (i === mods.length - 1 || plantaDe(m).id !== plantaDe(mods[i + 1]).id) {
      out.push({ primeraFila: desde, filas: i - desde + 1, total: suma });
      desde = i + 1;
      suma = 0;
    }
  });
  return out.length === 1 ? unica : out;
}

const porFecha = (a: [string, number], b: [string, number]): number => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);

function diaPrevio(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Tabla de ingresos: que habia disponible por fecha de cosecha al iniciar el dia (stock previo mas lo que
 * ingreso) y su estado, consumiendo primero la fruta mas antigua.
 */
function estatusIngresos(ctx: ContextoVid, stockPrevio: number, porConsumir: number): LoteIngresoVid[] {
  const disponibles = new Map<string, number>();
  const sumar = (fecha: string, jabas: number) => disponibles.set(fecha, (disponibles.get(fecha) ?? 0) + jabas);
  if (stockPrevio > 0) {
    const ayer = diaPrevio(ctx.fechaProceso);
    if (ctx.stockAnterior != null) {
      sumar(ctx.stockAnteriorFecha ?? ayer, stockPrevio);
    } else if (ctx.ingresosAnteriores?.length) {
      let consumido = ctx.acumuladoAnterior + nz(ctx.descuentoOtrasAnterior);
      for (const l of [...ctx.ingresosAnteriores].sort((a, b) => porFecha([a.fecha, 0], [b.fecha, 0]))) {
        const usa = Math.min(consumido, l.jabas);
        consumido -= usa;
        if (l.jabas - usa > 0) sumar(l.fecha, l.jabas - usa);
      }
    } else {
      sumar(ayer, stockPrevio);
    }
  }
  for (const l of ctx.ingresosDia ?? [{ fecha: ctx.fechaProceso, jabas: ctx.ingresoDia }]) {
    if (l.jabas > 0) sumar(l.fecha, l.jabas);
  }
  let pendiente = porConsumir;
  return [...disponibles.entries()].sort(porFecha).map(([fecha, jabas]) => {
    const usa = Math.min(Math.max(pendiente, 0), jabas);
    pendiente -= usa;
    return { fecha, jabas, estatus: usa >= jabas ? 'PROCESADO' as const : 'STOCK' as const };
  });
}

/** Todos los modulos de un bloque ya calculado salieron a almorzar: se dibuja la barra "ALMUERZO DEL PERSONAL". */
export function bloqueTodoAlmuerzo(b: BloqueHoraVid): boolean {
  return b.filas.length > 0 && b.filas.every((f) => f.almuerzo);
}

/**
 * Numera las horas de produccion 1, 2, 3... La hora en que TODO el personal almuerza no es produccion:
 * no ocupa numero (queda en 0) y la siguiente hora continua la cuenta.
 */
export function numerarHorasVid(horas: HoraVid[]): HoraVid[] {
  let n = 0;
  return horas.map((h) => ({ ...h, numero: todoAlmuerzoVid(h) ? 0 : ++n }));
}

export function todoAlmuerzoVid(h: HoraVid): boolean {
  return h.modulos.length > 0 && h.modulos.every((m) => m.almuerzo);
}

/** Rend/persona SIEMPRE se calcula (jabas / personas); redondeo mitad hacia arriba como BigDecimal.HALF_UP. */
export function rendimiento(jabas: number, personas: number): number | null {
  if (personas <= 0) return null;
  return Math.floor(Math.abs(jabas) / personas + 0.5) * Math.sign(jabas || 1);
}

export function calcularVid(entrada: HoraVid[], ctx: ContextoVid): ResultadoVid {
  const horas = entrada.map(agruparPorPlanta);
  const bloques: BloqueHoraVid[] = [];
  let acumulado = 0;
  for (const h of horas) {
    acumulado += totalHora(h);
    bloques.push({
      numero: h.numero,
      inicio: h.inicio,
      fin: h.fin,
      totalHora: totalHora(h),
      acumulado,
      subtotales: subtotales(h),
      filas: h.modulos.map((m) => ({
        modulo: m.modulo, personas: m.personas, jabas: nz(m.jabas),
        rendimiento: rendimiento(nz(m.jabas), m.personas), observacion: m.observacion, almuerzo: m.almuerzo
      }))
    });
  }
  const procesado = acumulado;

  // Resumen por supervisor + modulo (todos los modulos que aparecen).
  const jabasSup = new Map<string, number>();
  const variedadesSup = new Map<string, Set<string>>();
  const nombres = new Map<string, [string, string]>();
  const plantas = new Map<string, PlantaVid>();
  // Las variedades son las del ULTIMO corte que produjo (no las de todo el dia); las jabas, las del dia.
  let ultimaConProduccion = -1;
  horas.forEach((h, i) => { if (h.modulos.some((m) => nz(m.jabas) > 0)) ultimaConProduccion = i; });
  for (const [i, h] of horas.entries()) {
    for (const m of h.modulos) {
      const sup = blanco(m.supervisor) ? SIN_SUPERVISOR : m.supervisor!.trim();
      const clave = `${sup}\u0000${m.modulo}`;
      if (!nombres.has(clave)) nombres.set(clave, [sup, m.modulo]);
      if (!plantas.has(clave)) plantas.set(clave, plantaDe(m));
      jabasSup.set(clave, (jabasSup.get(clave) ?? 0) + nz(m.jabas));
      let vars = variedadesSup.get(clave);
      if (!vars) variedadesSup.set(clave, (vars = new Set()));
      if (i === ultimaConProduccion && !blanco(m.variedad) && nz(m.jabas) > 0) {
        for (const v of m.variedad.split('/')) if (!blanco(v)) vars.add(v.trim());
      }
    }
  }
  const supervisores: ResumenSupervisorVid[] = [];
  let totalSup = 0;
  // Primero la planta principal, luego las demas; dentro de cada una, en orden de aparicion.
  for (const [clave, jabas] of [...jabasSup].sort((a, b) => plantas.get(a[0])!.orden - plantas.get(b[0])!.orden)) {
    const [sup, modulo] = nombres.get(clave)!;
    supervisores.push({ supervisor: sup, modulo, variedades: [...variedadesSup.get(clave)!].join('/'), jabas,
      resaltado: !plantas.get(clave)!.principal });
    totalSup += jabas;
  }

  const totalAcumulado = ctx.acumuladoAnterior + procesado;
  // El stock digitado a mano manda; si no hay, se deduce del historial (ingresado - procesado en dias previos).
  // Con el descuento activo, lo procesado en otras plantas tambien sale de este stock.
  const descuentoDia = nz(ctx.descuentoOtrasDia);
  const stockAnterior = ctx.stockAnterior != null
    ? ctx.stockAnterior
    : ctx.ingresoAnterior - ctx.acumuladoAnterior - nz(ctx.descuentoOtrasAnterior);
  const stock = stockAnterior + ctx.ingresoDia - procesado - descuentoDia;
  const deficitAnterior = Math.max(-stockAnterior, 0);
  return {
    bloques,
    proyeccion: ctx.proyeccion != null ? ctx.proyeccion : ctx.ingresoDia,
    ingresoDia: ctx.ingresoDia,
    stockAnterior,
    stockAnteriorFecha: ctx.stockAnterior != null ? ctx.stockAnteriorFecha ?? null : null,
    procesadoDia: procesado,
    acumuladoAnterior: ctx.acumuladoAnterior,
    totalAcumulado,
    stock,
    ingresos: estatusIngresos(ctx, stockAnterior, procesado + descuentoDia + deficitAnterior),
    deficitAnterior,
    supervisores,
    totalSupervisores: totalSup,
    proyeccionDigitada: ctx.proyeccion != null
  };
}

// ---------------------------------------------------------------------------------------------
// Advertencias (ValidadorAvanceVid)
// ---------------------------------------------------------------------------------------------

const MIN_NORMAL = 55;
const MAX_NORMAL = 65;
const TOLERANCIA_MINUTOS = 5;
const MINUTOS = /\d+\s*(mnts?|mins?|minutos?)(?![\p{L}\p{N}_])/iu;

const hm = (t: string): string => {
  const [h, m] = t.split(':');
  return `${Number(h)}:${(m ?? '00').padStart(2, '0')}`;
};
const declaraMinutos = (obs: string | null): boolean => obs != null && MINUTOS.test(obs);

/** Todas las reglas, con el stock del reporte. */
export function validarVid(entrada: HoraVid[], r: ResultadoVid): Advertencia[] {
  return [...validarHorasVid(entrada), ...validarResultadoVid(r, true)];
}

/** Reglas del resultado de UN avance (una planta): supervisores y, si maneja stock, que no quede negativo. */
export function validarResultadoVid(r: ResultadoVid, conStock: boolean): Advertencia[] {
  const out: Advertencia[] = [];
  if (r.totalSupervisores !== r.procesadoDia) {
    out.push({
      hora: null, modulo: null, codigo: 'SUPERVISOR_DESCUADRADO',
      mensaje: `El resumen por supervisor suma ${r.totalSupervisores} pero el total por horas es ${r.procesadoDia}.`
    });
  }
  if (conStock && r.stock < 0) {
    out.push({
      hora: null, modulo: null, codigo: 'STOCK_NEGATIVO',
      mensaje: `Se proceso mas de lo ingresado: el stock queda en ${r.stock} jabas. Revisa los ingresos de materia prima.`
    });
  }
  return out;
}

/** Reglas por hora y por modulo (horarios, personas, repetidos). Se evaluan UNA vez sobre todos los modulos. */
export function validarHorasVid(entrada: HoraVid[]): Advertencia[] {
  const horas = entrada.map(agruparPorPlanta);
  const out: Advertencia[] = [];
  let previa: HoraVid | null = null;
  let modAnterior = new Map<number, ModuloHora>();

  for (const h of horas) {
    const min = minutosHora(h);
    if (!todoAlmuerzoVid(h) && (min < MIN_NORMAL || min > MAX_NORMAL)) {
      out.push({
        hora: h.numero, modulo: null, codigo: 'DURACION_ATIPICA',
        mensaje: `La hora ${h.numero} dura ${min} min (${hm(h.inicio)} a ${hm(h.fin)}); lo normal es 60. Verifica el horario o normaliza los jabas/hora.`
      });
    }
    if (previa && minutosDe(previa.fin) !== minutosDe(h.inicio)) {
      out.push({
        hora: h.numero, modulo: null, codigo: 'HUECO_HORARIO',
        mensaje: `${todoAlmuerzoVid(h) ? 'El almuerzo' : `La hora ${h.numero}`} empieza a las ${hm(h.inicio)} pero la anterior termino a las ${hm(previa.fin)}.`
      });
    }
    if (h.totalAjustado != null && h.totalAjustado !== totalCalculado(h)) {
      out.push({
        hora: h.numero, modulo: null, codigo: 'TOTAL_AJUSTADO',
        mensaje: `El total de la hora ${h.numero} fue ajustado a mano (${h.totalAjustado}) y no coincide con la suma de los modulos (${totalCalculado(h)}).`
      });
    }

    for (const m of h.modulos) {
      const sinObs = blanco(m.observacion);
      if (!m.almuerzo) {
        if (nz(m.jabas) > 0 && m.personas <= 0) {
          out.push({
            hora: h.numero, modulo: m.modulo, codigo: 'MODULO_SIN_PERSONAS',
            mensaje: `${m.modulo} registra jabas pero 0 personas en la hora ${h.numero}.`
          });
        }
        if (m.personas > 0 && nz(m.jabas) === 0 && sinObs) {
          out.push({
            hora: h.numero, modulo: m.modulo, codigo: 'PERSONAS_SIN_JABAS',
            mensaje: `${m.modulo} tiene ${m.personas} personas pero 0 jabas en la hora ${h.numero} y sin observacion (¿paro por falta de MP?).`
          });
        }
      }
      const ant = m.maquinaId == null ? undefined : modAnterior.get(m.maquinaId);
      if (ant && previa && nz(m.jabas) > 0 && nz(m.jabas) === nz(ant.jabas)) {
        const dif = Math.abs(minutosHora(h) - minutosHora(previa));
        const parcial = declaraMinutos(m.observacion) || declaraMinutos(ant.observacion);
        if (dif > TOLERANCIA_MINUTOS || parcial) {
          out.push({
            hora: h.numero, modulo: m.modulo, codigo: 'VALOR_REPETIDO',
            mensaje: `${m.modulo} repite ${nz(m.jabas)} jabas en las horas ${previa.numero} y ${h.numero} con tiempos de operacion distintos.`
          });
        }
      }
    }

    modAnterior = new Map();
    for (const m of h.modulos) if (m.maquinaId != null) modAnterior.set(m.maquinaId, m);
    previa = h;
  }

  return out;
}
