import { asuntoBase } from './correo-avance.util';
import { construirMensajeReporte } from './mensaje-reporte.util';
import { sufijoSede, supervisoresDeSede } from './sede.util';
import { tituloReporte } from '../reporte-local/reporte-datos';

describe('sedes', () => {
  const tarde = new Date(2026, 0, 1, 15, 0);

  it('agrega la sede a titulo, asunto y mensaje de WhatsApp', () => {
    expect(tituloReporte('Arandano', 2026, 'Chincha'))
      .toBe('AVANCE DE PRODUCCIÓN CAMPAÑA ARANDANOS 2026 - CHINCHA');
    expect(asuntoBase('Arándano fresco', 2026, '2026-11-27', 'Ica'))
      .toBe('AVANCE PROCESO ARANDANO 2026 - ICA - 27.11.2026');
    expect(construirMensajeReporte(tarde, 1, 'arándano fresco', false, 'Ica'))
      .toBe('Buenas tardes, se envía avance por hora de proceso de arándano fresco - ICA:\n1ra hora');
    expect(construirMensajeReporte(tarde, null, 'uva', true, 'Chincha'))
      .toBe('Buenas tardes, se envía avance por hora de Selección Vid - CHINCHA.');
  });

  it('sin sede conocida no agrega nada', () => {
    expect(sufijoSede(undefined)).toBe('');
    expect(sufijoSede('  ')).toBe('');
  });

  it('filtra supervisores por sede y respeta a los de todas', () => {
    const lista = [
      { id: 1, nombreCompleto: 'Ica', rol: 'SUPERVISOR', sedeId: 1, todasLasSedes: false },
      { id: 2, nombreCompleto: 'Chincha', rol: 'SUPERVISOR', sedeId: 2, todasLasSedes: false },
      { id: 3, nombreCompleto: 'Todas', rol: 'SUPERVISOR', sedeId: null, todasLasSedes: true }
    ];
    expect(supervisoresDeSede(lista, 2).map((u) => u.id)).toEqual([2, 3]);
    expect(supervisoresDeSede(lista, null).length).toBe(3);
  });
});
