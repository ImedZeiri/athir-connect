import { Injectable, signal, computed, inject } from '@angular/core';
import { Router } from '@angular/router';

export type UserRole = 'student' | 'teacher' | 'manager';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  password: string;
  role: UserRole;
  avatar: string;
}

const FAKE_USERS: AuthUser[] = [
  { id: 1, name: 'Amira Bensalem',  email: 'amira@athir.tn',   password: 'student123', role: 'student', avatar: 'AB' },
  { id: 6, name: 'Imed Zairi',  email: 'imed@athir.tn',   password: 'student123', role: 'student', avatar: 'AB' },
  { id: 2, name: 'Karim Trabelsi',  email: 'karim@athir.tn',   password: 'student123', role: 'student', avatar: 'KT' },
  { id: 3, name: 'Sonia Mansouri',  email: 'sonia@athir.tn',   password: 'teacher123', role: 'teacher', avatar: 'SM' },
  { id: 4, name: 'Yassine Hamdi',   email: 'yassine@athir.tn', password: 'teacher123', role: 'teacher', avatar: 'YH' },
  { id: 5, name: 'Ibtihel Hmidi',  email: 'ibtihel@athir.tn',   password: 'manager123', role: 'manager', avatar: 'IH' },
];

const STORAGE_KEY = 'athir_user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly router = inject(Router);

  private readonly _user = signal<AuthUser | null>(this.loadFromStorage());

  readonly currentUser = this._user.asReadonly();
  readonly isLoggedIn  = computed(() => this._user() !== null);
  readonly role        = computed(() => this._user()?.role ?? null);

  login(email: string, password: string): boolean {
    const found = FAKE_USERS.find(u => u.email === email && u.password === password);
    if (!found) return false;
    this._user.set({ ...found });
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(found));
    return true;
  }

  logout(): void {
    this._user.set(null);
    sessionStorage.removeItem(STORAGE_KEY);
    this.router.navigate(['/']);
  }

  private loadFromStorage(): AuthUser | null {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  }
}
