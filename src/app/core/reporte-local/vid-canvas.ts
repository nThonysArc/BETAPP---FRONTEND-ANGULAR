/**
 * Dibujo del "Avance por hora de seleccion" de Vid en un <canvas> (espejo de ReporteVidRenderer.java),
 * para generar la imagen en el celular sin conexion. Mismas coordenadas ("unidades de plantilla"),
 * colores, rejilla y reglas de texto que el servidor.
 *
 * Orden de dibujo: primero los rellenos y al final las lineas de rejilla, para que ningun relleno
 * tape el marco de la celda anterior.
 */
import { Imagen, escalaSegura } from './reporte-canvas';
import {
  BloqueHoraVid, FilaModuloVid, LayoutAvance, ResultadoVid, bloqueTodoAlmuerzo
} from './vid-calculo';

// ---- Paleta ----
const GUINDA = 'rgb(184,17,52)';
const GUINDA_OSCURO = 'rgb(172,16,49)';
const ROSA = 'rgb(247,233,236)';
const ROSA_FUERTE = 'rgb(236,200,208)';
/** Supervisores de una planta distinta de la principal. */
const ROSA_RESALTE = 'rgb(230,153,153)';
const NEGRO = 'rgb(0,0,0)';
const GRILLA = 'rgb(30,30,30)';
const BLANCO = 'rgb(255,255,255)';
const GRUESO = 1.3;
const FINO = 0.5;

// ---- Geometria ----
const ANCHO = 840;
const DESPLAZAMIENTO = -60;
const LIENZO = 822;
const MIN_BLOQUE = 38.5;
const FUENTE_DATO = 7.4;
const FUENTE_OBS = 6.4;
const E = [131, 179.5, 249.5, 339, 412.5, 491.5, 571.5, 641, 840];
const C_HORA = 0, C_MODULO = 1, C_PERSONAS = 2, C_JABAS = 3, C_TOTAL = 4, C_ACUM = 5, C_REND = 6, C_OBS = 7;
const ALTO_ENCABEZADO = 30;
const ALTO_FILA = 33;
const LINEA_OBS = 10.8;

const FAMILIA = 'ReporteDejaVu';
let fuentesListas: Promise<void> | null = null;

export function cargarFuentesVid(base: string = document.baseURI): Promise<void> {
  if (!fuentesListas) {
    const cargar = async (archivo: string, peso: string) => {
      const f = new FontFace(FAMILIA, `url(${new URL('reporte/' + archivo, base).toString()})`, { weight: peso });
      document.fonts.add(await f.load());
    };
    fuentesListas = Promise.all([cargar('DejaVuSans.ttf', '400'), cargar('DejaVuSans-Bold.ttf', '700')]).then(() => undefined);
    fuentesListas.catch(() => (fuentesListas = null));
  }
  return fuentesListas;
}

export interface EntradaVid {
  titulo: string;
  fechaProceso: string; // 'YYYY-MM-DD'
  resultado: ResultadoVid;
  logo: Imagen | null;
  fotoIzquierda: Imagen | null;
  fotoDerecha: Imagen | null;
  /** Sin layout = "ingresos y stock". */
  layout?: LayoutAvance | null;
  /** Texto que cierra el resumen por supervisor ("TOTAL FRESCO"); sin dato = "TOTAL". */
  etiquetaTotal?: string | null;
}

// ---- Formatos (igual que el servidor) ----
const miles = (v: number): string => Math.round(v).toLocaleString('en-US', { useGrouping: true, maximumFractionDigits: 0 });
const num = (v: number | null | undefined): string => miles(v ?? 0);
const dos = (n: number): string => String(n).padStart(2, '0');
const hora24 = (t: string): string => {
  const [h, m] = t.split(':');
  return `${dos(Number(h))}:${dos(Number(m ?? 0))}`;
};
const rangoHora = (a: string, b: string): string => `${hora24(a)}\nA\n${hora24(b)}`;
const fechaLarga = (f: string): string => {
  const [a, m, d] = f.split('-').map(Number);
  return `${dos(d)}/${dos(m)}/${a}`;
};
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fechaCorta = (f: string): string => {
  const [, m, d] = f.split('-').map(Number);
  return `${dos(d)}-${MESES[m - 1]}`;
};
const mayus = (s: string | null | undefined): string => (s ?? '').toLocaleUpperCase('es-PE');

