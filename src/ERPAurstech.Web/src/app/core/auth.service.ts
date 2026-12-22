import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { HttpParams } from '@angular/common/http';
import { Observable, finalize, shareReplay, tap } from 'rxjs';
import {
  ClientRegistrationResponse,
  ClientRegistrationStatusResponse,
  ClientApprovalResponse,
  ClientDraftResponse,
  ClientDraftResumeRequest,
  ClientOtpFlowResponse,
  ClientOtpVerificationResponse,
  LoginRequest,
  LoginResponse,
  SetClientPasswordRequest,
  VerifyClientOtpRequest,
  PasswordResetRequestResponse,
  CompletePasswordResetRequest,
  RegisterClientRequest,
  SaveClientDraftRequest,
  UserNotificationResponse,
  RegisterEmployeeRequest,
  EmployeeRegistrationResponse,
} from './auth.models';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly accessTokenStorageKey = 'erp.accessToken';
  private readonly rolesStorageKey = 'erp.roles';
  private readonly setupTokenStorageKey = 'erp.setupToken';
  private readonly pendingClientEmailStorageKey = 'erp.pendingClientEmail';
  private readonly accessToken = signal<string | null>(null);
  private readonly roles = signal<readonly string[]>([]);
  private readonly setupToken = signal<string | null>(null);
  private readonly pendingClientEmail = signal<string | null>(null);
  private refreshRequest: Observable<LoginResponse> | null = null;

  constructor() {
    this.restoreSession();
  }

  readonly isAuthenticated = computed(() => this.accessToken() !== null);
  readonly userRoles = computed(() => this.roles());
  readonly canManageRegistrations = computed(() =>
    this.roles().some((role) => role === 'Admin' || role === 'Super Admin' || role === 'Reviewer'),
  );
  readonly canManageClientAccounts = computed(() =>
    this.roles().some((role) => role === 'Admin' || role === 'Super Admin'),
  );
  readonly canAccessAdminWorkspace = computed(() =>
    this.roles().some((role) =>
      role === 'Super Admin' || role === 'Admin' || role === 'HR' ||
      role === 'Finance' || role === 'Operations' || role === 'Manager',
    ),
  );
  readonly canManageEmployeeCrm = computed(() =>
    this.roles().some((role) => role === 'Admin' || role === 'Super Admin' || role === 'HR'),
  );

  login(request: LoginRequest): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>('/api/v1/client-auth/login', request, { withCredentials: true })
      .pipe(
        tap((response) => {
          if (response.requiresPasswordSetup && response.setupToken) {
            this.accessToken.set(null);
            this.roles.set([]);
            this.setupToken.set(response.setupToken);
            this.pendingClientEmail.set(request.email);
            this.persistSession();
            return;
          }

          if (!response.accessToken) {
            throw new Error('The login response did not contain an access token.');
          }

          this.accessToken.set(response.accessToken);
          this.roles.set(response.roles);
          this.setupToken.set(null);
          this.pendingClientEmail.set(null);
          this.persistSession();
        }),
      );
  }

  refreshAccessToken(): Observable<LoginResponse> {
    if (!this.refreshRequest) {
      this.refreshRequest = this.http
        .post<LoginResponse>('/api/v1/auth/refresh', {}, { withCredentials: true })
        .pipe(
          tap((response) => {
            if (!response.accessToken) {
              throw new Error('The refresh response did not contain an access token.');
            }

            this.accessToken.set(response.accessToken);
            this.roles.set(response.roles);
            this.setupToken.set(null);
            this.pendingClientEmail.set(null);
            this.persistSession();
          }),
          finalize(() => {
            this.refreshRequest = null;
          }),
          shareReplay({ bufferSize: 1, refCount: false }),
        );
    }

    return this.refreshRequest;
  }

  sendClientSetupOtp(): Observable<ClientOtpFlowResponse> {
    return this.http.post<ClientOtpFlowResponse>(
      '/api/v1/client-auth/send-setup-otp',
      {},
    );
  }

  verifyClientSetupOtp(request: VerifyClientOtpRequest): Observable<ClientOtpVerificationResponse> {
    return this.http.post<ClientOtpVerificationResponse>(
      '/api/v1/client-auth/verify-setup-otp',
      request,
    );
  }

  setClientPassword(request: SetClientPasswordRequest): Observable<void> {
    return this.http.post<void>('/api/v1/client-auth/set-password', request);
  }

  startClientPasswordReset(identifier: string): Observable<ClientOtpFlowResponse> {
    return this.http.post<ClientOtpFlowResponse>(
      '/api/v1/client-auth/forgot-password',
      { identifier },
    );
  }

  sendClientPasswordResetOtp(flowId: string): Observable<ClientOtpFlowResponse> {
    return this.http.post<ClientOtpFlowResponse>(
      '/api/v1/client-auth/send-reset-otp',
      { flowId },
    );
  }

  verifyClientPasswordResetOtp(
    request: VerifyClientOtpRequest,
  ): Observable<ClientOtpVerificationResponse> {
    return this.http.post<ClientOtpVerificationResponse>(
      '/api/v1/client-auth/verify-reset-otp',
      request,
    );
  }

  resetClientPassword(request: SetClientPasswordRequest): Observable<void> {
    return this.http.post<void>('/api/v1/client-auth/reset-password', request);
  }

  resendClientPasswordResetOtp(flowId: string): Observable<ClientOtpFlowResponse> {
    return this.http.post<ClientOtpFlowResponse>(
      '/api/v1/client-auth/resend-otp',
      { flowId },
    );
  }

  requestPasswordReset(email: string): Observable<PasswordResetRequestResponse> {
    return this.http.post<PasswordResetRequestResponse>(
      '/api/v1/auth/password-reset/request',
      { email },
    );
  }

  completePasswordReset(request: CompletePasswordResetRequest): Observable<void> {
    return this.http.post<void>(
      '/api/v1/auth/password-reset/complete',
      request,
    );
  }

  registerClient(
    request: RegisterClientRequest,
  ): Observable<ClientRegistrationResponse> {
    return this.http.post<ClientRegistrationResponse>(
      '/api/v1/clients/register',
      request,
    );
  }

  registerClientWithDocuments(
    request: RegisterClientRequest,
    companyDocuments: readonly File[],
    supportingDocuments: readonly File[],
  ): Observable<ClientRegistrationResponse> {
    const body = new FormData();
    body.append('CompanyName', request.companyName);
    body.append('ContactPersonName', request.contactPersonName);
    body.append('MobileNumber', request.mobileNumber);
    body.append('Email', request.email);
    body.append('Password', request.password);
    body.append('CompanyAddress', request.companyAddress);
    body.append('GstNumber', request.gstNumber ?? '');
    body.append('BusinessCategory', request.businessCategory ?? '');
    companyDocuments.forEach((file) => body.append('CompanyDocuments', file, file.name));
    supportingDocuments.forEach((file) => body.append('SupportingDocuments', file, file.name));

    return this.http.post<ClientRegistrationResponse>(
      '/api/v1/clients/register-with-documents',
      body,
    );
  }

  saveClientDraft(
    request: SaveClientDraftRequest,
    companyDocuments: readonly File[],
    supportingDocuments: readonly File[],
  ): Observable<ClientDraftResponse> {
    const body = new FormData();
    body.append('Email', request.email);
    body.append('Password', request.password);
    body.append('CompanyName', request.companyName);
    body.append('ContactPersonName', request.contactPersonName);
    body.append('MobileNumber', request.mobileNumber);
    body.append('CompanyAddress', request.companyAddress);
    body.append('GstNumber', request.gstNumber);
    body.append('BusinessCategory', request.businessCategory);
    companyDocuments.forEach((file) => body.append('CompanyDocuments', file, file.name));
    supportingDocuments.forEach((file) => body.append('SupportingDocuments', file, file.name));

    return this.http.put<ClientDraftResponse>('/api/v1/clients/draft', body);
  }

  resumeClientDraft(request: ClientDraftResumeRequest): Observable<ClientDraftResponse> {
    return this.http.post<ClientDraftResponse>(
      '/api/v1/clients/draft/resume',
      request,
    );
  }

  getClientRegistrationStatus(
    clientCode: string,
    email: string,
  ): Observable<ClientRegistrationStatusResponse> {
    const params = new HttpParams()
      .set('clientCode', clientCode)
      .set('email', email);
    return this.http.get<ClientRegistrationStatusResponse>(
      '/api/v1/clients/registration-status',
      { params },
    );
  }

  resubmitClientApplication(
    clientCode: string,
    email: string,
    password: string,
    details: { contactPersonName: string; mobileNumber: string; companyAddress: string },
    companyDocuments: readonly File[],
    supportingDocuments: readonly File[],
  ): Observable<ClientApprovalResponse> {
    const body = new FormData();
    body.append('ClientCode', clientCode);
    body.append('Email', email);
    body.append('Password', password);
    body.append('ContactPersonName', details.contactPersonName);
    body.append('MobileNumber', details.mobileNumber);
    body.append('CompanyAddress', details.companyAddress);
    companyDocuments.forEach(file => body.append('CompanyDocuments', file, file.name));
    supportingDocuments.forEach(file => body.append('SupportingDocuments', file, file.name));
    return this.http.post<ClientApprovalResponse>(
      '/api/v1/clients/registration-resubmit',
      body,
    );
  }

  getRecentNotifications(take = 5): Observable<UserNotificationResponse[]> {
    return this.http.get<UserNotificationResponse[]>('/api/v1/notifications', {
      params: new HttpParams().set('take', take),
    });
  }

  markNotificationAsRead(notificationId: string): Observable<void> {
    return this.http.post<void>(
      `/api/v1/notifications/${notificationId}/read`,
      {},
    );
  }

  registerEmployee(
    request: RegisterEmployeeRequest,
  ): Observable<EmployeeRegistrationResponse> {
    return this.http.post<EmployeeRegistrationResponse>(
      '/api/v1/employees/register',
      request,
    );
  }

  getAccessToken(): string | null {
    return this.accessToken();
  }

  getSetupToken(): string | null {
    return this.setupToken();
  }

  getPendingClientEmail(): string | null {
    return this.pendingClientEmail();
  }

  logoutFromServer(): Observable<void> {
    return this.http.post<void>(
      '/api/v1/auth/logout',
      {},
      { withCredentials: true },
    ).pipe(
      finalize(() => this.logout()),
    );
  }

  logout(): void {
    this.accessToken.set(null);
    this.roles.set([]);
    this.setupToken.set(null);
    this.pendingClientEmail.set(null);
    this.persistSession();
  }

  private restoreSession(): void {
    try {
      const accessToken = sessionStorage.getItem(this.accessTokenStorageKey);
      const rolesJson = sessionStorage.getItem(this.rolesStorageKey);
      const setupToken = sessionStorage.getItem(this.setupTokenStorageKey);
      const pendingClientEmail = sessionStorage.getItem(this.pendingClientEmailStorageKey);

      if (accessToken && rolesJson) {
        const roles = JSON.parse(rolesJson);
        if (Array.isArray(roles) && roles.every(role => typeof role === 'string')) {
          this.accessToken.set(accessToken);
          this.roles.set(roles);
        }
      }

      if (setupToken) {
        this.setupToken.set(setupToken);
      }
      if (pendingClientEmail) {
        this.pendingClientEmail.set(pendingClientEmail);
      }
    } catch {
      this.clearPersistedSession();
    }
  }

  private persistSession(): void {
    try {
      if (this.accessToken()) {
        sessionStorage.setItem(this.accessTokenStorageKey, this.accessToken()!);
      } else {
        sessionStorage.removeItem(this.accessTokenStorageKey);
      }

      const roles = this.roles();
      if (roles.length) {
        sessionStorage.setItem(this.rolesStorageKey, JSON.stringify(roles));
      } else {
        sessionStorage.removeItem(this.rolesStorageKey);
      }

      if (this.setupToken()) {
        sessionStorage.setItem(this.setupTokenStorageKey, this.setupToken()!);
      } else {
        sessionStorage.removeItem(this.setupTokenStorageKey);
      }

      if (this.pendingClientEmail()) {
        sessionStorage.setItem(
          this.pendingClientEmailStorageKey,
          this.pendingClientEmail()!,
        );
      } else {
        sessionStorage.removeItem(this.pendingClientEmailStorageKey);
      }
    } catch {
      this.clearPersistedSession();
    }
  }

  private clearPersistedSession(): void {
    try {
      sessionStorage.removeItem(this.accessTokenStorageKey);
      sessionStorage.removeItem(this.rolesStorageKey);
      sessionStorage.removeItem(this.setupTokenStorageKey);
      sessionStorage.removeItem(this.pendingClientEmailStorageKey);
    } catch {
      // Session storage is unavailable; in-memory authentication still works.
    }
  }
}
