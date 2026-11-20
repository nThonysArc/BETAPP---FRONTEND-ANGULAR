import { Component } from '@angular/core';

import { LoginAvancesComponent } from './login-avances.component';

/**
 * Franja de marca del login: nombre de la app, título y (en escritorio) el
 * carrusel de avances de proceso. Es solo presentación; los colores llegan como variables
 * (--banda-fondo, --banda-texto, --banda-sutil, --motivo-punto) que define el
 * login según el tema activo.
 */
@Component({
  selector: 'app-login-marca',
  standalone: true,
  imports: [LoginAvancesComponent],
  template: `
    <header class="marca">
      <svg class="marca__motivo" viewBox="0 0 200 200" aria-hidden="true" focusable="false">
        <circle cx="100" cy="100" r="96" />
        <path d="M100 30V12M170 100H188M100 170V188M30 100H12" />
        <path
          d="M144 23.8L138 34.2M176.2 56L165.8 62M176.2 144L165.8 138M144 176.2L138 165.8M56 176.2L62 165.8M23.8 144L34.2 138M23.8 56L34.2 62M56 23.8L62 34.2"
        />
        <path d="M100 100L55 74" />
        <circle class="marca__punto" cx="55" cy="74" r="7" />
      </svg>

      <span class="marca__logo">BetaApp</span>

      <div class="marca__textos">
        <p class="marca__empresa">Beta Agroindustrial</p>
        <h1 class="marca__titulo">Avance de producción</h1>
        <p class="marca__lema">Corte de hora de arándano, espárrago y vid</p>

        <app-login-avances class="marca__avances" />
      </div>
    </header>
  `,
  styleUrl: './login-marca.component.scss'
})
export class LoginMarcaComponent {}
