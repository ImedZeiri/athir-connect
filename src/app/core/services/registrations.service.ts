import { Injectable, signal, computed, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { AuthService } from './auth.service';
import { environment } from '../../../environments/environment';

export type RegistrationStatus = 'active' | 'pending' | 'cancelled';
export type RegistrationFilter = 'all' | RegistrationStatus;

export interface Registration {
  id: number;
  name: string;
  email: string;
  phone: string;
  service: string;
  languageLevel: string;
  message: string;
  status: RegistrationStatus;
  createdAt: string;
}

export interface SubmitRegistrationDto {
  name: string;
  email: string;
  phone?: string;
  service: string;
  languageLevel?: string;
  message: string;
}

const API = `${environment.apiUrl}/registrations`;

@Injectable({ providedIn: 'root' })
export class RegistrationsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  private readonly _registrations = signal<Registration[]>([]);
  private _loaded = false;

  readonly registrations = this._registrations.asReadonly();

  readonly counts = computed(() => {
    const list = this._registrations();
    return {
      all: list.length,
      pending: list.filter(r => r.status === 'pending').length,
      active: list.filter(r => r.status === 'active').length,
      cancelled: list.filter(r => r.status === 'cancelled').length,
    };
  });

  load(): void {
    if (this._loaded) return;
    this._loaded = true;
    this.http.get<Registration[]>(API, {
      headers: { Authorization: `Bearer ${this.auth.getToken()}` },
    }).subscribe(list => this._registrations.set(list));
  }

  submit(dto: SubmitRegistrationDto) {
    return this.http.post<Registration>(API, dto);
  }

  updateStatus(id: number, status: RegistrationStatus): void {
    this.http.patch<Registration>(`${API}/${id}/status`, { status }, {
      headers: { Authorization: `Bearer ${this.auth.getToken()}` },
    }).subscribe(updated =>
      this._registrations.update(list => list.map(r => r.id === updated.id ? updated : r))
    );
  }

  countByStatus(status: RegistrationFilter): number {
    const list = this._registrations();
    return status === 'all' ? list.length : list.filter(r => r.status === status).length;
  }
}
