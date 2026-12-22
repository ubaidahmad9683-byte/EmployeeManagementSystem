import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import {
  Approver,
  ApproverAccountLinkResult,
  ApproverEmployee,
} from './approvers.models';

@Injectable({ providedIn: 'root' })
export class ApproversService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/admin/approvers';

  getApprovers(): Observable<Approver[]> {
    return this.http.get<Approver[]>(this.baseUrl);
  }

  getEligibleEmployees(): Observable<ApproverEmployee[]> {
    return this.http.get<ApproverEmployee[]>(`${this.baseUrl}/employees`);
  }

  createApprover(employeeCode: string): Observable<Approver> {
    return this.http.post<Approver>(this.baseUrl, { employeeCode });
  }

  updateApprover(currentApproverId: string, employeeCode: string): Observable<Approver> {
    return this.http.put<Approver>(
      `${this.baseUrl}/${encodeURIComponent(currentApproverId)}`,
      { employeeCode },
    );
  }

  linkMatchingEmployeeAccount(approverId: string): Observable<ApproverAccountLinkResult> {
    return this.http.post<ApproverAccountLinkResult>(
      `${this.baseUrl}/${encodeURIComponent(approverId)}/link-account`,
      {},
    );
  }

  deleteApprover(approverId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${encodeURIComponent(approverId)}`);
  }
}
