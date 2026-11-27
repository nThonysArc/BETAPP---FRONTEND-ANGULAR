export interface ProcesoDiario {
  id: number;
  campanaId: number;
  campanaNombre: string;
  /** Opcionales: una copia sin conexion anterior a las sedes no los trae. */
  sedeId?: number;
  sedeNombre?: string;
  fecha: string;  // ISO date
  estado: 'ABIERTO' | 'CERRADO';
  totalCortes: number;
  /** Jabas que se proyecta procesar en el dia (solo Vid). null = no registrada. */
  proyeccionJabas?: number | null;
  /** Stock digitado que quedo de un dia previo (Vid). null = el reporte lo deduce del historial. */
  stockAnteriorJabas?: number | null;
  /** Dia al que corresponde ese stock (ISO). */
  stockAnteriorFecha?: string | null;
}

export interface ProcesoDiarioRequest {
  campanaId: number;
  fecha: string;
}

/** Jabas de dias previos de la campana (las usa el reporte de Vid). */
export interface Arrastre {
  ingresoAnteriorJabas: number;
  acumuladoAnteriorJabas: number;
  /** El ingreso anterior por fecha de cosecha (no viene en datos guardados por versiones previas). */
  ingresosAnteriores?: { fechaCosecha: string; jabas: number }[];
}
