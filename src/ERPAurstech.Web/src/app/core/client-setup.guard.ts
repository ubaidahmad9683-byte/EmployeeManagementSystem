import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

export const clientSetupGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return !!auth.getSetupToken() && !!auth.getPendingClientEmail()
    ? true
    : router.createUrlTree(['/login']);
};
