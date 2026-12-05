export interface IngresoMateriaPrima {
  id: number;
  variedadId: number;
  variedadNombre: string;
  jabas: number;
  kilos: number;
  pesoPromedioPorJaba: number | null;
  actualizadoEn: string;
  fechaCosecha?: string | null;
  /** Planta a la que se envio la fruta (Vid). Las copias anteriores al V23 no lo traen: era la principal. */
  plantaId?: number | null;
  plantaNombre?: string | null;
}

export interface IngresoMateriaPrimaRequest {
  variedadId: number;
  jabas: number;
  kilos: number;
  /** Solo Vid; sin dato = el dia del proceso. */
  fechaCosecha?: string;
  /** Solo Vid; sin dato = la planta principal de la sede. */
  plantaId?: number;
}
