import { Component, DestroyRef, inject, signal } from '@angular/core';

/**
 * Carrusel de reportes de avance de la pantalla de login.
 *
 * Cada slide es una réplica del reporte real de un cultivo (mismo formato y
 * colores que el que se envía por correo/WhatsApp), pero con cifras FICTICIAS:
 * esta pantalla es pública, antes de iniciar sesión, y no debe exponer
 * producción de la empresa.
 *
 * Los datos se definen como filas "base" (jabas, kg, personas…) y todo lo
 * derivado (acumulados, totales, stock, kg por persona, avance) se CALCULA, así
 * que las cifras siempre cuadran entre sí. Para agregar un cultivo basta con
 * añadir un constructor al arreglo REPORTES.
 *
 * Comportamiento: avanza solo cada INTERVALO_MS deslizándose a la izquierda.
 * Se detiene mientras el mouse está encima o con el botón Pausar. El gráfico no
 * depende del tamaño de pantalla: el reporte escala con unidades de contenedor
 * (cqw) y se ve igual de proporcionado en cualquier ancho.
 */

interface Celda {
  readonly t: string;
  /** Filas que ocupa la celda (hora y totales agrupados, como en el reporte real). */
  readonly rs?: number;
  /** Alineación a la izquierda (observaciones). Por defecto va centrada. */
  readonly izq?: boolean;
}

interface Fila {
  readonly celdas: readonly Celda[];
  /** Fila de pausa ocupando todo el ancho, p. ej. "ALMUERZO DEL PERSONAL". */
  readonly pausa?: string;
}

interface Linea {
  readonly etiqueta: string;
  readonly valores: readonly string[];
  readonly destacado?: boolean;
}

interface Reporte {
  readonly clave: string;
  readonly titulo: string;
  readonly fecha: string;
  readonly color: string;
  readonly suave: string;
  readonly imagen: string | null;
  readonly resumenCab: readonly string[];
  readonly resumen: readonly Linea[];
  readonly columnas: readonly string[];
  readonly filas: readonly Fila[];
  readonly pie: readonly Linea[];
}

interface Medida {
  readonly jabas: number;
  readonly kg: number;
}

const INTERVALO_MS = 7000;
const FECHA = '20/11/2026';

const n0 = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 });
const n1 = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const f0 = (v: number): string => n0.format(v);
const f1 = (v: number): string => n1.format(v);

const suma = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

/** Acumulado corrido: [3, 5, 2] -> [3, 8, 10]. */
function acumulado(xs: readonly number[]): number[] {
  let corrido = 0;
  return xs.map((x) => (corrido += x));
}

/** Bloque TOTAL / ACUMULADO / TOTAL ACUMULADO / STOCK de los reportes con jabas y kilos. */
function pieJabasKilos(horas: readonly Medida[], stock: Medida): Linea[] {
  const ultima = horas[horas.length - 1];
  const total = { jabas: suma(horas.map((h) => h.jabas)), kg: suma(horas.map((h) => h.kg)) };
  return [
    { etiqueta: 'TOTAL', valores: [f0(ultima.jabas), f1(ultima.kg)] },
    { etiqueta: 'ACUMULADO', valores: [f0(total.jabas - ultima.jabas), f1(total.kg - ultima.kg)] },
    { etiqueta: 'TOTAL ACUMULADO', valores: [f0(total.jabas), f1(total.kg)] },
    { etiqueta: 'STOCK', valores: [f0(stock.jabas), f1(stock.kg)] }
  ];
}

