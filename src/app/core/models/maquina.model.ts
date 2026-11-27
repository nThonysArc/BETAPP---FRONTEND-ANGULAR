export interface Maquina {
  id: number;
  campanaId: number;
  nombre: string;
  supervisorId: number | null;
  supervisorNombre: string | null;
  orden: number;
  activo: boolean;
  plantaId?: number;
  plantaNombre?: string;
  plantaOrden?: number;
  plantaPrincipal?: boolean;
}

export interface MaquinaRequest {
  campanaId: number;
  nombre: string;
  supervisorId?: number | null;
  orden?: number;
  /** null = al crear, la planta principal; al editar, se conserva. */
  plantaId?: number | null;
}
