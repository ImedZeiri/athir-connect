import { Injectable, signal, computed, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap, throwError, catchError, map, of, timeout } from 'rxjs';

export type UserRole = 'student' | 'teacher' | 'manager' | 'super_admin';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  avatar: string;
}

export interface LoginResponse {
  access_token: string;
  user: AuthUser;
}

const API         = 'https://athir-api.vercel.app/api';
const STORAGE_KEY = 'athir_user';
const TOKEN_KEY   = 'athir_token';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http   = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly _user = signal<AuthUser | null>(this.loadUser());
  /** Le token permet de reconnaître une session même si athir_user manque. */
  private readonly _hasToken = signal<boolean>(this.loadToken() !== null);

  readonly currentUser = this._user.asReadonly();
  readonly isLoggedIn  = computed(() => this._user() !== null || this._hasToken());
  readonly role        = computed(() => this._user()?.role ?? null);

  login(email: string, password: string): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(`${API}/auth/login`, { email, password }).pipe(
      tap(res => {
        sessionStorage.setItem(TOKEN_KEY, res.access_token);
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(res.user));
        this._hasToken.set(true);
        this._user.set(res.user);
      }),
      catchError((err: HttpErrorResponse) =>
        throwError(() => new Error(err.error?.message ?? 'Erreur de connexion'))
      ),
    );
  }

  logout(): void {
    this._user.set(null);
    this._hasToken.set(false);

    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(STORAGE_KEY);
      sessionStorage.removeItem(TOKEN_KEY);
    }

    this.router.navigate(['/']);
  }

  /**
   * Relit le compte sur le serveur (nom, rôle, statut).
   * Émet true si le rôle a changé. Déconnecte un compte désactivé ou supprimé.
   */
  refreshUser(): Observable<boolean> {
    const token = this.getToken();
    if (!token) {
      if (this._user()) this.logout();
      return of(false);
    }
    return this.http.get<AuthUser>(`${API}/auth/me`).pipe(
      timeout(8000),
      map(({ id, name, email, role, avatar }) => {
        // réponse arrivée après une déconnexion ou un changement de compte
        if (this.getToken() !== token) return false;
        const next: AuthUser = { id, name, email, role, avatar };
        const previous = this._user();
        if (JSON.stringify(previous) !== JSON.stringify(next)) {
          sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
          this._user.set(next);
        }
        return !!previous && previous.role !== role;
      }),
      catchError((err: HttpErrorResponse) => {
        // une panne réseau ne déconnecte pas, seul un refus du serveur le fait
        if (err.status === 401 && this.getToken() === token) this.logout();
        return of(false);
      }),
    );
  }

  getToken(): string | null {
    if (typeof sessionStorage === 'undefined') return null;
    try {
      return sessionStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  }

  private loadToken(): string | null {
    return this.getToken();
  }

  private loadUser(): AuthUser | null {
    if (typeof sessionStorage === 'undefined') return null;

    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;

      const user = JSON.parse(raw) as AuthUser;
      if (!user || typeof user !== 'object' || !user.id || !user.role) return null;
      return user;
    } catch {
      // Un cache utilisateur corrompu ne doit pas empêcher le démarrage de l'app.
      return null;
    }
  }
}