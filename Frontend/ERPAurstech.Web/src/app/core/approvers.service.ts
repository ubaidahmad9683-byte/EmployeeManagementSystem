import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, map } from 'rxjs';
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
    return this.http.get<{ approvers?: Approver[] } | Approver[]>(this.baseUrl).pipe(
      map(result => Array.isArray(result) ? result : (result.approvers ?? []).map(approver => ({
        ...approver,
        employeeCode: approver.employeeCode || '',
        approverName: approver.approverName || '',
        departmentName: approver.departmentName ?? null,
      }))),
    );
  }

  getActiveEmployees(): Observable<ApproverEmployee[]> {
    return this.http.get<{ employees?: ApproverEmployee[] } | ApproverEmployee[]>(`${this.baseUrl}/employees`).pipe(
      map(result => Array.isArray(result) ? result : (result.employees ?? [])),
    );
  }

  getEmployeeAccounts(): Observable<ApproverEmployee[]> {
    return this.http.get<{ employees?: ApproverEmployee[] }>(this.baseUrl).pipe(
      map(result => result.employees ?? []),
    );
  }

  createApprover(employeeId: string): Observable<Approver> {
    return this.http.post<Approver>(this.baseUrl, { employeeId });
  }

  updateApprover(currentApproverId: string, employeeId: string): Observable<Approver> {
    return this.http.put<Approver>(
      `${this.baseUrl}/${encodeURIComponent(currentApproverId)}`,
      { employeeId },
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
