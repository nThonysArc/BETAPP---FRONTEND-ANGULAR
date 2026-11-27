import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Planta, PlantaRequest } from '../models/planta.model';

@Injectable({ providedIn: 'root' })
export class PlantaService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/plantas`;

  listar(sedeId: number, incluirInactivas = false): Observable<Planta[]> {
    return this.http.get<Planta[]>(this.baseUrl, { params: { sedeId, incluirInactivas } });
  }

  crear(request: PlantaRequest): Observable<Planta> {
    return this.http.post<Planta>(this.baseUrl, request);
  }

  actualizar(id: number, request: PlantaRequest): Observable<Planta> {
    return this.http.put<Planta>(`${this.baseUrl}/${id}`, request);
  }

  desactivar(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  reactivar(id: number): Observable<Planta> {
    return this.http.post<Planta>(`${this.baseUrl}/${id}/reactivar`, {});
  }
}
