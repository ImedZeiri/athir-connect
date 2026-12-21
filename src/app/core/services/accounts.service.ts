import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { tap } from 'rxjs';

export type AccountRole = 'student' | 'teacher' | 'manager';
export type AccountFilter = 'all' | 'student' | 'teacher';

export interface Account {
  id: number;
  name: string;
  avatar: string;
  email: string;
  role: AccountRole;
  isActive: boolean;
  createdAt: string;
}

const API = 'http://localhost:3000/api/users';

@Injectable({ providedIn: 'root' })
export class AccountsService {
  private readonly http = inject(HttpClient);
  private readonly _accounts = signal<Account[]>([]);
  readonly accounts = this._accounts.asReadonly();
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  load() {
    this.loading.set(true);
    this.error.set(null);
    return this.http.get<Account[]>(API).pipe(
      tap({
        next: (list) => { this._accounts.set(list); this.loading.set(false); },
        error: (e) => { this.error.set(e.error?.message ?? 'Erreur de chargement'); this.loading.set(false); },
      }),
    );
  }

  create(dto: { name: string; email: string; password: string; role: string }) {
    return this.http.post<Account>(API, dto).pipe(
      tap((u) => this._accounts.update((list) => [u, ...list])),
    );
  }

  update(id: number, dto: { name?: string; email?: string; role?: string }) {
    return this.http.patch<Account>(`${API}/${id}`, dto).pipe(
      tap((u) => this._accounts.update((list) => list.map((a) => (a.id === u.id ? u : a)))),
    );
  }

  updatePassword(id: number, password: string) {
    return this.http.patch<{ message: string }>(`${API}/${id}/password`, { password });
  }

  toggleActive(id: number) {
    return this.http.patch<Account>(`${API}/${id}/toggle`, {}).pipe(
      tap((u) => this._accounts.update((list) => list.map((a) => (a.id === u.id ? u : a)))),
    );
  }

  remove(id: number) {
    return this.http.delete<{ message: string }>(`${API}/${id}`).pipe(
      tap(() => this._accounts.update((list) => list.filter((a) => a.id !== id))),
    );
  }
}
