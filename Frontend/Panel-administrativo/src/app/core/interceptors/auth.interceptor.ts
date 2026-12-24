import { inject } from '@angular/core';
import { HttpInterceptorFn, HttpErrorResponse, HttpRequest, HttpHandlerFn } from '@angular/common/http';
import { Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { catchError, switchMap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';

const REFRESH_EXCLUDED_PATHS = ['/auth/login', '/auth/refresh-token', '/auth/forgot-password', '/auth/reset-password'];

function isApiRequest(url: string): boolean {
  return url.startsWith(environment.apiUrl);
}

function isRefreshExcluded(url: string): boolean {
  return REFRESH_EXCLUDED_PATHS.some((path) => url.includes(path));
}

export const authInterceptor: HttpInterceptorFn = (req: HttpRequest<unknown>, next: HttpHandlerFn) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const token = authService.getToken();

  // Las cookies HttpOnly de refresh solo se envían a la API con credenciales.
  let authReq = isApiRequest(req.url) ? req.clone({ withCredentials: true }) : req;
  if (token) {
    authReq = authReq.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  }

  return next(authReq).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status === 401 && !isRefreshExcluded(req.url)) {
        // refreshToken() comparte una única petición entre todos los 401 concurrentes.
        return authService.refreshToken().pipe(
          switchMap((res) => {
            const retryReq = authReq.clone({
              setHeaders: { Authorization: `Bearer ${res.accessToken}` },
              withCredentials: true,
            });
            return next(retryReq);
          }),
          catchError((refreshError) => {
            authService.clearSession();
            if (!router.url.startsWith('/auth/login')) {
              router.navigate(['/auth/login']);
            }
            return throwError(() => refreshError);
          })
        );
      }
      return throwError(() => error);
    })
  );
};
