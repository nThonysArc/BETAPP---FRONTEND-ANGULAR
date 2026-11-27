import { UsuarioResumen } from '../models/usuario.model';

/** " - CHINCHA" para titulos y mensajes; vacio si no se conoce la sede (copia sin conexion antigua). */
export function sufijoSede(sede: string | null | undefined): string {
  const nombre = sede?.trim();
  return nombre ? ` - ${nombre.toUpperCase()}` : '';
}

/**
 * Supervisores que trabajan en la sede. Si no se conoce la sede, o la lista guardada en el
 * dispositivo es anterior a las sedes, no se filtra (mejor mostrar de mas que dejar sin opciones).
 */
export function supervisoresDeSede(lista: UsuarioResumen[], sedeId: number | null | undefined): UsuarioResumen[] {
  if (sedeId === null || sedeId === undefined) return lista;
  return lista.filter((u) => u.todasLasSedes === undefined || u.todasLasSedes || u.sedeId === sedeId);
}
