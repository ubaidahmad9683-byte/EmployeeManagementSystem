import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AdminIdentityService } from './admin-identity.service';

describe('AdminIdentityService', () => {
  let identity: AdminIdentityService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    identity = TestBed.inject(AdminIdentityService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends paging, filtering, and sorting to the user API', () => {
    identity.searchUsers({
      page: 2,
      pageSize: 10,
      search: 'ops@example.test',
      role: 'Operations',
      sortBy: 'createdAt',
      sortDirection: 'desc',
    }).subscribe();

    const request = http.expectOne(req =>
      req.url === '/api/v1/admin/users' &&
      req.params.get('page') === '2' &&
      req.params.get('pageSize') === '10' &&
      req.params.get('search') === 'ops@example.test' &&
      req.params.get('role') === 'Operations' &&
      req.params.get('sortBy') === 'createdAt' &&
      req.params.get('sortDirection') === 'desc',
    );
    expect(request.request.method).toBe('GET');
    request.flush({ items: [], page: 2, pageSize: 10, totalCount: 0 });
  });

  it('uses soft deactivation for user delete and a separate activation action', () => {
    identity.setUserActive('user-id', false).subscribe();
    const deactivate = http.expectOne('/api/v1/admin/users/user-id');
    expect(deactivate.request.method).toBe('DELETE');
    deactivate.flush(null);

    identity.setUserActive('user-id', true).subscribe();
    const activate = http.expectOne('/api/v1/admin/users/user-id/activate');
    expect(activate.request.method).toBe('POST');
    activate.flush(null);
  });
});
