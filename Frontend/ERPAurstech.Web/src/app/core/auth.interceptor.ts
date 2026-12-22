import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { AuthService } from './auth.service';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthService);
  const isAuthenticationRequest = [
    '/api/v1/auth/login',
    '/api/v1/auth/refresh',
    '/api/v1/client-auth/login',
  ].includes(request.url);
  if (isAuthenticationRequest) {
    return next(request);
  }

  const isClientSetupRequest = [
    '/api/v1/client-auth/send-setup-otp',
    '/api/v1/client-auth/verify-setup-otp',
    '/api/v1/client-auth/set-password',
  ].includes(request.url);
  const token = isClientSetupRequest
    ? auth.getSetupToken()
    : auth.getAccessToken();
  if (!token || !request.url.startsWith('/api/')) {
    return next(request);
  }

  return next(
    request.clone({
      setHeaders: { Authorization: `Bearer ${token}` },
    }),
  );
};