const textoObs = (f: FilaModuloVid): string =>
  f.observacion && f.observacion.trim() !== '' ? f.observacion.trim() : '';

const lineaDestacada = (l: string): boolean => {
  const u = l.trimStart().toLocaleUpperCase('en-US');
  return u.startsWith('ALMUERZO DEL PERSONAL') || u.startsWith('FIN DE PROCESO');
};

// =====================================================================
// Pintor (equivale a las utilidades de dibujo del renderer Java)
// =====================================================================

class Pintor {
  constructor(private readonly g: CanvasRenderingContext2D) {
    g.textRendering = 'geometricPrecision';
    g.fontKerning = 'none';
    g.lineJoin = 'miter';
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
  }

  private fuente(negrita: boolean, tam: number): string {
    return `${negrita ? 'bold ' : ''}${tam * 10}px ${FAMILIA}`;
  }

  /** Metricas de la fuente: ancho de un texto, ascenso y alto de linea (a escala 1 = unidades de plantilla). */
  ancho(s: string, negrita: boolean, tam: number): number {
    this.g.font = this.fuente(negrita, tam);
    return this.g.measureText(s).width / 10;
  }

  ascenso(negrita: boolean, tam: number): number {
    this.g.font = this.fuente(negrita, tam);
    return this.g.measureText('Hg').fontBoundingBoxAscent / 10;
  }

  altoLinea(negrita: boolean, tam: number): number {
    this.g.font = this.fuente(negrita, tam);
    const m = this.g.measureText('Hg');
    return (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) / 10;
  }

  /** Parte el texto en lineas que quepan en `ancho`; respeta los saltos de linea escritos. */
  envolver(texto: string | null, negrita: boolean, tam: number, ancho: number): string[] {
    if (!texto) return [''];
    const out: string[] = [];
    for (const parrafo of texto.split('\n')) {
      let actual = '';
      for (const palabra of parrafo.split(/\s+/)) {
        const prueba = actual === '' ? palabra : actual + ' ' + palabra;
        if (this.ancho(prueba, negrita, tam) <= ancho || actual === '') actual = prueba;
        else {
          out.push(actual);
          actual = palabra;
        }
      }
      out.push(actual);
    }
    return out;
  }

  /** align: 0 izquierda, 1 centro, 2 derecha; centrado vertical. interlineado 0 = el natural de la fuente. */
  texto(s: string | null, x: number, y: number, w: number, h: number, align: number, negrita: boolean,
        tam: number, color: string, interlineado: number): void {
    if (!s) return;
    const lineas = this.envolver(s, negrita, tam, w);
    const asc = this.ascenso(negrita, tam);
    const paso = interlineado > 0 ? interlineado : this.altoLinea(negrita, tam);
    const alto = (lineas.length - 1) * paso + asc * 0.72;
    let base = y + (h - alto) / 2 + asc * 0.72;
    for (const l of lineas) {
      const aw = this.ancho(l, negrita, tam);
      const px = align === 1 ? x + (w - aw) / 2 : align === 2 ? x + w - aw : x;
      this.dibujar(l, negrita, tam, color, px, base);
      base += paso;
    }
  }

  private dibujar(s: string, negrita: boolean, tam: number, color: string, px: number, base: number): void {
    const g = this.g;
    g.save();
    g.translate(px, base);
    g.scale(0.1, 0.1);
    g.font = this.fuente(negrita, tam);
    g.fillStyle = color;
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.fillText(s, 0, 0);
    g.restore();
  }

