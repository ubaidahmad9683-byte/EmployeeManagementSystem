import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from './auth.service';
import { apiErrorInterceptor } from './api-error.interceptor';
import { NotificationService } from './notification.service';

describe('apiErrorInterceptor', () => {
  const notifications = {
    error: vi.fn(),
    warning: vi.fn(),
  };

  let http: HttpClient;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    notifications.error.mockReset();
    notifications.warning.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([apiErrorInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { logout: vi.fn() } },
        { provide: NotificationService, useValue: notifications },
      ],
    });
    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    TestBed.resetTestingModule();
  });

  it('shows duplicate employee conflicts as error toasts', () => {
    const detail = 'Email address already exists in the system.';
    http.post('/api/v1/crm/employees', {}).subscribe({ error: () => undefined });

    httpTesting.expectOne('/api/v1/crm/employees').flush(
      {
        code: 'duplicate_employee_record',
        detail,
        status: 409,
      },
      { status: 409, statusText: 'Conflict' },
    );

    expect(notifications.error).toHaveBeenCalledExactlyOnceWith(detail);
    expect(notifications.warning).not.toHaveBeenCalled();
  });

  it('shows an API error message for service-unavailable responses', () => {
    const message = 'Run the job posting classification migration before using job management.';
    http.get('/api/v1/admin/jobs').subscribe({ error: () => undefined });

    httpTesting.expectOne('/api/v1/admin/jobs').flush(
      { error: message },
      { status: 503, statusText: 'Service Unavailable' },
    );

    expect(notifications.error).toHaveBeenCalledExactlyOnceWith(message);
  });
});
