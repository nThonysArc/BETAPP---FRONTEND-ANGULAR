import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ObservacionRapida, ObservacionRapidaRequest } from '../models/observacion-rapida.model';

@Injectable({ providedIn: 'root' })
export class ObservacionRapidaService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/observaciones-rapidas`;

  listar(productoId: number): Observable<ObservacionRapida[]> {
    return this.http.get<ObservacionRapida[]>(this.baseUrl, { params: { productoId } });
  }

  crear(request: ObservacionRapidaRequest): Observable<ObservacionRapida> {
    return this.http.post<ObservacionRapida>(this.baseUrl, request);
  }

  actualizar(id: number, request: ObservacionRapidaRequest): Observable<ObservacionRapida> {
    return this.http.put<ObservacionRapida>(`${this.baseUrl}/${id}`, request);
  }

  eliminar(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}
