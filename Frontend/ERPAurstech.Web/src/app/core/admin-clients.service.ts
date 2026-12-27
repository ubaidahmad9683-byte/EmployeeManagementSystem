import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import {
  AdminClient,
  AdminClientDocumentUploads,
  AdminClientHistory,
  AdminClientRequest,
  CreateAdminClientResponse,
} from './admin-clients.models';

@Injectable({ providedIn: 'root' })
export class AdminClientsService {
  private readonly http = inject(HttpClient);

  search(search = ''): Observable<AdminClient[]> {
    const params = search
      ? new HttpParams().set('search', search)
      : new HttpParams();
    return this.http.get<AdminClient[]>(
      '/api/v1/admin/client-management',
      { params },
    );
  }

  get(clientId: string): Observable<AdminClient> {
    return this.http.get<AdminClient>(
      `/api/v1/admin/client-management/${clientId}`,
    );
  }

  create(
    request: AdminClientRequest,
    documents: AdminClientDocumentUploads,
  ): Observable<CreateAdminClientResponse> {
    const body = new FormData();
    body.append('CompanyName', request.companyName);
    body.append('ContactPersonName', request.contactPersonName);
    body.append('MobileNumber', request.mobileNumber);
    body.append('Email', request.email);
    body.append('CompanyAddress', request.companyAddress);
    body.append('PresentAddress', request.presentAddress);
    body.append('CountryId', request.countryId);
    body.append('StateId', request.stateId);
    body.append('DistrictId', request.districtId);
    body.append('GstNumber', request.gstNumber ?? '');
    body.append('BusinessCategory', request.businessCategory ?? '');
    if (documents.panCard) body.append('panCard', documents.panCard, documents.panCard.name);
    if (documents.aadhaarCard) body.append('aadhaarCard', documents.aadhaarCard, documents.aadhaarCard.name);
    documents.otherDocuments.forEach(file => body.append('otherDocuments', file, file.name));
    return this.http.post<CreateAdminClientResponse>(
      '/api/v1/admin/client-management',
      body,
    );
  }

  update(clientId: string, request: Partial<AdminClient>): Observable<AdminClient> {
    return this.http.put<AdminClient>(
      `/api/v1/admin/client-management/${clientId}`,
      request,
    );
  }

  delete(clientId: string): Observable<void> {
    return this.http.delete<void>(`/api/v1/admin/client-management/${clientId}`);
  }

  activate(clientId: string): Observable<AdminClient> {
    return this.http.post<AdminClient>(
      `/api/v1/admin/client-management/${clientId}/activate`,
      {},
    );
  }

  deactivate(clientId: string): Observable<AdminClient> {
    return this.http.post<AdminClient>(
      `/api/v1/admin/client-management/${clientId}/deactivate`,
      {},
    );
  }

  getHistory(clientId: string): Observable<AdminClientHistory[]> {
    return this.http.get<AdminClientHistory[]>(
      `/api/v1/admin/client-management/${clientId}/history`,
    );
  }

  downloadDocument(clientId: string, attachmentId: string): string {
    return `/api/v1/admin/clients/${clientId}/documents/${attachmentId}`;
  }
}