// ── Arándano · campaña ─────────────────────────────────────────────────────
function arandanoCampana(): Reporte {
  const base = [
    { hora: '08:00 – 09:00', variedad: 'MÁGICA', jabas: 790, kg: 1640.2, maq: 'MÁQUINA 01', emp: 6 },
    { hora: '09:00 – 10:00', variedad: 'VENTURA', jabas: 905, kg: 1910.5, maq: 'MÁQUINA 02', emp: 6 },
    { hora: '10:00 – 11:00', variedad: 'MÁGICA', jabas: 1020, kg: 2155, maq: 'MÁQUINA 01', emp: 7 },
    { hora: '11:00 – 12:00', variedad: 'ANDREA', jabas: 870, kg: 1803.4, maq: 'MÁQUINA 02', emp: 6 },
    { hora: '13:00 – 14:00', variedad: 'VENTURA', jabas: 1110, kg: 2330.8, maq: 'MÁQUINA 01', emp: 7 },
    { hora: '14:00 – 15:00', variedad: 'MÁGICA', jabas: 960, kg: 2010.6, maq: 'MÁQUINA 02', emp: 6 }
  ];
  const acum = acumulado(base.map((b) => b.kg));
  const medidas = base.map((b) => ({ jabas: b.jabas, kg: b.kg }));
  const procesado = { jabas: suma(medidas.map((m) => m.jabas)), kg: suma(medidas.map((m) => m.kg)) };
  const porProcesar = { jabas: 7400, kg: 15600 };
  const stock = { jabas: porProcesar.jabas - procesado.jabas, kg: porProcesar.kg - procesado.kg };

  const filas: Fila[] = base.map((b, i) => ({
    celdas: [
      { t: b.hora },
      { t: b.variedad },
      { t: f0(b.jabas) },
      { t: f1(b.kg) },
      { t: f1(acum[i]) },
      { t: b.maq },
      { t: String(b.emp) },
      { t: `${f0(b.kg / b.emp)} Kg` }
    ]
  }));
  filas.splice(4, 0, { celdas: [], pausa: 'ALMUERZO DEL PERSONAL' });

  return {
    clave: 'arandano',
    titulo: 'AVANCE DE PRODUCCIÓN CAMPAÑA ARÁNDANOS 2026',
    fecha: FECHA,
    color: '#6a2c91',
    suave: '#f4eaf9',
    imagen: 'reporte/producto-arandano.png',
    resumenCab: ['JABAS', 'KILOS'],
    resumen: [
      { etiqueta: 'TOTAL M.P.', valores: [f0(porProcesar.jabas), f0(porProcesar.kg)], destacado: true },
      { etiqueta: 'PROCESADO', valores: [f0(procesado.jabas), f0(procesado.kg)] },
      { etiqueta: 'STOCK', valores: [f0(stock.jabas), f0(stock.kg)] }
    ],
    columnas: ['HORA', 'VARIEDAD', 'JABAS', 'PESO TOTAL', 'ACUM. X HORA', 'MÁQUINA', 'EMPAC.', 'KG/EMP'],
    filas,
    pie: pieJabasKilos(medidas, stock)
  };
}

// ── Arándano · IQF ─────────────────────────────────────────────────────────
function arandanoIqf(): Reporte {
  const base = [
    { hora: '08:50 – 09:50', cosecha: '18-Nov', jabas: 430, kg: 1420.5, pers: 7, obs: '-' },
    { hora: '09:50 – 10:50', cosecha: '18-Nov', jabas: 360, kg: 1185.2, pers: 7, obs: '-' },
    { hora: '10:50 – 11:50', cosecha: '18/19-Nov', jabas: 395, kg: 1302.6, pers: 7, obs: '-' },
    { hora: '11:50 – 12:50', cosecha: '19-Nov', jabas: 250, kg: 742.4, pers: 7, obs: 'Túnel apagado' },
    { hora: '14:20 – 15:20', cosecha: '19-Nov', jabas: 480, kg: 1498.8, pers: 7, obs: '-' },
    { hora: '15:20 – 16:20', cosecha: '19-Nov', jabas: 505, kg: 1561.3, pers: 7, obs: '-' }
  ];
  const acum = acumulado(base.map((b) => b.kg));
  const medidas = base.map((b) => ({ jabas: b.jabas, kg: b.kg }));
  const procesado = { jabas: suma(medidas.map((m) => m.jabas)), kg: suma(medidas.map((m) => m.kg)) };
  const porCongelar = { jabas: 3700, kg: 11400 };
  const stock = { jabas: porCongelar.jabas - procesado.jabas, kg: porCongelar.kg - procesado.kg };

  const filas: Fila[] = base.map((b, i) => ({
    celdas: [
      { t: b.hora },
      { t: b.cosecha },
      { t: f0(b.jabas) },
      { t: f1(b.kg) },
      { t: f1(acum[i]) },
      { t: String(b.pers) },
      { t: `${f0(b.kg / b.pers)} Kg` },
      { t: b.obs, izq: b.obs !== '-' }
    ]
  }));
  filas.splice(4, 0, { celdas: [], pausa: 'ALMUERZO DEL PERSONAL' });

  return {
    clave: 'iqf',
    titulo: 'AVANCE POR HORA MÁQUINA IQF – ARÁNDANO',
    fecha: FECHA,
    color: '#5b2a86',
    suave: '#f1e8f8',
    imagen: 'reporte/producto-arandano.png',
    resumenCab: ['JABAS', 'KILOS'],
    resumen: [
      { etiqueta: 'TOTAL POR CONGELAR', valores: [f0(porCongelar.jabas), f0(porCongelar.kg)], destacado: true },
      { etiqueta: 'CONGELADO', valores: [f0(procesado.jabas), f0(procesado.kg)] },
      { etiqueta: 'STOCK', valores: [f0(stock.jabas), f0(stock.kg)] }
    ],
    columnas: ['HORA', 'COSECHA', 'JABAS', 'REND. POR HORA', 'ACUM. X HORA', 'PERSONAS', 'KG/PERSONA', 'OBSERVACIÓN'],
    filas,
    pie: pieJabasKilos(medidas, stock)
  };
}

