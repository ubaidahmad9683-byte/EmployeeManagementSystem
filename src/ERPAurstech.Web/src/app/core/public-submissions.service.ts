import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ClientEnquiryRequest } from './client-enquiry.models';
import { PublicClientEnquiry, PublicEmployeeApplication, PublicSubmissionPage } from './public-submissions.models';

@Injectable({ providedIn: 'root' })
export class PublicSubmissionsService {
  private readonly http = inject(HttpClient);

  getClientEnquiries(
    page: number,
    pageSize: number,
    search = '',
    requirementAvailable: boolean | null = null,
    location = '',
  ): Observable<PublicSubmissionPage<PublicClientEnquiry>> {
    const params: Record<string, string | number | boolean> = { page, pageSize };
    if (search.trim()) params['search'] = search.trim();
    if (requirementAvailable !== null) params['requirementAvailable'] = requirementAvailable;
    if (location.trim()) params['location'] = location.trim();
    return this.http.get<PublicSubmissionPage<PublicClientEnquiry>>(
      '/api/v1/admin/public-submissions/client-enquiries',
      { params },
    );
  }

  getClientEnquiryLocations(): Observable<string[]> {
    return this.http.get<string[]>('/api/v1/admin/public-submissions/client-enquiries/locations');
  }

  updateClientEnquiry(
    enquiryId: string,
    request: ClientEnquiryRequest,
  ): Observable<PublicClientEnquiry> {
    return this.http.put<PublicClientEnquiry>(
      `/api/v1/admin/public-submissions/client-enquiries/${encodeURIComponent(enquiryId)}`,
      request,
    );
  }

  deleteClientEnquiry(enquiryId: string): Observable<void> {
    return this.http.delete<void>(
      `/api/v1/admin/public-submissions/client-enquiries/${encodeURIComponent(enquiryId)}`,
    );
  }

  downloadClientEnquiryIdentityDocument(
    enquiryId: string,
    documentType: 'aadhaar-card-photo' | 'pan-card-photo',
  ): Observable<Blob> {
    return this.http.get(
      `/api/v1/admin/public-submissions/client-enquiries/${encodeURIComponent(enquiryId)}/documents/${documentType}`,
      { responseType: 'blob' },
    );
  }

  getEmployeeApplications(
    page: number,
    pageSize: number,
    search = '',
    experienceType = '',
  ): Observable<PublicSubmissionPage<PublicEmployeeApplication>> {
    const params: Record<string, string | number> = { page, pageSize };
    if (search.trim()) params['search'] = search.trim();
    if (experienceType) params['experienceType'] = experienceType;
    return this.http.get<PublicSubmissionPage<PublicEmployeeApplication>>(
      '/api/v1/admin/public-submissions/employee-applications',
      { params },
    );
  }

  downloadEmployeeApplicationResume(applicationId: string): Observable<Blob> {
    return this.http.get(
      `/api/v1/admin/public-submissions/employee-applications/${encodeURIComponent(applicationId)}/resume`,
      { responseType: 'blob' },
    );
  }

  downloadEmployeeApplicationIdentityCardPhoto(
    applicationId: string,
    documentType: 'aadhaar-card-photo' | 'pan-card-photo',
  ): Observable<Blob> {
    return this.http.get(
      `/api/v1/admin/public-submissions/employee-applications/${encodeURIComponent(applicationId)}/documents/${documentType}`,
      { responseType: 'blob' },
    );
  }

  updateEmployeeApplication(
    applicationId: string,
    body: FormData,
  ): Observable<PublicEmployeeApplication> {
    return this.http.put<PublicEmployeeApplication>(
      `/api/v1/admin/public-submissions/employee-applications/${encodeURIComponent(applicationId)}`,
      body,
    );
  }

  deleteEmployeeApplication(applicationId: string): Observable<void> {
    return this.http.delete<void>(
      `/api/v1/admin/public-submissions/employee-applications/${encodeURIComponent(applicationId)}`,
    );
  }
}
