import { HoraVid, ModuloHora, PlantaVid } from './vid-calculo';
import { PlantaAvance, construirAvancesVid } from './vid-avances';

const FRESCO: PlantaVid = { id: 1, nombre: 'FRESCO', orden: 1, principal: true };
const CONGELADO: PlantaVid = { id: 2, nombre: 'CONGELADO', orden: 2, principal: false };

const mod = (planta: PlantaVid, maquinaId: number, jabas: number, supervisor: string): ModuloHora => ({
  maquinaId, modulo: `MODULO ${maquinaId}`, variedad: 'SWEET GLOBE', personas: 20, jabas, supervisor,
  observacion: null, almuerzo: false, planta
});
const hora = (numero: number, i: string, f: string, modulos: ModuloHora[]): HoraVid => ({
  numero, inicio: i, fin: f, fechaCosecha: '2026-12-04', totalAjustado: null, modulos
});

const plantas: PlantaAvance[] = [
  { id: 1, nombre: 'FRESCO', orden: 1, principal: true, layout: 'INGRESOS_STOCK', mensajePlantilla: null },
  { id: 2, nombre: 'CONGELADO', orden: 2, principal: false, layout: 'META_PROCESO', mensajePlantilla: null }
];

/** Misma logica que AvancePorPlantaTest.java: un corte, dos avances; cada planta solo ve lo suyo. */
describe('Avances de Vid por planta (paridad con el servidor)', () => {
  const horas = [
    hora(1, '08:00:00', '09:00:00', [mod(FRESCO, 1, 1000, 'ANA'), mod(CONGELADO, 2, 300, 'LUIS')]),
    hora(2, '09:00:00', '10:00:00', [mod(FRESCO, 1, 800, 'ANA')]),
    hora(3, '10:00:00', '11:00:00', [mod(CONGELADO, 2, 400, 'LUIS')])
  ];
  const base = {
    fechaProceso: '2026-12-04', horas, plantas,
    ingresos: [{ fecha: '2026-12-04', jabas: 3000, plantaId: 1 as number | null }],
    arrastre: { ingresoAnteriorJabas: 0, acumuladoAnteriorJabas: 0 },
    proyeccionDe: (id: number) => (id === 2 ? 1000 : 2500),
    stockAnterior: null, stockAnteriorFecha: null, descontarOtrasPlantas: false
  };

  it('genera un avance por planta y omite las horas donde esa planta no trabajo', () => {
    const { reportes } = construirAvancesVid(base);
    expect(reportes.map((r) => r.nombre)).toEqual(['FRESCO', 'CONGELADO']);
    expect(reportes[0].horas.map((x) => x.numero)).toEqual([1, 2]);
    expect(reportes[1].horas.map((x) => x.numero)).toEqual([1, 3]);
    expect(reportes[0].resultado.procesadoDia).toBe(1800);
    expect(reportes[1].resultado.procesadoDia).toBe(700);
  });

  it('Fresco: stock = ingreso - procesado de Fresco; Congelado: meta - procesado', () => {
    const { reportes } = construirAvancesVid(base);
    expect(reportes[0].resultado.stock).toBe(1200);
    expect(reportes[1].layout).toBe('META_PROCESO');
    expect(reportes[1].resultado.proyeccion).toBe(1000);
  });

  it('el interruptor descuenta lo procesado en Congelado del stock de Fresco', () => {
    const apagado = construirAvancesVid(base).reportes[0].resultado.stock;
    const { reportes } = construirAvancesVid({ ...base, descontarOtrasPlantas: true });
    expect(reportes[0].resultado.stock).toBe(apagado - 700);
  });

  it('cierra el resumen de supervisores con el nombre de la planta', () => {
    const { reportes } = construirAvancesVid(base);
    expect(reportes[0].etiquetaTotal).toBe('TOTAL FRESCO');
    expect(reportes[1].etiquetaTotal).toBe('TOTAL CONGELADO');
  });

  it('una sede de una sola planta da un unico avance sin etiqueta', () => {
    const { reportes } = construirAvancesVid({
      ...base,
      plantas: [plantas[0]],
      horas: [hora(1, '08:00:00', '09:00:00', [mod(FRESCO, 1, 500, 'ANA')])]
    });
    expect(reportes.length).toBe(1);
    expect(reportes[0].etiquetaTotal).toBeNull();
  });
});
