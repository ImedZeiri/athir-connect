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
  // Le token permet de reconnaître la session dès le premier rendu après reload,
  // même si le cache utilisateur est absent ou doit être resynchronisé.
  private readonly _hasToken = signal<boolean>(this.loadToken() !== null);

  readonly currentUser = this._user.asReadonly();
  readonly isLoggedIn  = computed(() => this._user() !== null || this._hasToken());
  readonly role        = computed(() => this._user()?.role ?? null);

  constructor() {
    this.listenToOtherWindows();
  }

  login(email: string, password: string): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(`${API}/auth/login`, { email, password }).pipe(
      tap(res => {
        localStorage.setItem(TOKEN_KEY, res.access_token);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(res.user));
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
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(TOKEN_KEY);
    }
    this.clearLegacySession();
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
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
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
    if (typeof localStorage === 'undefined') return null;
    try {
      // Le fallback permet aux utilisateurs déjà connectés avant la mise à jour
      // de rester connectés et de migrer naturellement vers localStorage.
      const token = localStorage.getItem(TOKEN_KEY);
      if (token) return token;
      if (typeof sessionStorage !== 'undefined') {
        const legacyToken = sessionStorage.getItem(TOKEN_KEY);
        if (legacyToken) localStorage.setItem(TOKEN_KEY, legacyToken);
        return legacyToken;
      }
      return null;
    } catch {
      return null;
    }
  }

  /** Répercute une connexion ou une déconnexion faite dans une autre fenêtre. */
  private listenToOtherWindows(): void {
    if (typeof window === 'undefined') return;

    window.addEventListener('storage', (e) => {
      if (e.key !== null && e.key !== TOKEN_KEY && e.key !== STORAGE_KEY) return;

      const loggedOut = localStorage.getItem(TOKEN_KEY) === null;
      // évite qu'un ancien token de sessionStorage reconnecte cette fenêtre
      if (loggedOut) this.clearLegacySession();

      const wasLoggedIn = this.isLoggedIn();
      this._hasToken.set(!loggedOut);
      this._user.set(loggedOut ? null : this.loadUser());

      if (loggedOut && wasLoggedIn) void this.router.navigate(['/']);
    });
  }

  /** Nettoie les sessions stockées par la version précédente. */
  private clearLegacySession(): void {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
  }

  private loadToken(): string | null {
    return this.getToken();
  }

  private loadUser(): AuthUser | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
        ?? (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(STORAGE_KEY) : null);
      if (!raw) return null;
      const user = JSON.parse(raw) as AuthUser;
      if (!user || typeof user.id !== 'number' || typeof user.role !== 'string') return null;
      localStorage.setItem(STORAGE_KEY, raw);
      return user;
    } catch {
      return null;
    }
  }
}