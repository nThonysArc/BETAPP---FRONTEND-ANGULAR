import { Component, DestroyRef, computed, inject, signal } from '@angular/core';

/**
 * Carrusel de "avances de proceso" de la pantalla de login.
 *
 * Es solo presentación: los datos son de DEMOSTRACIÓN (cifras aproximadas, no
 * reales) porque esta pantalla es pública, antes de iniciar sesión, y no debe
 * exponer producción de la empresa. Para cambiar o agregar un slide basta con
 * editar el arreglo DATOS: el gráfico, los KPI y el progreso se calculan solos.
 *
 * Accesibilidad (patrón "carousel" de WAI-ARIA):
 *  - Rotación automática que se detiene al pasar el mouse, al enfocar un control
 *    o con el botón Pausar (WCAG 2.2.2). Con "reducir movimiento" arranca pausado.
 *  - Slides inactivos con `inert`: no reciben foco ni los lee el lector de pantalla.
 *  - Flechas del teclado, puntos y botones anterior/siguiente.
 *
 * Los colores llegan como variables (--banda-texto, --banda-sutil, --motivo-punto)
 * que define el login según el tema activo; aquí no hay colores fijos.
 */

interface AvanceDato {
  readonly cultivo: string;
  readonly proceso: string;
  readonly unidad: 'kg' | 'jabas';
  /** Producción por hora de corte, en orden. */
  readonly porHora: readonly number[];
  /** Material aún sin procesar al momento del corte. */
  readonly stock: number;
  readonly rendimientoEtiqueta: string;
  readonly rendimiento: number;
}

interface Barra {
  readonly x: number;
  readonly y: number;
  readonly ancho: number;
  readonly alto: number;
  readonly etiqueta: string;
  readonly ultima: boolean;
}

interface Avance {
  readonly cultivo: string;
  readonly proceso: string;
  readonly unidad: string;
  readonly cortes: number;
  readonly kpis: readonly { readonly etiqueta: string; readonly valor: string }[];
  readonly porcentaje: number;
  readonly barras: readonly Barra[];
  readonly resumen: string;
}

const DATOS: readonly AvanceDato[] = [
  {
    cultivo: 'Arándano',
    proceso: 'Campaña · 2 máquinas de empaque',
    unidad: 'kg',
    porHora: [3100, 3950, 4580, 4020, 3890, 4100, 4820, 3760, 4150],
    stock: 5200,
    rendimientoEtiqueta: 'Kg por empacador',
    rendimiento: 280
  },
  {
    cultivo: 'Arándano IQF',
    proceso: 'Congelado · túnel IQF',
    unidad: 'kg',
    porHora: [1560, 1150, 1190, 730, 1450, 1500, 1100, 280],
    stock: 2500,
    rendimientoEtiqueta: 'Kg por persona',
    rendimiento: 165
  },
  {
    cultivo: 'Espárrago',
    proceso: 'Selección · línea 1',
    unidad: 'kg',
    porHora: [640, 700, 715, 690, 655, 680, 665, 600],
    stock: 520,
    rendimientoEtiqueta: 'Kg por persona',
    rendimiento: 40
  },
  {
    cultivo: 'Vid',
    proceso: 'Selección · 4 módulos',
    unidad: 'jabas',
    porHora: [2980, 1500, 2350, 2200, 2500, 3050],
    stock: 6800,
    rendimientoEtiqueta: 'Jabas por persona',
    rendimiento: 15
  }
];

const ANCHO = 360;
const ALTO_BARRAS = 92;
const ALTO_TOTAL = 114;
const INTERVALO_MS = 6500;

const formato = new Intl.NumberFormat('es-PE');

function construir(d: AvanceDato): Avance {
  const procesado = d.porHora.reduce((a, b) => a + b, 0);
  const maximo = Math.max(...d.porHora);
  const hueco = ANCHO / d.porHora.length;
  const ancho = hueco * 0.62;

  const barras = d.porHora.map((valor, i): Barra => {
    const alto = Math.max(4, (valor / maximo) * ALTO_BARRAS);
    return {
      x: i * hueco + (hueco - ancho) / 2,
      y: ALTO_BARRAS - alto,
      ancho,
      alto,
      etiqueta: String(i + 1),
      ultima: i === d.porHora.length - 1
    };
  });

  return {
    cultivo: d.cultivo,
    proceso: d.proceso,
    unidad: d.unidad,
    cortes: d.porHora.length,
    kpis: [
      { etiqueta: 'Procesado', valor: `${formato.format(procesado)} ${d.unidad}` },
      { etiqueta: 'Stock', valor: `${formato.format(d.stock)} ${d.unidad}` },
      { etiqueta: d.rendimientoEtiqueta, valor: formato.format(d.rendimiento) }
    ],
    porcentaje: Math.round((procesado / (procesado + d.stock)) * 100),
    barras,
    resumen:
      `Avance por hora de ${d.cultivo}: ` +
      d.porHora.map((v, i) => `hora ${i + 1}, ${formato.format(v)} ${d.unidad}`).join('; ')
  };
}

