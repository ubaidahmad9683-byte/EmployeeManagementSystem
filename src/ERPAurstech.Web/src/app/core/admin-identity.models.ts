export interface AdminUser {
  id: string;
  email: string;
  phoneNumber: string | null;
  roles: string[];
  isActive: boolean;
  createdAt: string;
}

export interface AdminUserPage {
  items: AdminUser[];
  page: number;
  pageSize: number;
  totalCount: number;
}

export interface AdminUserQuery {
  page: number;
  pageSize: number;
  search: string;
  role: string;
  sortBy: string;
  sortDirection: string;
}

export interface CreateAdminUser {
  email: string;
  password: string;
  phoneNumber: string | null;
  roles: string[];
}

export interface UpdateAdminUser {
  phoneNumber: string | null;
  roles: string[];
}

export interface AdminRole {
  id: string;
  name: string;
  isBuiltIn: boolean;
  assignedUserCount: number;
  permissionCount: number;
}

export interface AdminRoleRequest {
  name: string;
}

