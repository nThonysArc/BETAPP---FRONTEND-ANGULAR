import { HoraVid, ModuloHora, bloqueTodoAlmuerzo, calcularVid, fusionarPorModuloVid, numerarHorasVid, rendimiento, validarVid } from './vid-calculo';
import { horaVidDeCorte, slugProducto } from './reporte-local.service';
import { Corte } from '../models/corte.model';

const h = (numero: number, i: string, f: string, jabas: number, obs: string | null, dia = '2026-11-04'): HoraVid => ({
  numero, inicio: i, fin: f, fechaCosecha: dia, totalAjustado: null,
  modulos: [{ maquinaId: 1, modulo: 'MODULO 1', variedad: 'SWEET GLOBE', personas: 20, jabas, supervisor: 'ROCIO HERNANDEZ', observacion: obs, almuerzo: false }]
});
const ctx = (extra = {}) => ({ fechaProceso: '2026-11-04', ingresoDia: 4000, ingresoAnterior: 0, acumuladoAnterior: 0, proyeccion: null, ...extra });

/** Mismos datos y mismos resultados que ValidadorAvanceVid.java / AvanceVid.java (verificado ejecutando el Java). */
describe('Vid en el dispositivo (paridad con el servidor)', () => {
  const horas = [
    h(1, '11:30:00', '12:00:00', 490, 'A'), h(2, '12:30:00', '13:05:00', 640, 'B'),
    h(3, '14:10:00', '14:40:00', 560, '10 mnts de proceso'), h(4, '15:20:00', '15:40:00', 560, 'C'),
    h(5, '16:40:00', '17:05:00', 640, null), h(6, '17:20:00', '17:50:00', 0, null),
    h(7, '18:00:00', '18:30:00', 560, 'D'), h(8, '19:00:00', '19:25:00', 519, 'E')
  ];

  it('calcula acumulado, total, stock y usa el ingreso del dia si no hay proyeccion', () => {
    const r = calcularVid(horas, ctx());
    expect(r.totalAcumulado).toBe(3969);
    expect(r.stock).toBe(31);
    expect(r.proyeccion).toBe(4000);
    expect(r.bloques[7].acumulado).toBe(3969);
    expect(calcularVid(horas, ctx({ ingresoDia: 4529, proyeccion: 4000 })).proyeccion).toBe(4000);
  });

  it('la hora en que todo el personal almuerza no ocupa numero y la siguiente continua la cuenta', () => {
    const almuerzoTodos: HoraVid = {
      ...h(2, '09:00:00', '10:00:00', 0, null),
      modulos: [{ ...h(2, '09:00:00', '10:00:00', 0, null).modulos[0], almuerzo: true }]
    };
    const numeradas = numerarHorasVid([h(1, '08:00:00', '09:00:00', 100, null), almuerzoTodos, h(3, '10:00:00', '11:00:00', 120, null)]);
    expect(numeradas.map((x) => x.numero)).toEqual([1, 0, 2]);

    const r = calcularVid(numeradas, ctx());
    expect(bloqueTodoAlmuerzo(r.bloques[1])).toBeTrue();
    expect(bloqueTodoAlmuerzo(r.bloques[0])).toBeFalse();
    expect(r.procesadoDia).toBe(220);
  });

  it('separa el stock heredado de dias previos del ingreso del dia', () => {
    const r = calcularVid(horas, ctx({ ingresoDia: 1000, ingresoAnterior: 5000, acumuladoAnterior: 4200 }));
    expect(r.stockAnterior).toBe(800);
    expect(r.ingresoDia).toBe(1000);
    expect(r.stock).toBe(r.stockAnterior + r.ingresoDia - r.procesadoDia);
  });

  it('el stock digitado a mano manda sobre el deducido del historial y lleva su fecha', () => {
    const r = calcularVid(horas, ctx({
      ingresoDia: 1000, ingresoAnterior: 5000, acumuladoAnterior: 4200, stockAnterior: 700, stockAnteriorFecha: '2026-11-03'
    }));
    expect(r.stockAnterior).toBe(700);
    expect(r.stockAnteriorFecha).toBe('2026-11-03');
    expect(r.stock).toBe(700 + 1000 - r.procesadoDia);
    expect(calcularVid(horas, ctx({ ingresoDia: 1000, ingresoAnterior: 5000, acumuladoAnterior: 4200 })).stockAnteriorFecha).toBeNull();
  });

  it('emite las mismas advertencias, en el mismo orden y con el mismo texto', () => {
    const adv = validarVid(horas, calcularVid(horas, ctx()));
    expect(adv.map((a) => `${a.hora}|${a.codigo}`)).toEqual([
      '1|DURACION_ATIPICA', '2|DURACION_ATIPICA', '2|HUECO_HORARIO', '3|DURACION_ATIPICA', '3|HUECO_HORARIO',
      '4|DURACION_ATIPICA', '4|HUECO_HORARIO', '4|VALOR_REPETIDO', '5|DURACION_ATIPICA', '5|HUECO_HORARIO',
      '6|DURACION_ATIPICA', '6|HUECO_HORARIO', '6|PERSONAS_SIN_JABAS', '7|DURACION_ATIPICA', '7|HUECO_HORARIO',
      '8|DURACION_ATIPICA', '8|HUECO_HORARIO'
    ]);
    expect(adv[0].mensaje).toBe('La hora 1 dura 30 min (11:30 a 12:00); lo normal es 60. Verifica el horario o normaliza los jabas/hora.');
    expect(adv[2].mensaje).toBe('La hora 2 empieza a las 12:30 pero la anterior termino a las 12:00.');
    expect(adv[7].mensaje).toBe('MODULO 1 repite 560 jabas en las horas 3 y 4 con tiempos de operacion distintos.');
  });

  it('avisa de stock negativo', () => {
    const r = calcularVid(horas, ctx({ ingresoDia: 100 }));
    expect(validarVid(horas, r).some((a) => a.codigo === 'STOCK_NEGATIVO')).toBeTrue();
  });

  it('el rendimiento por persona se redondea mitad hacia arriba y sin personas es null', () => {
    expect(rendimiento(490, 20)).toBe(25); // 24.5 -> 25
    expect(rendimiento(519, 20)).toBe(26); // 25.95
    expect(rendimiento(100, 0)).toBeNull();
  });

  // Espejo de las pruebas de AvanceVidTest.java.
  const fresco = { id: 1, nombre: 'Fresco', orden: 1, principal: true };
  const congelado = { id: 2, nombre: 'Congelado', orden: 2, principal: false };
  const en = (planta: typeof fresco, id: number, jabas: number, supervisor: string) =>
    ({ maquinaId: id, modulo: `MODULO ${id}`, variedad: 'SWEET GLOBE', personas: 10, jabas, supervisor, observacion: null, almuerzo: false, planta });
  const dosPlantas = (totalAjustado: number | null): HoraVid => ({
    numero: 1, inicio: '14:10', fin: '15:10', fechaCosecha: null, totalAjustado,
    modulos: [en(congelado, 5, 800, 'ELVIRA'), en(fresco, 1, 1480, 'MAIZA'), en(fresco, 2, 1287, 'NATIVIDAD'),
      en(congelado, 6, 600, 'AYDEE'), en(fresco, 3, 400, 'ANTONI'), en(fresco, 4, 645, 'MARIA')]
  });

  it('cada planta suma por separado, el acumulado es uno solo y las otras plantas van al final resaltadas', () => {
    const r = calcularVid([dosPlantas(null)], ctx());
    expect(r.bloques[0].subtotales).toEqual([{ primeraFila: 0, filas: 4, total: 3812 }, { primeraFila: 4, filas: 2, total: 1400 }]);
    expect(r.bloques[0].acumulado).toBe(5212);
    expect(r.supervisores.map((s) => s.resaltado)).toEqual([false, false, false, false, true, true]);
  });

  it('con total ajustado la hora muestra una sola celda', () => {
    const r = calcularVid([dosPlantas(5000)], ctx());
    expect(r.bloques[0].subtotales).toEqual([{ primeraFila: 0, filas: 6, total: 5000 }]);
  });

  const procesar = (jabas: number, extra: object) => calcularVid([h(1, '08:00', '09:00', jabas, null)], ctx(extra));

  it('consume primero la fruta mas antigua (reporte del 26/11)', () => {
    const r = procesar(16187, { fechaProceso: '2026-11-26', ingresoDia: 27567, stockAnterior: 1879, stockAnteriorFecha: '2026-11-25' });
    expect(r.ingresos).toEqual([
      { fecha: '2026-11-25', jabas: 1879, estatus: 'PROCESADO' }, { fecha: '2026-11-26', jabas: 27567, estatus: 'STOCK' }
    ]);
    expect(r.stock).toBe(13259);
  });

  it('sin stock digitado los lotes anteriores muestran su saldo', () => {
    const r = procesar(250, {
      ingresoDia: 500, ingresoAnterior: 400, acumuladoAnterior: 150,
      ingresosDia: [{ fecha: '2026-11-04', jabas: 500 }],
      ingresosAnteriores: [{ fecha: '2026-11-02', jabas: 100 }, { fecha: '2026-11-03', jabas: 300 }]
    });
    expect(r.ingresos).toEqual([
      { fecha: '2026-11-03', jabas: 250, estatus: 'PROCESADO' }, { fecha: '2026-11-04', jabas: 500, estatus: 'STOCK' }
    ]);
  });

  it('el deficit de dias previos se descuenta de lo de hoy', () => {
    const r = procesar(300, { ingresoDia: 1000, ingresoAnterior: 200, acumuladoAnterior: 900 });
    expect(r.deficitAnterior).toBe(700);
    expect(r.ingresos).toEqual([{ fecha: '2026-11-04', jabas: 1000, estatus: 'PROCESADO' }]);
  });
});

