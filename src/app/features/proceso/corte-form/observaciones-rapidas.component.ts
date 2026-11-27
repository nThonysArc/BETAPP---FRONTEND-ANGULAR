import { Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { ObservacionRapida } from '../../../core/models/observacion-rapida.model';

/** Botones pequenos bajo la observacion de una maquina: cada uno agrega su frase. */
@Component({
  selector: 'app-observaciones-rapidas',
  standalone: true,
  imports: [MatButtonModule],
  template: `
    @for (o of opciones(); track o.id) {
      <button mat-stroked-button type="button" [title]="o.texto" (click)="elegida.emit(o.texto)">{{ o.etiqueta }}</button>
    }
  `,
  styles: [`
    :host { display: flex; flex-wrap: wrap; gap: 6px; }
    :host:empty { display: none; }
    button { min-width: 0; height: 32px; padding: 0 12px; font-size: 0.8rem; }
  `]
})
export class ObservacionesRapidasComponent {
  readonly opciones = input.required<ObservacionRapida[]>();
  readonly elegida = output<string>();
}
