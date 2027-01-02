import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { tap } from 'rxjs';
import { API_BASE } from './api.config';

export type AccountRole = 'student' | 'teacher' | 'manager' | 'founder';
export type AccountFilter = 'all' | 'student' | 'teacher';

export interface Author { id: number; name: string; }

export interface Account {
  id: number;
  name: string;
  avatar: string;
  email: string;
  phone: string | null;
  role: AccountRole;
  isActive: boolean;
  createdAt: string;
  classId: number | null;
  classIds?: number[];
  /** Renvoyés par le serveur au founder uniquement. */
  createdBy?: Author | null;
  updatedBy?: Author | null;
  updatedAt?: string | null;
}

export type ScheduleMode = 'weekly' | 'daily' | 'evening' | 'weekend' | 'periodic';
/** day : 1 = lundi … 7 = dimanche ; 0 = récurrence en jours */
export interface Slot { day: number; start: string; end: string; }
export interface Schedule {
  mode: ScheduleMode;
  slots: Slot[];
  unit?: 'day' | 'week';
  interval?: number;
  startDate?: string;
  endDate?: string;
  exceptions?: string[];
}
export interface SchoolClass {
  id: number;
  name: string;
  level: string;
  capacity: number;
  active: boolean;
  schedule: Schedule;
  createdAt: string;
  /** Renvoyés par le serveur au founder uniquement. */
  createdBy?: Author | null;
  updatedBy?: Author | null;
  updatedAt?: string | null;
}
export type ClassPayload = Omit<SchoolClass, 'id' | 'createdAt' | 'createdBy' | 'updatedBy' | 'updatedAt'> & { memberIds?: number[] };

const API = `${API_BASE}/users`;
const CLASSES_API = `${API_BASE}/classes`;

@Injectable({ providedIn: 'root' })
export class AccountsService {
  private readonly http = inject(HttpClient);
  private readonly _accounts = signal<Account[]>([]);
  readonly accounts = this._accounts.asReadonly();
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  private readonly _classes = signal<SchoolClass[]>([]);
  readonly classes = this._classes.asReadonly();

  loadClasses() {
    return this.http.get<SchoolClass[]>(CLASSES_API).pipe(
      tap({
        next: (list) => this._classes.set(list),
        error: (e) => this.error.set(e.error?.message ?? 'Erreur de chargement des classes'),
      }),
    );
  }

  saveClass(id: number | null, dto: ClassPayload) {
    const request = id === null
      ? this.http.post<SchoolClass>(CLASSES_API, dto)
      : this.http.put<SchoolClass>(`${CLASSES_API}/${id}`, dto);
    return request.pipe(
      tap((saved) => {
        this._classes.update((list) => [...list.filter((c) => c.id !== saved.id), saved]);
        const ids = dto.memberIds;
        if (ids) {
          this._accounts.update((list) => list.map((a) =>
            ids.includes(a.id) ? { ...a, classId: saved.id } : a.classId === saved.id ? { ...a, classId: null } : a));
        }
      }),
    );
  }

  removeClass(id: number) {
    return this.http.delete<{ message: string }>(`${CLASSES_API}/${id}`).pipe(
      tap(() => {
        this._classes.update((list) => list.filter((c) => c.id !== id));
        this._accounts.update((list) => list.map((a) => (a.classId === id ? { ...a, classId: null } : a)));
      }),
    );
  }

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

  create(dto: { name: string; email: string; password: string; role: string; phone?: string; classId?: number | null }) {
    return this.http.post<Account>(API, dto).pipe(
      tap((u) => this._accounts.update((list) => [u, ...list])),
    );
  }

  update(id: number, dto: { name?: string; email?: string; role?: string; phone?: string; classId?: number | null }) {
    return this.http.patch<Account>(`${API}/${id}`, dto).pipe(
      tap((u) => this._accounts.update((list) => list.map((a) => (a.id === u.id ? u : a)))),
    );
  }

  ensureStudent(dto: { name: string; email: string; phone?: string; classId?: number }) {
    return this.http.post<{ account: Account; created: boolean; password: string | null }>(`${API}/ensure-student`, dto).pipe(
      tap(({ account }) => this._accounts.update((list) => [account, ...list.filter((a) => a.id !== account.id)])),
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