@Component({
  selector: 'app-login-avances',
  standalone: true,
  template: `
    <section
      class="carrusel"
      aria-roledescription="carousel"
      aria-label="Avances de proceso"
      (mouseenter)="encima.set(true)"
      (mouseleave)="encima.set(false)"
      (focusin)="encima.set(true)"
      (focusout)="encima.set(false)"
      (keydown.arrowRight)="siguiente()"
      (keydown.arrowLeft)="anterior()"
    >
      <p class="carrusel__aviso">Datos de demostración</p>

      <div class="carrusel__vista" [attr.aria-live]="rotando() ? 'off' : 'polite'">
        @for (s of slides; track s.cultivo; let i = $index) {
          <article
            class="slide"
            [class.slide--activo]="i === activo()"
            role="group"
            aria-roledescription="slide"
            [attr.aria-label]="i + 1 + ' de ' + slides.length"
            [attr.inert]="i === activo() ? null : ''"
          >
            <header class="slide__cabecera">
              <div>
                <h2 class="slide__cultivo">{{ s.cultivo }}</h2>
                <p class="slide__proceso">{{ s.proceso }}</p>
              </div>
              <span class="slide__corte">Corte {{ s.cortes }}</span>
            </header>

            <dl class="kpis">
              @for (k of s.kpis; track k.etiqueta) {
                <div class="kpi">
                  <dt class="kpi__etiqueta">{{ k.etiqueta }}</dt>
                  <dd class="kpi__valor">{{ k.valor }}</dd>
                </div>
              }
            </dl>

            <figure class="grafico">
              <svg
                class="grafico__svg"
                viewBox="0 0 360 114"
                role="img"
                [attr.aria-label]="s.resumen"
                focusable="false"
              >
                @for (b of s.barras; track b.etiqueta) {
                  <rect
                    class="barra"
                    [class.barra--ultima]="b.ultima"
                    [attr.x]="b.x"
                    [attr.y]="b.y"
                    [attr.width]="b.ancho"
                    [attr.height]="b.alto"
                    [style.animation-delay.ms]="$index * 45"
                    rx="3"
                  />
                  <text class="grafico__hora" [attr.x]="b.x + b.ancho / 2" y="110" text-anchor="middle">
                    {{ b.etiqueta }}
                  </text>
                }
              </svg>
              <figcaption class="grafico__pie">{{ s.unidad }} por hora de corte</figcaption>
            </figure>

            <div class="progreso">
              <div class="progreso__texto">
                <span>Avance del día</span>
                <strong>{{ s.porcentaje }}%</strong>
              </div>
              <div
                class="progreso__pista"
                role="progressbar"
                aria-label="Avance del día"
                aria-valuemin="0"
                aria-valuemax="100"
                [attr.aria-valuenow]="s.porcentaje"
              >
                <div class="progreso__relleno" [style.width.%]="s.porcentaje"></div>
              </div>
            </div>
          </article>
        }
      </div>

      <div class="controles">
        <button type="button" class="control" (click)="anterior()" aria-label="Avance anterior">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M15 6l-6 6 6 6" /></svg>
        </button>

        <div class="puntos">
          @for (s of slides; track s.cultivo; let i = $index) {
            <button
              type="button"
              class="punto"
              [class.punto--activo]="i === activo()"
              (click)="ir(i)"
              [attr.aria-label]="'Ver ' + s.cultivo"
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

        <button type="button" class="control" (click)="siguiente()" aria-label="Avance siguiente">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 6l6 6-6 6" /></svg>
        </button>
      </div>
    </section>
  `,
  styleUrl: './login-avances.component.scss'
})
export class LoginAvancesComponent {
  protected readonly slides: readonly Avance[] = DATOS.map(construir);

  protected readonly activo = signal(0);
  /** Pausa elegida por la persona (o por "reducir movimiento" al cargar). */
  protected readonly pausado = signal(this.prefiereMenosMovimiento());
  /** Mouse o foco dentro del carrusel: pausa temporal sin cambiar el botón. */
  protected readonly encima = signal(false);
  protected readonly rotando = computed(() => !this.pausado() && !this.encima());

  constructor() {
    const reloj = setInterval(() => {
      if (this.rotando()) this.siguiente();
    }, INTERVALO_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(reloj));
  }

  protected siguiente(): void {
    this.activo.update((i) => (i + 1) % this.slides.length);
  }

  protected anterior(): void {
    this.activo.update((i) => (i - 1 + this.slides.length) % this.slides.length);
  }

  protected ir(indice: number): void {
    this.activo.set(indice);
  }

  protected alternar(): void {
    this.pausado.update((p) => !p);
  }

  private prefiereMenosMovimiento(): boolean {
    return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
}
