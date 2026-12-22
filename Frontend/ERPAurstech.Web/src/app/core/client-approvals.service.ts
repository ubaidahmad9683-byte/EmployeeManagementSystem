import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import {
  ClientApprovalApplication,
  ClientApprovalDashboard,
  ClientApprovalFilters,
  ClientApprovalHistory,
  ClientApprovalPage,
  ClientApprovalReviewer,
} from './client-approvals.models';

@Injectable({ providedIn: 'root' })
export class ClientApprovalsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/admin/clients';

  getDashboard(): Observable<ClientApprovalDashboard> {
    return this.http.get<ClientApprovalDashboard>(`${this.baseUrl}/dashboard`);
  }

  getApplications(filters: ClientApprovalFilters): Observable<ClientApprovalPage> {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value !== null && value !== '') {
        params = params.set(key, String(value));
      }
    }

    return this.http.get<ClientApprovalPage>(`${this.baseUrl}/applications`, { params });
  }

  getApplication(clientId: string): Observable<ClientApprovalApplication> {
    return this.http.get<ClientApprovalApplication>(`${this.baseUrl}/${encodeURIComponent(clientId)}`);
  }

  getReviewers(): Observable<ClientApprovalReviewer[]> {
    return this.http.get<ClientApprovalReviewer[]>(`${this.baseUrl}/reviewers`);
  }

  getHistory(clientId: string): Observable<ClientApprovalHistory[]> {
    return this.http.get<ClientApprovalHistory[]>(
      `${this.baseUrl}/${encodeURIComponent(clientId)}/history`,
    );
  }

  startReview(clientId: string): Observable<unknown> {
    return this.http.post(`${this.baseUrl}/${encodeURIComponent(clientId)}/start-review`, {});
  }

  assignReviewer(clientId: string, reviewerUserId: string): Observable<unknown> {
    return this.http.post(`${this.baseUrl}/${encodeURIComponent(clientId)}/assign`, { reviewerUserId });
  }

  requestClarification(clientId: string, remarks: string): Observable<unknown> {
    return this.http.post(`${this.baseUrl}/${encodeURIComponent(clientId)}/clarification`, { remarks });
  }

  putOnHold(clientId: string, remarks: string): Observable<unknown> {
    return this.http.post(`${this.baseUrl}/${encodeURIComponent(clientId)}/hold`, { remarks });
  }

  approve(clientId: string): Observable<unknown> {
    return this.http.post(`${this.baseUrl}/${encodeURIComponent(clientId)}/approve`, {});
  }

  reject(clientId: string, reason: string): Observable<unknown> {
    return this.http.post(`${this.baseUrl}/${encodeURIComponent(clientId)}/reject`, { reason });
  }

  updateStatus(clientId: string, status: string, remarks?: string): Observable<unknown> {
    return this.http.put(`${this.baseUrl}/${encodeURIComponent(clientId)}/status`, { status, remarks });
  }

  verifyDocument(clientId: string, attachmentId: string, remarks: string): Observable<unknown> {
    return this.http.post(
      `${this.baseUrl}/${encodeURIComponent(clientId)}/documents/${encodeURIComponent(attachmentId)}/verify`,
      { remarks },
    );
  }

  rejectDocument(clientId: string, attachmentId: string, reason: string): Observable<unknown> {
    return this.http.post(
      `${this.baseUrl}/${encodeURIComponent(clientId)}/documents/${encodeURIComponent(attachmentId)}/reject`,
      { reason },
    );
  }

  getDocument(clientId: string, attachmentId: string, preview = false): Observable<Blob> {
    return this.http.get(
      `${this.baseUrl}/${encodeURIComponent(clientId)}/documents/${encodeURIComponent(attachmentId)}`,
      {
        params: preview ? new HttpParams().set('preview', true) : undefined,
        responseType: 'blob',
      },
    );
  }
}
