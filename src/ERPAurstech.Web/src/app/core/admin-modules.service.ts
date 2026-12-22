import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { AdminModule, AdminModuleSummary, PermissionMatrix } from './admin-modules.models';

@Injectable({ providedIn: 'root' })
export class AdminModulesService {
  private readonly http = inject(HttpClient);

  getCatalog(): Observable<AdminModule[]> {
    return this.http.get<AdminModule[]>('/api/v1/admin/modules');
  }

  getSummary(moduleKey: string): Observable<AdminModuleSummary> {
    return this.http.get<AdminModuleSummary>(
      `/api/v1/admin/modules/${encodeURIComponent(moduleKey)}`,
    );
  }

  getPermissionMatrix(): Observable<PermissionMatrix> {
    return this.http.get<PermissionMatrix>('/api/v1/admin/permissions');
  }

  updatePermission(role: string, permission: string, grant: string): Observable<void> {
    return this.http.put<void>(
      `/api/v1/admin/permissions/${encodeURIComponent(role)}/${encodeURIComponent(permission)}`,
      { grant },
    );
  }
}
