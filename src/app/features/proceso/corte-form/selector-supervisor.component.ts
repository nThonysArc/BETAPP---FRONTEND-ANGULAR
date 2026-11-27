import { Component, computed, input, output, signal } from '@angular/core';
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

import { UsuarioResumen } from '../../../core/models/usuario.model';
import { filtrarPorNombre } from '../../../core/utils/texto.util';

/**
 * Selector de supervisor con buscador: se escribe parte del nombre y se elige de la lista.
 * Solo cambia el valor al elegir una opcion; escribir y salir deja el supervisor que habia.
 */
@Component({
  selector: 'app-selector-supervisor',
  standalone: true,
  imports: [MatAutocompleteModule, MatFormFieldModule, MatIconModule, MatInputModule],
  template: `
    <mat-form-field appearance="outline">
      <mat-label>Supervisor</mat-label>
      <input
        #campo
        matInput
        type="text"
        autocomplete="off"
        placeholder="Escribe para buscar"
        [matAutocomplete]="lista"
        [value]="texto()"
        (focus)="campo.select()"
        (input)="busqueda.set(campo.value)"
      />
      <mat-icon matSuffix>search</mat-icon>
      <mat-autocomplete #lista="matAutocomplete" autoActiveFirstOption [displayWith]="nombreDe"
                        (optionSelected)="elegir($event)" (closed)="busqueda.set(null)">
        @if (!busqueda()) {
          <mat-option [value]="null">Sin supervisor</mat-option>
        }
        @for (u of filtrados(); track u.id) {
          <mat-option [value]="u.id">{{ u.nombreCompleto }}</mat-option>
        } @empty {
          <mat-option disabled>Sin coincidencias</mat-option>
        }
      </mat-autocomplete>
    </mat-form-field>
  `,
  styles: [`
    :host { display: block; }
    mat-form-field { width: 100%; }
  `]
})
export class SelectorSupervisorComponent {
  readonly opciones = input.required<UsuarioResumen[]>();
  readonly seleccionado = input<number | null>(null);
  readonly seleccion = output<number | null>();

  /** Lo que se esta escribiendo; null cuando no se esta buscando. */
  readonly busqueda = signal<string | null>(null);
  readonly filtrados = computed(() => filtrarPorNombre(this.opciones(), this.busqueda() ?? '', (u) => u.nombreCompleto));
  readonly texto = computed(() => this.busqueda() ?? this.nombreDe(this.seleccionado()));

  readonly nombreDe = (id: number | null): string =>
    this.opciones().find((u) => u.id === id)?.nombreCompleto ?? '';

  elegir(evento: MatAutocompleteSelectedEvent): void {
    this.busqueda.set(null);
    this.seleccion.emit(evento.option.value as number | null);
  }
}
