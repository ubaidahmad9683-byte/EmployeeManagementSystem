import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import {
  ClientBilling,
  ClientInvoice,
  ClientPerformance,
  ClientProfile,
  ClientProfileUpdate,
  ClientReferral,
  ClientReferralRequest,
  ClientRequirement,
  ClientRequirementRequest,
  ClientSafetySlip,
} from './client-workspace.models';
import { ClientDashboardResponse } from './auth.models';
import {
  ClientApprovalApplication,
  ClientApprovalHistory,
} from './client-approvals.models';

@Injectable({ providedIn: 'root' })
export class ClientWorkspaceService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/clients';

  getProfile(): Observable<ClientProfile> {
    return this.http.get<ClientProfile>(`${this.baseUrl}/profile`);
  }

  getApproval(): Observable<ClientApprovalApplication> {
    return this.http.get<ClientApprovalApplication>(`${this.baseUrl}/approval`);
  }

  getApprovalHistory(): Observable<ClientApprovalHistory[]> {
    return this.http.get<ClientApprovalHistory[]>(`${this.baseUrl}/approval/history`);
  }

  updateProfile(request: ClientProfileUpdate): Observable<ClientProfile> {
    return this.http.put<ClientProfile>(`${this.baseUrl}/profile`, request);
  }

  getRequirements(): Observable<ClientRequirement[]> {
    return this.http.get<ClientRequirement[]>(`${this.baseUrl}/requirements`);
  }

  createRequirement(request: ClientRequirementRequest): Observable<ClientRequirement> {
    return this.http.post<ClientRequirement>(`${this.baseUrl}/requirements`, request);
  }

  updateRequirement(id: string, request: ClientRequirementRequest): Observable<ClientRequirement> {
    return this.http.put<ClientRequirement>(`${this.baseUrl}/requirements/${encodeURIComponent(id)}`, request);
  }

  getManpower(): Observable<ClientRequirement[]> {
    return this.http.get<ClientRequirement[]>(`${this.baseUrl}/manpower`);
  }

  requestManpower(request: ClientRequirementRequest): Observable<ClientRequirement> {
    return this.http.post<ClientRequirement>(`${this.baseUrl}/manpower`, request);
  }

  updateManpower(id: string, request: ClientRequirementRequest): Observable<ClientRequirement> {
    return this.http.put<ClientRequirement>(`${this.baseUrl}/manpower/${encodeURIComponent(id)}`, request);
  }

  getInvoices(): Observable<ClientInvoice[]> {
    return this.http.get<ClientInvoice[]>(`${this.baseUrl}/invoices`);
  }

  getBillingHistory(): Observable<ClientBilling[]> {
    return this.http.get<ClientBilling[]>(`${this.baseUrl}/billing`);
  }

  downloadInvoice(invoiceId: string): Observable<Blob> {
    return this.http.get(
      `${this.baseUrl}/invoices/${encodeURIComponent(invoiceId)}/download`,
      { responseType: 'blob' },
    );
  }

  getSafetySlips(): Observable<ClientSafetySlip[]> {
    return this.http.get<ClientSafetySlip[]>(`${this.baseUrl}/safety-slips`);
  }

  downloadSafetySlip(safetySlipId: string): Observable<Blob> {
    return this.http.get(
      `${this.baseUrl}/safety-slips/${encodeURIComponent(safetySlipId)}/download`,
      { responseType: 'blob' },
    );
  }

  getPerformance(): Observable<ClientPerformance[]> {
    return this.http.get<ClientPerformance[]>(`${this.baseUrl}/performance`);
  }

  getReferrals(): Observable<ClientReferral[]> {
    return this.http.get<ClientReferral[]>(`${this.baseUrl}/referrals`);
  }

  createReferral(request: ClientReferralRequest): Observable<ClientReferral> {
    return this.http.post<ClientReferral>(`${this.baseUrl}/referrals`, request);
  }

  updateReferral(id: string, request: ClientReferralRequest): Observable<ClientReferral> {
    return this.http.put<ClientReferral>(`${this.baseUrl}/referrals/${encodeURIComponent(id)}`, request);
  }

  getServiceStatus(): Observable<ClientDashboardResponse> {
    return this.http.get<ClientDashboardResponse>(`${this.baseUrl}/dashboard`);
  }
}
