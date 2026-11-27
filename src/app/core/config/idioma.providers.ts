import { LOCALE_ID, Provider, EnvironmentProviders } from '@angular/core';
import { registerLocaleData } from '@angular/common';
import localeEsPe from '@angular/common/locales/es-PE';
import { MAT_DATE_LOCALE, MatDateFormats } from '@angular/material/core';
import { provideDateFnsAdapter } from '@angular/material-date-fns-adapter';
import { es } from 'date-fns/locale/es';

registerLocaleData(localeEsPe);

/** Como se escriben y muestran las fechas en toda la app: dia/mes/anio. */
export const FORMATOS_FECHA: MatDateFormats = {
  parse: { dateInput: ['dd/MM/yyyy', 'dd-MM-yyyy'] },
  display: {
    dateInput: 'dd/MM/yyyy',
    monthYearLabel: 'LLL yyyy',
    dateA11yLabel: 'PPP',
    monthYearA11yLabel: 'LLLL yyyy'
  }
};

/** Idioma y fechas de la aplicacion (Peru). Se usa en la app y en las pruebas con calendarios. */
export function provideIdioma(): (Provider | EnvironmentProviders)[] {
  return [
    { provide: LOCALE_ID, useValue: 'es-PE' },
    { provide: MAT_DATE_LOCALE, useValue: es },
    provideDateFnsAdapter(FORMATOS_FECHA)
  ];
}
