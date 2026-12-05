/** Formato del avance de una planta (catalogo cerrado). COMBINADO = un solo reporte con todas las plantas (V22). */
export type LayoutAvance = 'INGRESOS_STOCK' | 'META_PROCESO' | 'COMBINADO';

export const NOMBRES_LAYOUT: Record<LayoutAvance, string> = {
  INGRESOS_STOCK: 'Con ingresos y stock',
  META_PROCESO: 'Con meta de proceso',
  COMBINADO: 'Combinado (todas las plantas en un reporte)'
};

export interface Planta {
  id: number;
  sedeId: number;
  nombre: string;
  orden: number;
  activa: boolean;
  principal: boolean;
  /** Las copias guardadas antes del V23 no lo traen: se asume "ingresos y stock". */
  layout?: LayoutAvance;
  /** Mensaje al compartir el avance de esta planta; vacio = el mensaje por defecto. */
  mensajePlantilla?: string | null;
}

export interface PlantaRequest {
  sedeId: number;
  nombre: string;
  orden: number;
  /** Sin dato: al crear, el que corresponda; al editar, no cambia. */
  layout?: LayoutAvance;
  mensajePlantilla?: string | null;
}