  caja(x: number, y: number, w: number, h: number, fondo: string | null, borde: string | null, grosor: number): void {
    const g = this.g;
    if (fondo) {
      g.fillStyle = fondo;
      g.fillRect(x, y, w, h);
    }
    if (borde) {
      g.strokeStyle = borde;
      g.lineWidth = grosor;
      g.setLineDash([]);
      g.lineCap = 'square';
      g.strokeRect(x, y, w, h);
    }
  }

  linea(x1: number, y1: number, x2: number, y2: number, color: string, grosor: number, punteada: boolean): void {
    if (grosor <= 0) return;
    const g = this.g;
    g.strokeStyle = color;
    g.lineWidth = grosor;
    if (punteada) {
      g.lineCap = 'butt';
      g.setLineDash([1, 1]);
    } else {
      g.lineCap = 'square';
      g.setLineDash([]);
    }
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
    g.setLineDash([]);
  }

  imagen(img: Imagen | null, x: number, y: number, w: number, h: number): void {
    if (!img) return;
    const k = Math.min(w / img.ancho, h / img.alto);
    const iw = img.ancho * k;
    const ih = img.alto * k;
    this.g.drawImage(img.fuente, Math.round(x + (w - iw) / 2), Math.round(y + (h - ih) / 2), Math.round(iw), Math.round(ih));
  }
}

// =====================================================================
// Dibujo (devuelve el alto total usado)
// =====================================================================

function pintar(g: CanvasRenderingContext2D, p: Pintor, e: EntradaVid): number {
  const r = e.resultado;
  cabecera(p, e);
  g.save();
  g.translate(DESPLAZAMIENTO, 0);
  const porMeta = e.layout === 'META_PROCESO';
  const finIndicadores = porMeta ? indicadoresMeta(p, r) : indicadores(p, r);
  const yTabla = Math.max(166, finIndicadores + 28);
  const finTabla = tabla(p, r, yTabla);
  const finPie = pie(p, r, finTabla, porMeta);
  const finResumen = resumenSupervisores(p, r, finTabla + 80, e.etiquetaTotal);
  g.restore();
  return Math.max(finResumen, finPie) + 24;
}

function cabecera(p: Pintor, e: EntradaVid): void {
  p.imagen(e.logo, 26, 8, 102, 48);
  p.imagen(e.fotoIzquierda, 140, 8, 60, 52);
  p.imagen(e.fotoDerecha, 668, 6, 62, 52);
  p.texto(e.titulo, 0, 22, 862, 30, 1, true, 15.1, NEGRO, 0);
  p.texto('FECHA PROCESO:', 32, 76, 100, 15, 0, true, 8.5, NEGRO, 0);
  p.caja(122, 77, 72, 13.5, BLANCO, NEGRO, 0.8);
  p.texto(fechaLarga(e.fechaProceso), 122, 77, 72, 13.5, 1, true, 8.3, NEGRO, 0);
}

/** Proyeccion, tabla de ingresos por fecha de cosecha, procesado y stock total. */
function indicadores(p: Pintor, r: ResultadoVid): number {
  let y = renglonIndicador(p, 77, 'PROYECCION', num(r.proyeccion), 'JABAS');

  y += 8;
  const x = [491.5, 641, 731.5, 840];
  ['FECHA', 'JABAS', 'ESTATUS'].forEach((t, c) => {
    p.caja(x[c], y, x[c + 1] - x[c], 14.5, GUINDA, GRILLA, FINO);
    p.texto(t, x[c], y, x[c + 1] - x[c], 14.5, 1, true, 7.9, BLANCO, 0);
  });
  y += 14.5;
  for (const l of r.ingresos) {
    [fechaCorta(l.fecha), num(l.jabas), l.estatus].forEach((t, c) => {
      p.caja(x[c], y, x[c + 1] - x[c], 13.5, BLANCO, GRILLA, FINO);
      p.texto(t, x[c], y, x[c + 1] - x[c], 13.5, 1, true, 7.7, NEGRO, 0);
    });
    y += 13.5;
  }

  y = renglonIndicador(p, y + 8, 'PROCESADO', num(r.procesadoDia), null);
  return renglonIndicador(p, y + 8, 'STOCK TOTAL', num(r.stock), 'JABAS');
}