// ── Espárrago ──────────────────────────────────────────────────────────────
function esparrago(): Reporte {
  const base = [
    { hora: '09:20 – 10:20', cosecha: '19-Oct', pers: 16, jabas: 54, kg: 661.9, lotes: '5710', obs: 'Persona a tópico' },
    { hora: '10:20 – 11:20', cosecha: '19-Oct', pers: 17, jabas: 64, kg: 723.2, lotes: '5710/5601/1306', obs: '-' },
    { hora: '11:20 – 12:20', cosecha: '19-Oct', pers: 17, jabas: 66, kg: 735.3, lotes: '5601/1306/5901', obs: '-' },
    { hora: '13:30 – 14:30', cosecha: '19-Oct', pers: 17, jabas: 65, kg: 716.2, lotes: '5601/1306/5901', obs: '-' },
    { hora: '14:30 – 15:30', cosecha: '19/20-Oct', pers: 17, jabas: 59, kg: 668.4, lotes: '5710/5601/5901', obs: '-' }
  ];
  const acum = acumulado(base.map((b) => b.kg));
  const medidas = base.map((b) => ({ jabas: b.jabas, kg: b.kg }));
  const procesado = { jabas: suma(medidas.map((m) => m.jabas)), kg: suma(medidas.map((m) => m.kg)) };
  const ingreso = [3209.4, 2821.3];
  const stockKg = suma(ingreso) - procesado.kg;

  const filas: Fila[] = base.map((b, i) => ({
    celdas: [
      { t: b.hora },
      { t: b.cosecha },
      { t: String(b.pers) },
      { t: String(b.jabas) },
      { t: `${f1(b.kg)} Kg` },
      { t: `${f1(acum[i])} Kg` },
      { t: b.lotes },
      { t: b.obs, izq: b.obs !== '-' }
    ]
  }));
  filas.splice(3, 0, { celdas: [], pausa: 'ALMUERZO DEL PERSONAL' });

  return {
    clave: 'esparrago',
    titulo: 'AVANCE POR LÍNEA DE SELECCIÓN – ESPÁRRAGO',
    fecha: FECHA,
    color: '#1f9d4c',
    suave: '#e6f6ea',
    imagen: null,
    resumenCab: ['KILOS'],
    resumen: [
      { etiqueta: 'INGRESO 19.10', valores: [`${f1(ingreso[0])} Kg`] },
      { etiqueta: 'INGRESO 20.10', valores: [`${f1(ingreso[1])} Kg`] },
      { etiqueta: 'TOTAL', valores: [`${f1(suma(ingreso))} Kg`], destacado: true }
    ],
    columnas: ['HORA', 'COSECHA', 'PERSONAS', 'JABAS/HORA', 'REND./HORA', 'ACUMULADO', 'LOTES', 'OBSERVACIONES'],
    filas,
    pie: [
      ...pieJabasKilos(medidas, { jabas: 0, kg: stockKg }).slice(0, 3),
      { etiqueta: 'STOCK', valores: ['', f1(stockKg)] }
    ]
  };
}

