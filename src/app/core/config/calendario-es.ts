import { Injectable, Provider } from '@angular/core';
import { MatDatepickerIntl } from '@angular/material/datepicker';

/** Textos propios del calendario (Angular Material los trae en ingles). */
@Injectable()
export class CalendarioEnEspanol extends MatDatepickerIntl {
  override calendarLabel = 'Calendario';
  override openCalendarLabel = 'Abrir calendario';
  override closeCalendarLabel = 'Cerrar calendario';
  override prevMonthLabel = 'Mes anterior';
  override nextMonthLabel = 'Mes siguiente';
  override prevYearLabel = 'Año anterior';
  override nextYearLabel = 'Año siguiente';
  override prevMultiYearLabel = '24 años anteriores';
  override nextMultiYearLabel = '24 años siguientes';
  override switchToMonthViewLabel = 'Elegir día';
  override switchToMultiYearViewLabel = 'Elegir mes y año';
}

/**
 * Se agrega a los componentes que usan calendario, no a toda la app: asi el calendario se descarga
 * solo al entrar a esas pantallas y el arranque no pesa mas.
 */
export const CALENDARIO_EN_ESPANOL: Provider = { provide: MatDatepickerIntl, useClass: CalendarioEnEspanol };