/**
 * Avance por meta de proceso (Congelado): la meta (si se digito) y lo procesado. Sin tabla de ingresos ni
 * stock total: lo que falta para la meta sale en el pie.
 */
function indicadoresMeta(p: Pintor, r: ResultadoVid): number {
  let y = 77;
  if (r.proyeccionDigitada) {
    y = renglonIndicador(p, y, 'PROYECCION DE PROCESO', num(r.proyeccion), 'JABAS') + 8;
  }
  return renglonIndicador(p, y, 'PROCESADO', num(r.procesadoDia), r.proyeccionDigitada ? 'JABAS' : null);
}

/** unidad null = la fila no lleva tercera celda. */
function renglonIndicador(p: Pintor, y: number, etiqueta: string, valor: string, unidad: string | null): number {
  const h = 13.5;
  p.caja(491.5, y, 149.5, h, GUINDA, GRILLA, FINO);
  p.texto(etiqueta, 491.5, y, 149.5, h, 1, true, 7.9, BLANCO, 0);
  p.caja(641, y, 90.5, h, BLANCO, GRILLA, FINO);
  p.texto(valor, 641, y, 90.5, h, 1, true, 7.7, NEGRO, 0);
  if (unidad != null) {
    p.caja(731.5, y, 108.5, h, BLANCO, GRILLA, FINO);
    p.texto(unidad, 731.5, y, 108.5, h, 1, true, 7.7, NEGRO, 0);
  }
  return y + h;
}

function tabla(p: Pintor, r: ResultadoVid, y0: number): number {
  const x0 = E[0];
  p.caja(x0, y0, ANCHO - x0, ALTO_ENCABEZADO, GUINDA, null, 0);
  const enc = ['HORA', 'MODULO', 'PERSONAS', 'JABAS / HORA', 'TOTAL JABAS\nPOR HORA', 'ACUMULADO', 'REND/\nPERSONA', 'OBSERVACIONES'];
  for (let c = 0; c < enc.length; c++) {
    p.texto(enc[c], E[c], y0, E[c + 1] - E[c], ALTO_ENCABEZADO, 1, true, 7.65, BLANCO, 11);
  }

  let y = y0 + ALTO_ENCABEZADO;
  const cortes: number[] = [];
  // Tramos de linea vertical que NO se dibujan (celdas combinadas): [indice de columna, y1, y2]
  const omitir: [number, number, number][] = [];
  let yUltimo = y;
  for (const b of r.bloques) {
    yUltimo = y;
    y = bloque(p, b, y, omitir);
    cortes.push(y);
  }

  // La rejilla va DESPUES de todos los rellenos.
  for (let c = 1; c < E.length - 1; c++) lineaVertical(p, c, y0, y, omitir);
  p.linea(x0, y0, ANCHO, y0, GRILLA, FINO, false);
  p.linea(ANCHO, y0, ANCHO, y, GRILLA, FINO, false);
  p.linea(x0, y0 + ALTO_ENCABEZADO, ANCHO, y0 + ALTO_ENCABEZADO, GRILLA, FINO, false);
  for (let i = 0; i < cortes.length - 1; i++) p.linea(x0, cortes[i], ANCHO, cortes[i], GRILLA, FINO, false);
  p.linea(x0, y0, x0, yUltimo, GRILLA, FINO, false);
  p.linea(x0, yUltimo, x0, y, NEGRO, GRUESO, false);
  p.linea(x0, y, ANCHO, y, NEGRO, cortes.length === 0 ? FINO : 0.9, false);
  return y;
}

