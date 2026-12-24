import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = async () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  // Espera la verificación con /auth/me (y, si aplica, la renovación con la cookie HttpOnly)
  // antes de activar cualquier ruta protegida.
  if (await authService.ensureAuthenticated()) {
    return true;
  }

  return router.parseUrl('/auth/login');
};