describe('armado de la hora Vid desde un corte guardado', () => {
  const corte = {
    numeroCorte: 3, horaInicio: '09:00:00', horaFin: '10:00:00', fechaCosecha: null, jabasTotalAjustado: null,
    detalles: [
      { maquinaId: 2, maquinaNombre: 'MODULO 2', variedadNombre: 'Red', empacadores: 10, jabas: 100, orden: 1 },
      { maquinaId: 1, maquinaNombre: 'MODULO 1', variedadNombre: 'Sweet', empacadores: 20, jabas: 200, orden: 0 }
    ],
    supervisores: [{ maquinaId: 1, supervisorNombre: 'ANA', observacion: 'PARO', almuerzo: false }]
  } as unknown as Corte;

  it('ordena por captura, usa el supervisor del corte y, sin fila, el de la maquina', () => {
    const hv = horaVidDeCorte(corte, new Map([[2, 'LUIS']]));
    expect(hv.numero).toBe(3);
    expect(hv.modulos.map((m) => m.modulo)).toEqual(['MODULO 1', 'MODULO 2']);
    expect(hv.modulos[0].supervisor).toBe('ANA');
    expect(hv.modulos[0].observacion).toBe('PARO');
    expect(hv.modulos[1].supervisor).toBe('LUIS');
  });

  it('el nombre del producto da el archivo de la foto igual que el servidor', () => {
    expect(slugProducto('Vid')).toBe('vid');
    expect(slugProducto('Selección Vid')).toBe('seleccion-vid');
  });

  describe('variedades y un solo total por modulo (paridad con AvanceVidTest.java)', () => {
    const fila = (maquinaId: number, variedad: string, jabas: number, personas = 20, obs: string | null = null): ModuloHora =>
      ({ maquinaId, modulo: `MODULO ${maquinaId}`, variedad, personas, jabas, supervisor: maquinaId === 1 ? 'ANA' : 'LUIS', observacion: obs, almuerzo: false });
    const hr = (numero: number, modulos: ModuloHora[]): HoraVid =>
      ({ numero, inicio: `${7 + numero}:00:00`, fin: `${8 + numero}:00:00`, fechaCosecha: '2026-11-04', totalAjustado: null, modulos });

    it('el resumen muestra solo las variedades del ultimo corte que produjo; las jabas son las del dia', () => {
      const r = calcularVid([hr(1, [fila(1, 'Sweet Globe', 100)]), hr(2, [fila(1, 'Timco', 100)])], ctx());
      expect(r.supervisores[0].variedades).toBe('Timco');
      expect(r.supervisores[0].jabas).toBe(200);
    });

    it('dos variedades en la misma hora: un solo modulo, un solo total, el mismo equipo y variedades unidas', () => {
      const filas = fusionarPorModuloVid([fila(1, 'Sweet Globe', 300), fila(1, 'Timco', 200, 20, 'fin de proceso'), fila(2, 'Timco', 100, 15)]);
      expect(filas.length).toBe(2);
      expect(filas[0].jabas).toBe(500);
      expect(filas[0].personas).toBe(20);
      expect(filas[0].variedad).toBe('Sweet Globe/Timco');
      expect(filas[0].observacion).toBe('fin de proceso');

      const r = calcularVid([hr(1, [fila(1, 'Sweet Globe', 400)]), hr(2, filas)], ctx());
      expect(r.bloques[1].totalHora).toBe(600);
      expect(r.bloques[1].filas.length).toBe(2);
      expect(r.supervisores[0].variedades).toBe('Sweet Globe/Timco');
      expect(r.supervisores[1].variedades).toBe('Timco');
    });

    it('un modulo que no trabajo en el ultimo corte no muestra variedades', () => {
      const r = calcularVid([hr(1, [fila(1, 'Sweet Globe', 100), fila(2, 'Timco', 100)]), hr(2, [fila(1, 'Sweet Globe', 100)])], ctx());
      expect(r.supervisores[0].variedades).toBe('Sweet Globe');
      expect(r.supervisores[1].variedades).toBe('');
    });
  });
});