function lineasObs(p: Pintor, f: FilaModuloVid): number {
  return p.envolver(textoObs(f), false, FUENTE_OBS, E[C_OBS + 1] - E[C_OBS] - 8).length;
}

function observacion(p: Pintor, s: string, x: number, y: number, w: number, h: number): void {
  if (!s) return;
  const lineas = p.envolver(s, false, FUENTE_OBS, w);
  const arriba = y + (h - lineas.length * LINEA_OBS) / 2;
  lineas.forEach((l, i) => p.texto(l, x, arriba + i * LINEA_OBS, w + 8, LINEA_OBS, 1, lineaDestacada(l), FUENTE_OBS, NEGRO, 0));
}

/** Linea vertical de la columna c entre y1 y y2, saltando los tramos combinados (barra / recuadro de almuerzo). */
function lineaVertical(p: Pintor, c: number, y1: number, y2: number, omitir: [number, number, number][]): void {
  const huecos = omitir.filter((o) => o[0] === c).sort((a, b) => a[1] - b[1]);
  let desde = y1;
  for (const h of huecos) {
    if (h[1] > desde) p.linea(E[c], desde, E[c], h[1], GRILLA, FINO, false);
    desde = Math.max(desde, h[2]);
  }
  if (desde < y2) p.linea(E[c], desde, E[c], y2, GRILLA, FINO, false);
}

/** Almuerzo GENERAL: un solo recuadro combinado desde la columna HORA hasta OBSERVACIONES, sin numero de hora. */
function recuadroAlmuerzoGeneral(p: Pintor, b: BloqueHoraVid, y: number, omitir: [number, number, number][]): number {
  const lineas = ['ALMUERZO DE PERSONAL'];
  for (const f of b.filas) {
    const o = f.observacion?.trim();
    if (o && !lineas.includes(o)) lineas.push(o);
  }
  const h = Math.max(MIN_BLOQUE + 4, lineas.length * LINEA_OBS + 20);
  p.caja(E[0], y, ANCHO - E[0], h, ROSA, null, 0);
  const arriba = y + (h - lineas.length * LINEA_OBS) / 2;
  lineas.forEach((l, i) =>
    p.texto(l, E[0], arriba + i * LINEA_OBS, ANCHO - E[0], LINEA_OBS, 1,
      i === 0 || lineaDestacada(l), i === 0 ? 8.6 : FUENTE_OBS, NEGRO, 0));
  for (let c = C_MODULO; c < E.length - 1; c++) omitir.push([c, y, y + h]);
  return y + h;
}

