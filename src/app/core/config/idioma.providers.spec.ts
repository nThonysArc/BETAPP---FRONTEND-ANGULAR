import { TestBed } from '@angular/core/testing';
import { formatDate, formatNumber } from '@angular/common';
import { DateAdapter } from '@angular/material/core';
import { FORMATOS_FECHA, provideIdioma } from './idioma.providers';
import { fromIsoDateString, toIsoDateString } from '../utils/date.util';

describe('idioma y fechas', () => {
  let adaptador: DateAdapter<Date>;
  const leer = (texto: string) => adaptador.parse(texto, FORMATOS_FECHA.parse.dateInput);

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideIdioma()] });
    adaptador = TestBed.inject(DateAdapter) as DateAdapter<Date>;
  });

  it('lee dia/mes/anio: 01/06/2026 es el 1 de junio', () => {
    expect(toIsoDateString(leer('01/06/2026')!)).toBe('2026-06-01');
    expect(toIsoDateString(leer('1-6-2026')!)).toBe('2026-06-01');
    expect(toIsoDateString(leer('25/12/2026')!)).toBe('2026-12-25');
  });

  it('rechaza fechas que no existen', () => {
    expect(adaptador.isValid(leer('31/02/2026')!)).toBeFalse();
    expect(adaptador.isValid(leer('12/25/2026')!)).toBeFalse();
  });

  it('muestra dd/mm/aaaa y la semana empieza en lunes', () => {
    expect(adaptador.format(new Date(2026, 5, 1), FORMATOS_FECHA.display.dateInput)).toBe('01/06/2026');
    expect(adaptador.getFirstDayOfWeek()).toBe(1);
  });

  it('una fecha del servidor no retrocede un dia al cargarla y volver a guardarla', () => {
    expect(toIsoDateString(fromIsoDateString('2026-06-01'))).toBe('2026-06-01');
    expect(fromIsoDateString('2026-06-01').getDate()).toBe(1);
  });

  it('los formatos de Angular usan es-PE', () => {
    expect(formatDate('2026-11-04', 'dd/MM/yyyy', 'es-PE')).toBe('04/11/2026');
    expect(formatNumber(1234.5, 'es-PE', '1.0-1')).toBe('1,234.5');
  });
});
