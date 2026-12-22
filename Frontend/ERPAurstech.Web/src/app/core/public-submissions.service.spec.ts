import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { PublicSubmissionsService } from './public-submissions.service';

describe('PublicSubmissionsService', () => {
  let service: PublicSubmissionsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(PublicSubmissionsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends multipart application updates and permanent deletes to the admin API', () => {
    const applicationId = 'application-id';
    const body = new FormData();
    body.append('FullName', 'Alex Applicant');

    service.updateEmployeeApplication(applicationId, body).subscribe();
    const update = http.expectOne(`/api/v1/admin/public-submissions/employee-applications/${applicationId}`);
    expect(update.request.method).toBe('PUT');
    expect(update.request.body).toBe(body);
    update.flush({});

    service.deleteEmployeeApplication(applicationId).subscribe();
    const remove = http.expectOne(`/api/v1/admin/public-submissions/employee-applications/${applicationId}`);
    expect(remove.request.method).toBe('DELETE');
    remove.flush(null);
  });

  it('downloads candidate identity photos from the protected application document routes', () => {
    const applicationId = 'application-id';
    for (const documentType of ['aadhaar-card-photo', 'pan-card-photo'] as const) {
      service.downloadEmployeeApplicationIdentityCardPhoto(applicationId, documentType).subscribe();

      const download = http.expectOne(
        `/api/v1/admin/public-submissions/employee-applications/${applicationId}/documents/${documentType}`,
      );
      expect(download.request.method).toBe('GET');
      expect(download.request.responseType).toBe('blob');
      download.flush(new Blob(['synthetic document'], { type: 'image/png' }));
    }
  });

  it('sends full manpower enquiry updates and permanent deletes to the admin API', () => {
    const enquiryId = 'enquiry-id';
    const request = {
      companyType: 'Clinic',
      otherCompanyType: null,
      companyName: 'Tata Hospital',
      location: 'Mumbai',
      contactPersonName: 'HR',
      contactPersonPosition: 'HR Head',
      contactNumber: '111111111111',
      email: 'tata@example.com',
      requirementAvailable: false,
      requirements: [],
    };

    service.updateClientEnquiry(enquiryId, request).subscribe();
    const update = http.expectOne(`/api/v1/admin/public-submissions/client-enquiries/${enquiryId}`);
    expect(update.request.method).toBe('PUT');
    expect(update.request.body).toEqual(request);
    update.flush({});

    service.deleteClientEnquiry(enquiryId).subscribe();
    const remove = http.expectOne(`/api/v1/admin/public-submissions/client-enquiries/${enquiryId}`);
    expect(remove.request.method).toBe('DELETE');
    remove.flush(null);
  });
});
