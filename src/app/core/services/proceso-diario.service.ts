import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ProcesoDiario, ProcesoDiarioRequest, Arrastre } from '../models/proceso-diario.model';

@Injectable({ providedIn: 'root' })
export class ProcesoDiarioService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/procesos`;

  listarPorCampana(campanaId: number): Observable<ProcesoDiario[]> {
    return this.http.get<ProcesoDiario[]>(this.baseUrl, { params: { campanaId } });
  }

  obtener(id: number): Observable<ProcesoDiario> {
    return this.http.get<ProcesoDiario>(`${this.baseUrl}/${id}`);
  }

  buscarPorCampanaYFecha(campanaId: number, fecha: string): Observable<ProcesoDiario> {
    return this.http.get<ProcesoDiario>(`${this.baseUrl}/buscar`, { params: { campanaId, fecha } });
  }

  crear(request: ProcesoDiarioRequest): Observable<ProcesoDiario> {
    return this.http.post<ProcesoDiario>(this.baseUrl, request);
  }

  /** Jabas de dias previos de la campana (ingresadas y procesadas); lo usa el reporte de Vid, tambien sin conexion. */
  arrastre(id: number): Observable<Arrastre> {
    return this.http.get<Arrastre>(`${this.baseUrl}/${id}/arrastre`);
  }

  /** Guarda la proyeccion de jabas del dia de una planta (Vid; sin planta, la principal); null la borra. */
  actualizarProyeccion(id: number, jabas: number | null, plantaId?: number): Observable<ProcesoDiario> {
    return this.http.put<ProcesoDiario>(`${this.baseUrl}/${id}/proyeccion`,
      plantaId != null ? { jabas, plantaId } : { jabas });
  }

  /** Interruptor "descontar avance de Congelado del stock de Fresco" (Vid). */
  actualizarDescuentoPlantas(id: number, activo: boolean): Observable<ProcesoDiario> {
    return this.http.put<ProcesoDiario>(`${this.baseUrl}/${id}/descontar-otras-plantas`, { activo });
  }

  /** Guarda el stock que quedo de un dia previo (Vid); jabas null lo borra. fecha null = el dia anterior al proceso. */
  actualizarStockAnterior(id: number, jabas: number | null, fecha: string | null): Observable<ProcesoDiario> {
    return this.http.put<ProcesoDiario>(`${this.baseUrl}/${id}/stock-anterior`, { jabas, fecha });
  }

  cerrar(id: number): Observable<ProcesoDiario> {
    return this.http.post<ProcesoDiario>(`${this.baseUrl}/${id}/cerrar`, {});
  }

  reabrir(id: number): Observable<ProcesoDiario> {
    return this.http.post<ProcesoDiario>(`${this.baseUrl}/${id}/reabrir`, {});
  }
}
