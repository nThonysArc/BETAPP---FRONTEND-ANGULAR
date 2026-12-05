import { LayoutAvance } from './planta.model';

/** Un avance de Vid del dia (uno por planta que trabajo): cuantas imagenes se comparten y con que mensaje. */
export interface ReporteVidInfo {
  plantaId: number;
  nombre: string;
  layout: LayoutAvance;
  principal: boolean;
  /** Mensaje al compartir; null = el mensaje por defecto. */
  mensajePlantilla: string | null;
  /** Numero de la ultima hora en que esta planta produjo (para "1ra hora", "2da hora"...); null = aun ninguna. */
  ultimaHora: number | null;
}
