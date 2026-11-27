export interface IngresoMateriaPrima {
  id: number;
  variedadId: number;
  variedadNombre: string;
  jabas: number;
  kilos: number;
  pesoPromedioPorJaba: number | null;
  actualizadoEn: string;
  fechaCosecha?: string | null;
}

export interface IngresoMateriaPrimaRequest {
  variedadId: number;
  jabas: number;
  kilos: number;
  /** Solo Vid; sin dato = el dia del proceso. */
  fechaCosecha?: string;
}