// ── Vid ────────────────────────────────────────────────────────────────────
function vid(): Reporte {
  const horas = [
    { hora: '11:10 – 12:10', modulos: [{ m: 'MÓDULO 1', pers: 32, jabas: 1040 }, { m: 'MÓDULO 2', pers: 29, jabas: 880 }] },
    { hora: '12:10 – 13:10', modulos: [{ m: 'MÓDULO 1', pers: 32, jabas: 600 }, { m: 'MÓDULO 2', pers: 29, jabas: 480 }] },
    { hora: '13:10 – 14:10', modulos: [{ m: 'MÓDULO 1', pers: 32, jabas: 640 }, { m: 'MÓDULO 2', pers: 29, jabas: 680 }] }
  ];
  const totales = horas.map((h) => suma(h.modulos.map((m) => m.jabas)));
  const acum = acumulado(totales);
  const procesado = suma(totales);
  const ingreso = 8600;
  const stock = ingreso - procesado;

  const filas: Fila[] = horas.flatMap((h, i) =>
    h.modulos.map((m, j): Fila => {
      const comunes: Celda[] =
        j === 0 ? [{ t: h.hora, rs: h.modulos.length }] : [];
      const cola: Celda[] =
        j === 0
          ? [
              { t: f0(totales[i]), rs: h.modulos.length },
              { t: f0(acum[i]), rs: h.modulos.length }
            ]
          : [];
      return {
        celdas: [
          ...comunes,
          { t: m.m },
          { t: String(m.pers) },
          { t: f0(m.jabas) },
          ...cola,
          { t: f0(m.jabas / m.pers) },
          { t: 'PRES. 8.2', izq: true }
        ]
      };
    })
  );

  const ultima = totales[totales.length - 1];
  return {
    clave: 'vid',
    titulo: 'AVANCE POR HORA DE SELECCIÓN VID 2026',
    fecha: FECHA,
    color: '#b3112f',
    suave: '#fae8ec',
    imagen: 'reporte/producto-vid.png',
    resumenCab: ['JABAS'],
    resumen: [
      { etiqueta: 'INGRESO HASTA EL MOMENTO', valores: [f0(ingreso)], destacado: true },
      { etiqueta: 'PROCESADO', valores: [f0(procesado)] },
      { etiqueta: 'STOCK TOTAL', valores: [f0(stock)] }
    ],
    columnas: ['HORA', 'MÓDULO', 'PERSONAS', 'JABAS/HORA', 'TOTAL/HORA', 'ACUMULADO', 'REND./PERS.', 'OBSERVACIONES'],
    filas,
    pie: [
      { etiqueta: 'TOTAL', valores: [f0(ultima)] },
      { etiqueta: 'ACUMULADO ANTERIOR', valores: [f0(procesado - ultima)] },
      { etiqueta: 'TOTAL ACUMULADO', valores: [f0(procesado)] },
      { etiqueta: 'STOCK', valores: [f0(stock)] }
    ]
  };
}

const REPORTES: readonly Reporte[] = [arandanoCampana(), arandanoIqf(), esparrago(), vid()];

