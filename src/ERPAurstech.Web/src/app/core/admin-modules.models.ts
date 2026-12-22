export interface AdminModule {
  key: string;
  title: string;
  icon: string;
  description: string;
  recordCount: number;
}

export interface AdminModuleActivity {
  title: string;
  status: string;
  occurredAt: string;
}

export interface AdminModuleSummary {
  key: string;
  title: string;
  icon: string;
  description: string;
  recordCount: number;
  metrics: Record<string, number>;
  recentActivity: AdminModuleActivity[];
}

export interface PermissionDefinition {
  key: string;
  description: string;
  allowedGrants: string[];
}

export interface RolePermissionGrant {
  role: string;
  permission: string;
  grant: string;
}

export interface PermissionMatrix {
  definitions: PermissionDefinition[];
  grants: RolePermissionGrant[];
}
