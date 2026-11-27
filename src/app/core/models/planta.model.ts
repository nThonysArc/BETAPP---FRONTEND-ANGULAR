export interface Planta {
  id: number;
  sedeId: number;
  nombre: string;
  orden: number;
  activa: boolean;
  principal: boolean;
}

export interface PlantaRequest {
  sedeId: number;
  nombre: string;
  orden: number;
}