function bloque(p: Pintor, b: BloqueHoraVid, y: number, omitir: [number, number, number][]): number {
  if (bloqueTodoAlmuerzo(b)) return recuadroAlmuerzoGeneral(p, b, y, omitir);
  const filas = b.filas;
  const alturas = new Array<number>(Math.max(1, filas.length)).fill(0);
  let total = 0;
  for (let i = 0; i < alturas.length; i++) {
    const lineas = i < filas.length ? lineasObs(p, filas[i]) : 1;
    alturas[i] = lineas <= 1 ? ALTO_FILA : Math.max(ALTO_FILA, lineas * LINEA_OBS + 20);
    total += alturas[i];
  }
  if (total < MIN_BLOQUE) {
    const k = MIN_BLOQUE / total;
    for (let i = 0; i < alturas.length; i++) alturas[i] *= k;
    total = MIN_BLOQUE;
  }

  p.caja(E[0], y, ANCHO - E[0], total, ROSA, null, 0);
  p.texto(String(b.numero), 0, y, 2 * 106, alturas[0], 1, true, 8.6, NEGRO, 0);
  p.texto(rangoHora(b.inicio, b.fin), E[C_HORA], y, E[C_MODULO] - E[C_HORA], total, 1, true, 7.2, NEGRO, 12);
  // Total por planta (celdas combinadas por grupo); el acumulado de la hora es una sola celda.
  const sumaAlturas = (desde: number, hasta: number) => alturas.slice(desde, hasta).reduce((a, h) => a + h, 0);
  for (const s of b.subtotales) {
    const desde = y + sumaAlturas(0, s.primeraFila);
    const alto = s.filas === 0 ? total : sumaAlturas(s.primeraFila, s.primeraFila + s.filas);
    p.texto(num(s.total), E[C_TOTAL], desde, E[C_ACUM] - E[C_TOTAL], alto, 1, false, FUENTE_DATO, NEGRO, 0);
    if (s.primeraFila > 0) p.linea(E[C_TOTAL], desde, E[C_ACUM], desde, GRILLA, FINO, false);
  }
  p.texto(num(b.acumulado), E[C_ACUM], y, E[C_REND] - E[C_ACUM], total, 1, false, FUENTE_DATO, NEGRO, 0);

  let yy = y;
  for (let i = 0; i < filas.length; i++) {
    const f = filas[i];
    const h = alturas[i];
    p.texto(f.modulo, E[C_MODULO], yy, E[C_PERSONAS] - E[C_MODULO], h, 1, false, FUENTE_DATO, NEGRO, 0);
    if (f.almuerzo) {
      // Este modulo salio a almorzar: recuadro combinado PERSONAS + JABAS/HORA, sin cifras.
      p.texto('ALMUERZO DE PERSONAL', E[C_PERSONAS], yy, E[C_TOTAL] - E[C_PERSONAS], h, 1, true, FUENTE_DATO, NEGRO, 0);
      omitir.push([C_JABAS, yy, yy + h]);
    } else {
      p.texto(String(f.personas), E[C_PERSONAS], yy, E[C_JABAS] - E[C_PERSONAS], h, 1, false, FUENTE_DATO, NEGRO, 0);
      p.texto(num(f.jabas), E[C_JABAS], yy, E[C_TOTAL] - E[C_JABAS], h, 1, false, FUENTE_DATO, NEGRO, 0);
      p.texto(f.rendimiento == null ? '0' : String(f.rendimiento), E[C_REND], yy, E[C_OBS] - E[C_REND], h, 1, false, FUENTE_DATO, NEGRO, 0);
    }
    observacion(p, textoObs(f), E[C_OBS] + 4, yy, E[C_OBS + 1] - E[C_OBS] - 8, h);
    if (i < filas.length - 1) {
      const yb = yy + h;
      p.linea(E[C_MODULO], yb, E[C_TOTAL], yb, GRILLA, FINO, true);
      p.linea(E[C_REND], yb, ANCHO, yb, GRILLA, FINO, false);
    }
    yy += h;
  }
  return y + total;
}

function pie(p: Pintor, r: ResultadoVid, yTabla: number, porMeta: boolean): number {
  const bq = r.bloques;
  // La barra de almuerzo no es una hora de produccion: TOTAL es la ultima hora que si produjo.
  const ultimaProd = [...bq].reverse().find((b) => !bloqueTodoAlmuerzo(b));
  const ultimaHora = ultimaProd ? ultimaProd.totalHora : 0;
  const acumuladoPrevio = ultimaProd ? ultimaProd.acumulado - ultimaProd.totalHora : 0;
  const filas: [string, string][] = [
    ['TOTAL', num(ultimaHora)],
    ['ACUMULADO ANTERIOR', num(acumuladoPrevio)],
    ['TOTAL ACUMULADO', num(r.procesadoDia)]
  ];
  if (!porMeta) {
    filas.push(['STOCK', num(r.stock)]);
  } else if (r.proyeccionDigitada) {
    // Lo que falta para la meta de proceso (sin meta digitada no hay nada que restar).
    filas.push(['STOCK', num(r.proyeccion - r.procesadoDia)]);
  }
  let y = yTabla;
  for (const f of filas) {
    p.caja(E[C_MODULO], y, E[C_TOTAL] - E[C_MODULO], 13, GUINDA_OSCURO, null, 0);
    p.texto(f[0], E[C_MODULO], y, E[C_JABAS] - E[C_MODULO], 13, 1, true, 7.8, BLANCO, 0);
    p.texto(f[1], E[C_JABAS], y, E[C_TOTAL] - E[C_JABAS], 13, 1, true, 7.8, BLANCO, 0);
    p.linea(E[C_MODULO], y, E[C_TOTAL], y, GRILLA, FINO, false);
    y += 13;
  }
  p.linea(E[C_MODULO], y, E[C_TOTAL], y, GRILLA, FINO, false);
  p.linea(E[C_JABAS], yTabla, E[C_JABAS], y, GRILLA, FINO, false);
  p.caja(E[C_MODULO], yTabla, E[C_TOTAL] - E[C_MODULO], y - yTabla, null, GRILLA, FINO);
  return y;
}

