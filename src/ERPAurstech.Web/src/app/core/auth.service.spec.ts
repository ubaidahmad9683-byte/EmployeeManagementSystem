import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let auth: AuthService;
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('requests a password reset without putting the email in the URL', () => {
    auth.requestPasswordReset('person@example.test').subscribe();

    const request = http.expectOne('/api/v1/auth/password-reset/request');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ email: 'person@example.test' });
    request.flush({ message: 'If an active account matches this email, a link will be sent.' });
  });

  it('completes password reset with the emailed one-time token', () => {
    const payload = {
      email: 'person@example.test',
      token: 'encoded-one-time-token',
      newPassword: 'Changed-Password-123!',
    };
    auth.completePasswordReset(payload).subscribe();

    const request = http.expectOne('/api/v1/auth/password-reset/complete');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(payload);
    request.flush(null);
  });

  it('keeps first-time client sessions on the restricted setup token', () => {
    auth.login({ email: 'client@example.test', password: 'Temporary-Password-123!' }).subscribe();

    const request = http.expectOne('/api/v1/client-auth/login');
    expect(request.request.method).toBe('POST');
    request.flush({
      accessToken: null,
      expiresAtUtc: '2026-12-05T00:00:00Z',
      roles: ['Client'],
      requiresPasswordSetup: true,
      setupToken: 'setup-token',
    });

    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.getSetupToken()).toBe('setup-token');
    expect(auth.getPendingClientEmail()).toBe('client@example.test');
  });

  it('uses the verified one-time reset token to set a new client password', () => {
    const verification = {
      flowId: 'reset-flow',
      emailOtp: '012345',
      mobileOtp: '543210',
    };
    auth.verifyClientPasswordResetOtp(verification).subscribe((response) => {
      expect(response.resetToken).toBe('a'.repeat(43));
    });

    const verifyRequest = http.expectOne('/api/v1/client-auth/verify-reset-otp');
    expect(verifyRequest.request.body).toEqual(verification);
    verifyRequest.flush({
      verified: true,
      message: 'Both verification codes are verified.',
      resetToken: 'a'.repeat(43),
    });

    const passwordUpdate = {
      flowId: 'reset-flow',
      resetToken: 'a'.repeat(43),
      newPassword: 'Changed-Password-123!',
      confirmNewPassword: 'Changed-Password-123!',
    };
    auth.resetClientPassword(passwordUpdate).subscribe();

    const resetRequest = http.expectOne('/api/v1/client-auth/reset-password');
    expect(resetRequest.request.body).toEqual(passwordUpdate);
    resetRequest.flush(null);
  });

  it('clears the in-memory session after server logout', () => {
    auth.login({ email: 'person@example.test', password: 'Example-Password-123!' }).subscribe();
    http.expectOne('/api/v1/client-auth/login').flush({
      accessToken: 'test-token',
      expiresAtUtc: '2026-12-05T00:00:00Z',
      roles: ['Admin'],
      requiresPasswordSetup: false,
      setupToken: null,
    });
    expect(auth.isAuthenticated()).toBe(true);

    auth.logoutFromServer().subscribe();
    const request = http.expectOne('/api/v1/auth/logout');
    expect(request.request.method).toBe('POST');
    request.flush(null);

    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.userRoles()).toEqual([]);
  });
});
