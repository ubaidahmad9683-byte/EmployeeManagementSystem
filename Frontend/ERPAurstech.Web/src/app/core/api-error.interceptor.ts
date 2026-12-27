import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from './auth.service';
import { NotificationService } from './notification.service';
import { MatDialog } from '@angular/material/dialog';
import { SessionExpiredDialogComponent } from './session-expired-dialog.component';
import { SUPPRESS_API_ERROR_NOTIFICATION } from './api-error-context';

export const apiErrorInterceptor: HttpInterceptorFn = (request, next) => {
  const notifications = inject(NotificationService);
  const auth = inject(AuthService);
  const dialog = inject(MatDialog);

  const showSessionExpired = () => {
    if (dialog.openDialogs.some(openDialog =>
      openDialog.componentInstance instanceof SessionExpiredDialogComponent)) {
      return;
    }
    dialog.open(SessionExpiredDialogComponent, {
      autoFocus: false,
      disableClose: true,
      panelClass: 'session-expired-panel',
      width: 'min(760px, calc(100vw - 32px))',
      maxWidth: 'calc(100vw - 32px)',
    });
  };

  return next(request).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse) {
        const isRefreshRequest = request.url.endsWith('/auth/refresh');
        const isLoginRequest =
          request.url.endsWith('/auth/login') ||
          request.url.endsWith('/client-auth/login');
        if (error.status === 401 && isRefreshRequest) {
          return throwError(() => error);
        }

        if (error.status === 401 &&
            request.headers.has('Authorization') &&
            !isLoginRequest) {
          return auth.refreshAccessToken().pipe(
            switchMap((response) => {
              if (!response.accessToken) {
                throw new Error('The refresh response did not contain an access token.');
              }

              return next(request.clone({
                setHeaders: { Authorization: `Bearer ${response.accessToken}` },
              }));
            }),
            catchError((refreshError: unknown) => {
              auth.logout();
              showSessionExpired();
              return throwError(() => refreshError);
            }),
          );
        }

        if (error.status === 401) {
          auth.logout();
          if (!isLoginRequest) {
            showSessionExpired();
          }
        }

        const problemDetails = error.error as { code?: unknown; detail?: unknown; error?: unknown } | null;
        const isDuplicateEmployeeRecord =
          problemDetails?.code === 'duplicate_employee_record';
        const apiMessage = [problemDetails?.detail, problemDetails?.error]
          .find((value): value is string => typeof value === 'string' && value.trim().length > 0)
          ?.trim() ?? '';
        const message =
          error.status === 0
            ? 'The service is unreachable. Check your connection and try again.'
            : error.status === 400
              ? 'Some information is invalid. Review the form and try again.'
              : error.status === 401
                ? isLoginRequest
                  ? 'The email or password is not correct.'
                  : 'Your session is invalid or has expired. Sign in again.'
                : error.status === 403
                  ? 'You do not have permission to perform this action.'
                  : error.status === 404
                    ? 'The requested service was not found.'
                    : error.status === 409
                      ? apiMessage || 'This request conflicts with the current registration status.'
                      : error.status === 410
                        ? apiMessage || 'The verification flow expired. Start again.'
                      : error.status === 422
                        ? 'The request could not be processed.'
                        : error.status === 429
                          ? 'Too many requests. Please wait and try again.'
                          : error.status === 503
                            ? apiMessage || 'The service is temporarily unavailable. Please try again later.'
                          : 'Something went wrong. Please try again later.';

        if (!request.context.get(SUPPRESS_API_ERROR_NOTIFICATION)) {
          if (isDuplicateEmployeeRecord) {
            notifications.error(message);
          } else if ([400, 409, 422, 429].includes(error.status)) {
            notifications.warning(message);
          } else {
            notifications.error(message);
          }
        }
      }

      return throwError(() => error);
    }),
  );
};
