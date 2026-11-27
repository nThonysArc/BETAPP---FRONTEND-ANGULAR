import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Sede } from '../models/sede.model';

@Injectable({ providedIn: 'root' })
export class SedeService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/sedes`;

  /** Solo las sedes a las que el usuario tiene acceso. */
  listar(incluirInactivas = false): Observable<Sede[]> {
    return this.http.get<Sede[]>(this.baseUrl, { params: { incluirInactivas } });
  }

  crear(nombre: string): Observable<Sede> {
    return this.http.post<Sede>(this.baseUrl, { nombre });
  }

  actualizar(id: number, nombre: string): Observable<Sede> {
    return this.http.put<Sede>(`${this.baseUrl}/${id}`, { nombre });
  }

  desactivar(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  reactivar(id: number): Observable<Sede> {
    return this.http.post<Sede>(`${this.baseUrl}/${id}/reactivar`, {});
  }
}