/** Un renglon por supervisor + modulo: nombre, modulo, variedad, jabas. */
function resumenSupervisores(p: Pintor, r: ResultadoVid, y0: number, etiquetaTotal?: string | null): number {
  const x = [80, E[C_MODULO], E[C_PERSONAS], E[C_JABAS], E[C_TOTAL]];
  ['SUPERVISOR', 'MODULO', 'VARIEDAD', 'JABAS'].forEach((t, c) => {
    p.caja(x[c], y0, x[c + 1] - x[c], 16, GUINDA, GRILLA, FINO);
    p.texto(t, x[c], y0, x[c + 1] - x[c], 16, 1, true, 7.6, BLANCO, 0);
  });
  const h = 18;
  let y = y0 + 16;
  for (const s of r.supervisores) {
    const fondo = [s.resaltado ? ROSA_RESALTE : ROSA, ROSA, ROSA_FUERTE, ROSA];
    [s.supervisor, s.modulo, mayus(s.variedades), num(s.jabas)].forEach((t, c) => {
      p.caja(x[c], y, x[c + 1] - x[c], h, fondo[c], GRILLA, FINO);
      p.texto(t, x[c], y, x[c + 1] - x[c], h, 1, c === 0 || c === 2, c === 1 || c === 3 ? FUENTE_DATO : 6.6, NEGRO, 0);
    });
    y += h;
  }
  p.caja(x[2], y, x[3] - x[2], 14, ROSA, GRILLA, FINO);
  p.caja(x[3], y, x[4] - x[3], 14, ROSA, GRILLA, FINO);
  const cierre = etiquetaTotal && etiquetaTotal.trim() ? etiquetaTotal.trim() : 'TOTAL';
  p.texto(cierre, x[2], y, x[3] - x[2], 14, 1, true, cierre.length > 14 ? 6.2 : 7.2, NEGRO, 0);
  p.texto(num(r.totalSupervisores), x[3], y, x[4] - x[3], 14, 1, true, 7.2, NEGRO, 0);
  return y + 14;
}

// =====================================================================
// API
// =====================================================================

function crearLienzo(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Dibuja el reporte Vid y devuelve el PNG. `escala` = pixeles por unidad (3 = igual que el servidor). */
export async function renderizarReporteVidPng(e: EntradaVid, escala = 3): Promise<Blob> {
  await cargarFuentesVid();
  const gm = crearLienzo(1, 1).getContext('2d')!;
  const alto = pintar(gm, new Pintor(gm), e);

  escala = escalaSegura(LIENZO, alto, escala);
  const pw = Math.round(LIENZO * escala);
  const ph = Math.ceil(alto * escala);
  const lienzo = crearLienzo(pw, ph);
  const g = lienzo.getContext('2d')!;
  g.fillStyle = BLANCO;
  g.fillRect(0, 0, pw, ph);
  g.scale(escala, escala);
  pintar(g, new Pintor(g), e);

  return new Promise<Blob>((ok, error) =>
    lienzo.toBlob((b) => (b ? ok(b) : error(new Error('No se pudo generar la imagen del reporte'))), 'image/png'));
}
