import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const managerGuard: CanActivateFn = () => {
  const role = inject(AuthService).role();
  return role === 'manager' || role === 'super_admin' || inject(Router).createUrlTree(['/dashboard']);
};