@Component({
  selector: 'app-login-avances',
  standalone: true,
  template: `
    <section
      class="carrusel"
      aria-roledescription="carousel"
      aria-label="Reportes de avance de proceso"
      (mouseenter)="encima.set(true)"
      (mouseleave)="encima.set(false)"
      (keydown.arrowRight)="siguiente()"
      (keydown.arrowLeft)="anterior()"
    >
      <div class="vista" [attr.aria-live]="corriendo() ? 'off' : 'polite'">
        <div class="pista" [style.transform]="'translateX(-' + activo() * 100 + '%)'">
          @for (r of reportes; track r.clave; let i = $index) {
            <article
              class="slide"
              role="group"
              aria-roledescription="slide"
              [attr.aria-label]="i + 1 + ' de ' + reportes.length + ': ' + r.titulo"
              [attr.inert]="i === activo() ? null : ''"
              [style.--c]="r.color"
              [style.--s]="r.suave"
            >
              <div class="papel">
                <header class="cab">
                  <img class="cab__logo" src="reporte/logo-beta-transparente.png" alt="Beta, complejo agroindustrial" />
                  <h2 class="cab__titulo">{{ r.titulo }}</h2>
                  <div class="cab__imagen">
                    @if (r.imagen) {
                      <img [src]="r.imagen" alt="" />
                    }
                  </div>
                </header>

                <div class="meta">
                  <p class="meta__fecha">
                    <span>FECHA PROCESO:</span> <strong>{{ r.fecha }}</strong>
                  </p>
                  <table class="resumen">
                    <thead>
                      <tr>
                        <th></th>
                        @for (c of r.resumenCab; track c) {
                          <th>{{ c }}</th>
                        }
                      </tr>
                    </thead>
                    <tbody>
                      @for (l of r.resumen; track l.etiqueta) {
                        <tr [class.fuerte]="l.destacado">
                          <th scope="row">{{ l.etiqueta }}</th>
                          @for (v of l.valores; track $index) {
                            <td>{{ v }}</td>
                          }
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>

                <table class="tabla">
                  <thead>
                    <tr>
                      @for (c of r.columnas; track c) {
                        <th scope="col">{{ c }}</th>
                      }
                    </tr>
                  </thead>
                  <tbody>
                    @for (f of r.filas; track $index) {
                      @if (f.pausa) {
                        <tr class="pausa">
                          <td [attr.colspan]="r.columnas.length">{{ f.pausa }}</td>
                        </tr>
                      } @else {
                        <tr>
                          @for (c of f.celdas; track $index) {
                            <td [attr.rowspan]="c.rs ?? null" [class.izq]="c.izq">{{ c.t }}</td>
                          }
                        </tr>
                      }
                    }
                  </tbody>
                </table>

                <table class="pie">
                  <tbody>
                    @for (l of r.pie; track l.etiqueta) {
                      <tr>
                        <th scope="row">{{ l.etiqueta }}</th>
                        @for (v of l.valores; track $index) {
                          <td>{{ v }}</td>
                        }
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </article>
          }
        </div>
      </div>

      <div class="controles">
        <button type="button" class="control" (click)="anterior()" aria-label="Reporte anterior">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M15 6l-6 6 6 6" /></svg>
        </button>

        <div class="puntos">
          @for (r of reportes; track r.clave; let i = $index) {
            <button
              type="button"
              class="punto"
              [class.punto--activo]="i === activo()"
              (click)="ir(i)"
              [attr.aria-label]="'Ver ' + r.titulo"
              [attr.aria-current]="i === activo() ? 'true' : null"
            ></button>
          }
        </div>

        <button
          type="button"
          class="control"
          (click)="alternar()"
          [attr.aria-label]="pausado() ? 'Reanudar rotación' : 'Pausar rotación'"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            @if (pausado()) {
              <path d="M8 5l11 7-11 7z" />
            } @else {
              <path d="M9 5v14M15 5v14" />
            }
          </svg>
        </button>

        <button type="button" class="control" (click)="siguiente()" aria-label="Reporte siguiente">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 6l6 6-6 6" /></svg>
        </button>
      </div>

      <p class="aviso">Reportes de ejemplo con datos ficticios</p>
    </section>
  `,
  styleUrl: './login-avances.component.scss'
})
export class LoginAvancesComponent {
  protected readonly reportes = REPORTES;

  protected readonly activo = signal(0);
  /** Pausa elegida con el botón. */
  protected readonly pausado = signal(false);
  /** Mouse sobre el carrusel: pausa temporal para poder leer el reporte. */
  protected readonly encima = signal(false);

  protected corriendo(): boolean {
    return !this.pausado() && !this.encima();
  }

  constructor() {
    // El reloj se reinicia solo con cada cambio manual (ver `reiniciar`), de modo
    // que tras pulsar un punto el siguiente avance espera el intervalo completo.
    this.reiniciar();
    inject(DestroyRef).onDestroy(() => this.detener());
  }

  private reloj: ReturnType<typeof setInterval> | null = null;

  protected siguiente(): void {
    this.activo.update((i) => (i + 1) % this.reportes.length);
    this.reiniciar();
  }

  protected anterior(): void {
    this.activo.update((i) => (i - 1 + this.reportes.length) % this.reportes.length);
    this.reiniciar();
  }

  protected ir(indice: number): void {
    this.activo.set(indice);
    this.reiniciar();
  }

  protected alternar(): void {
    this.pausado.update((p) => !p);
  }

  private reiniciar(): void {
    this.detener();
    this.reloj = setInterval(() => {
      if (this.corriendo()) this.activo.update((i) => (i + 1) % this.reportes.length);
    }, INTERVALO_MS);
  }

  private detener(): void {
    if (this.reloj !== null) clearInterval(this.reloj);
    this.reloj = null;
  }
}
