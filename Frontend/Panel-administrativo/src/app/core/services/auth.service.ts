import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, finalize, shareReplay, take, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import type { User } from '../models/user';

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: User;
}

/**
 * Sesión del panel.
 *
 * El access token se conserva únicamente en memoria (no en localStorage/sessionStorage)
 * para reducir el impacto de un XSS. El refresh token viaja en una cookie HttpOnly,
 * Secure y SameSite=Strict emitida por el backend, fuera del alcance de JavaScript.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);

  private accessToken: string | null = null;
  private refreshRequest$: Observable<LoginResponse> | null = null;
  private bootstrapPromise: Promise<void> | null = null;

  private userSignal = signal<User | null>(null);
  private authenticatedSignal = signal(false);

  readonly user = this.userSignal.asReadonly();
  readonly isAuthenticatedSignal = this.authenticatedSignal.asReadonly();
  readonly permissions = computed(() => this.userSignal()?.permissions ?? []);

  /** True solo si hay un access token en memoria, no caducado, y un usuario verificado. */
  isAuthenticated(): boolean {
    return this.userSignal() !== null && this.hasUsableAccessToken();
  }

  hasPermission(permission: string): boolean {
    return this.permissions().includes(permission);
  }

  getToken(): string | null {
    return this.hasUsableAccessToken() ? this.accessToken : null;
  }

  /** Compatibilidad: el refresh token ya no se expone a JavaScript. */
  getRefreshToken(): string | null {
    return null;
  }

  /** Almacena únicamente el access token en memoria. */
  setTokens(accessToken: string, _refreshToken?: string): void {
    this.accessToken = accessToken || null;
  }

  /** Establece la sesión tras un login/refresh exitoso sin persistir secretos en el navegador. */
  establishSession(response: LoginResponse): void {
    this.accessToken = response.accessToken || null;
    if (response.user) {
      this.userSignal.set(response.user);
    }
    this.authenticatedSignal.set(true);
  }

  setUser(user: User): void {
    this.userSignal.set(user);
    this.authenticatedSignal.set(true);
  }

  clearTokens(): void {
    this.accessToken = null;
  }

  /** Limpia todo el estado de sesión en memoria. */
  clearSession(): void {
    this.clearTokens();
    this.userSignal.set(null);
    this.authenticatedSignal.set(false);
    this.bootstrapPromise = null;
  }

  login(email: string, password: string) {
    return this.http.post<LoginResponse>(
      `${environment.apiUrl}/auth/login`,
      { email, password },
      { withCredentials: true }
    );
  }

  /**
   * Renueva el access token con la cookie HttpOnly. Varias peticiones que reciben 401
   * a la vez comparten la misma llamada gracias a shareReplay.
   */
  refreshToken(): Observable<LoginResponse> {
    if (!this.refreshRequest$) {
      this.refreshRequest$ = this.http
        .post<LoginResponse>(
          `${environment.apiUrl}/auth/refresh-token`,
          {},
          { withCredentials: true }
        )
        .pipe(
          tap((res) => this.establishSession(res)),
          finalize(() => {
            this.refreshRequest$ = null;
          }),
          shareReplay({ bufferSize: 1, refCount: false })
        );
    }
    return this.refreshRequest$;
  }

  logout() {
    return this.http.post<void>(
      `${environment.apiUrl}/auth/logout`,
      {},
      { withCredentials: true }
    );
  }

  logoutAll() {
    return this.http.post<void>(
      `${environment.apiUrl}/auth/logout-all`,
      {},
      { withCredentials: true }
    );
  }

  me() {
    return this.http.get<User>(`${environment.apiUrl}/auth/me`, { withCredentials: true });
  }

  /**
   * Inicializa/restaura la sesión consultando al servidor.
   * - Si hay access token válido en memoria, valida con /auth/me.
   * - Si no, intenta renovar mediante la cookie HttpOnly y luego valida con /auth/me.
   */
  loadUser(): Promise<void> {
    if (this.bootstrapPromise) return this.bootstrapPromise;

    this.bootstrapPromise = new Promise<void>((resolve) => {
      const finish = () => {
        this.bootstrapPromise = null;
        resolve();
      };

      const fetchMe = () => {
        this.me()
          .pipe(take(1))
          .subscribe({
            next: (user) => {
              this.userSignal.set(user);
              this.authenticatedSignal.set(true);
              finish();
            },
            error: () => {
              this.clearSession();
              finish();
            },
          });
      };

      if (this.hasUsableAccessToken()) {
        fetchMe();
        return;
      }

      this.refreshToken()
        .pipe(take(1))
        .subscribe({
          next: () => fetchMe(),
          error: () => {
            this.clearSession();
            finish();
          },
        });
    });

    return this.bootstrapPromise;
  }

  /** Espera a que la sesión esté verificada antes de activar rutas protegidas. */
  async ensureAuthenticated(): Promise<boolean> {
    if (this.isAuthenticated()) return true;
    await this.loadUser();
    return this.isAuthenticated();
  }

  /** Espera a que los permisos estén cargados desde el servidor. */
  async ensureUserLoaded(): Promise<void> {
    if (this.userSignal()) return;
    await this.loadUser();
  }

  private hasUsableAccessToken(): boolean {
    if (!this.accessToken) return false;
    return !this.isTokenExpired(this.accessToken);
  }

  /** Decodifica `exp` sin confiar en la firma; el backend sigue validando el JWT. */
  private isTokenExpired(token: string): boolean {
    try {
      const payload = token.split('.')[1];
      if (!payload) return true;
      const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
      const json = JSON.parse(atob(padded)) as { exp?: unknown };
      if (typeof json.exp !== 'number') return true;
      return json.exp * 1000 <= Date.now() + 5_000;
    } catch {
      return true;
    }
  }
}
