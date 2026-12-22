import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { PermissionMatrix } from './admin-modules.models';
import {
  AdminRole,
  AdminRoleRequest,
  AdminUser,
  AdminUserPage,
  AdminUserQuery,
  CreateAdminUser,
  UpdateAdminUser,
} from './admin-identity.models';

@Injectable({ providedIn: 'root' })
export class AdminIdentityService {
  private readonly http = inject(HttpClient);

  searchUsers(query: AdminUserQuery): Observable<AdminUserPage> {
    let params = new HttpParams()
      .set('page', query.page)
      .set('pageSize', query.pageSize)
      .set('sortBy', query.sortBy)
      .set('sortDirection', query.sortDirection);
    if (query.search) params = params.set('search', query.search);
    if (query.role) params = params.set('role', query.role);
    return this.http.get<AdminUserPage>('/api/v1/admin/users', { params });
  }

  createUser(request: CreateAdminUser): Observable<AdminUser> {
    return this.http.post<AdminUser>('/api/v1/admin/users', request);
  }

  updateUser(userId: string, request: UpdateAdminUser): Observable<AdminUser> {
    return this.http.put<AdminUser>(`/api/v1/admin/users/${encodeURIComponent(userId)}`, request);
  }

  setUserActive(userId: string, active: boolean): Observable<void> {
    const url = `/api/v1/admin/users/${encodeURIComponent(userId)}`;
    return active
      ? this.http.post<void>(`${url}/activate`, {})
      : this.http.delete<void>(url);
  }

  getRoles(): Observable<AdminRole[]> {
    return this.http.get<AdminRole[]>('/api/v1/admin/roles');
  }

  createRole(request: AdminRoleRequest): Observable<AdminRole> {
    return this.http.post<AdminRole>('/api/v1/admin/roles', request);
  }

  updateRole(roleId: string, request: AdminRoleRequest): Observable<AdminRole> {
    return this.http.put<AdminRole>(`/api/v1/admin/roles/${encodeURIComponent(roleId)}`, request);
  }

  deleteRole(roleId: string): Observable<void> {
    return this.http.delete<void>(`/api/v1/admin/roles/${encodeURIComponent(roleId)}`);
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
