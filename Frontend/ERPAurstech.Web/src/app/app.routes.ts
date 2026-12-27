import { Routes } from '@angular/router';
import { adminGuard } from './core/admin.guard';
import { adminApproverGuard } from './core/admin-approver.guard';
import { adminRegistrationGuard } from './core/admin-registration.guard';
import { authGuard } from './core/auth.guard';
import { clientGuard } from './core/client.guard';
import { clientSetupGuard } from './core/client-setup.guard';
import { employeeCrmGuard } from './core/employee-crm.guard';
import { superAdminGuard } from './core/super-admin.guard';

function loadOverviewComponent() {
  let roles: readonly string[] = [];
  try {
    roles = JSON.parse(sessionStorage.getItem('erp.roles') ?? '[]') as readonly string[];
  } catch {
    roles = [];
  }

  const canManageClientAccounts = roles.some((role) => role === 'Admin' || role === 'Super Admin');
  const canManageEmployeeCrm = roles.some((role) =>
    role === 'Admin' || role === 'Super Admin' || role === 'HR',
  );

  return canManageEmployeeCrm && !canManageClientAccounts
    ? import('./features/crm/employee-directory.component').then(
        (module) => module.EmployeeDirectoryComponent,
      )
    : import('./features/dashboard/dashboard.component').then(
        (module) => module.DashboardComponent,
      );
}

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () =>
      import('./features/auth/login.component').then((module) => module.LoginComponent),
  },
  {
    path: 'password-reset',
    loadComponent: () =>
      import('./features/auth/password-reset.component').then(
        (module) => module.PasswordResetComponent,
      ),
  },
  {
      path: 'client-password-setup',
      canActivate: [clientSetupGuard],
      loadComponent: () =>
        import('./features/auth/client-password-setup.component').then(
          (module) => module.ClientPasswordSetupComponent,
        ),
  },
  {
      path: 'client-password-reset',
      loadComponent: () =>
        import('./features/auth/client-password-reset.component').then(
          (module) => module.ClientPasswordResetComponent,
        ),
  },
  {
    path: 'register',
    loadComponent: () =>
      import('./features/auth/register.component').then((module) => module.RegisterComponent),
  },
  {
    path: 'client-enquiry',
    loadComponent: () =>
      import('./features/auth/client-enquiry.component').then(
        (module) => module.ClientEnquiryComponent,
      ),
  },
  {
    path: 'employee-application',
    loadComponent: () =>
      import('./features/auth/public-employee-application.component').then(
        (module) => module.PublicEmployeeApplicationComponent,
      ),
  },
  {
    path: 'registration-status',
    loadComponent: () =>
      import('./features/auth/registration-status.component').then(
        (module) => module.RegistrationStatusComponent,
      ),
  },
  {
    path: 'client/attendance',
    redirectTo: 'client/profile',
    pathMatch: 'full',
  },
  {
    path: 'client/:section',
    canActivate: [authGuard, clientGuard],
    loadComponent: () =>
      import('./features/client/client-workspace.component').then(
        (module) => module.ClientWorkspaceComponent,
      ),
  },
  {
    path: 'crm/employees',
    canActivate: [employeeCrmGuard],
    loadComponent: () =>
      import('./features/crm/employee-records.component').then(
        (module) => module.EmployeeRecordsComponent,
      ),
  },
  {
    path: 'crm/employees/new',
    canActivate: [employeeCrmGuard],
    loadComponent: () =>
      import('./features/crm/employee-create.component').then(
        (module) => module.EmployeeCreateComponent,
      ),
  },
  {
    path: 'crm/employees/:employeeId',
    canActivate: [employeeCrmGuard],
    loadComponent: () =>
      import('./features/crm/employee-create.component').then(
        (module) => module.EmployeeCreateComponent,
      ),
  },
  {
    path: 'registrations',
    canActivate: [adminRegistrationGuard],
    loadComponent: () =>
      import('./features/admin/registrations.component').then(
        (module) => module.RegistrationsComponent,
      ),
  },
  {
    path: 'public-submissions',
    canActivate: [adminGuard],
    loadComponent: () =>
      import('./features/admin/public-submissions.component').then(
        (module) => module.PublicSubmissionsComponent,
      ),
  },
  {
    path: 'approvers',
    canActivate: [adminApproverGuard],
    loadComponent: () =>
      import('./features/admin/approver-management.component').then(
        (module) => module.ApproverManagementComponent,
      ),
  },
  {
    path: 'employee-catalogs',
    canActivate: [adminRegistrationGuard],
    loadComponent: () =>
      import('./features/admin/employee-catalog-management.component').then(
        (module) => module.EmployeeCatalogManagementComponent,
      ),
  },
  {
    path: 'geography',
    canActivate: [adminRegistrationGuard],
    loadComponent: () =>
      import('./features/admin/geography-management.component').then(
        (module) => module.GeographyManagementComponent,
      ),
  },
  {
    path: 'user-role-management',
    canActivate: [superAdminGuard],
    loadComponent: () =>
      import('./features/admin/admin-identity-management.component').then(
        (module) => module.AdminIdentityManagementComponent,
      ),
  },
  {
    path: 'client-management',
    canActivate: [adminGuard],
    children: [
      {
        path: 'overview',
        loadComponent: () =>
          import('./features/admin/client-overview.component').then(
            (module) => module.ClientOverviewComponent,
          ),
      },
      {
        path: 'new',
        loadComponent: () =>
          import('./features/admin/client-management.component').then(
            (module) => module.ClientManagementComponent,
          ),
      },
      { path: '', pathMatch: 'full', redirectTo: '/registrations' },
    ],
  },
  {
    path: 'safety-slip-management',
    canActivate: [adminGuard],
    data: { moduleKey: 'safety-slip-management' },
    loadComponent: () =>
      import('./features/admin/admin-brs-management.component').then(
        (module) => module.AdminBrsManagementComponent,
      ),
  },
  {
    path: 'performance-management',
    canActivate: [adminGuard],
    data: { moduleKey: 'performance-management' },
    loadComponent: () =>
      import('./features/admin/admin-brs-management.component').then(
        (module) => module.AdminBrsManagementComponent,
      ),
  },
  {
    path: 'refer-and-earn',
    canActivate: [adminGuard],
    data: { moduleKey: 'refer-and-earn' },
    loadComponent: () =>
      import('./features/admin/admin-brs-management.component').then(
        (module) => module.AdminBrsManagementComponent,
      ),
  },
  {
    path: 'manpower-management',
    canActivate: [adminGuard],
    loadComponent: () =>
      import('./features/admin/manpower-management.component').then(
        (module) => module.ManpowerManagementComponent,
      ),
  },
  {
    path: 'project-management',
    canActivate: [adminGuard],
    loadComponent: () =>
      import('./features/admin/project-management.component').then(
        (module) => module.ProjectManagementComponent,
      ),
  },
  {
    path: 'billing-invoicing',
    canActivate: [adminGuard],
    loadComponent: () =>
      import('./features/admin/billing-invoicing.component').then(
        (module) => module.BillingInvoicingComponent,
      ),
  },
  {
    path: 'attendance-management',
    redirectTo: 'dashboard',
    pathMatch: 'full',
  },
  {
    path: 'dashboard',
    canActivate: [authGuard],
    loadComponent: loadOverviewComponent,
  },
  {
    path: ':moduleKey',
    canActivate: [adminGuard],
    loadComponent: () =>
      import('./features/admin/operations-management.component').then(
        (module) => module.OperationsManagementComponent,
      ),
  },
  { path: 'admin/registrations', redirectTo: 'registrations', pathMatch: 'full' },
  { path: 'admin/public-submissions', redirectTo: 'public-submissions', pathMatch: 'full' },
  { path: 'admin/approvers', redirectTo: 'approvers', pathMatch: 'full' },
  { path: 'admin/employee-catalogs', redirectTo: 'employee-catalogs', pathMatch: 'full' },
  { path: 'admin/geography', redirectTo: 'geography', pathMatch: 'full' },
  { path: 'admin/user-role-management', redirectTo: 'user-role-management', pathMatch: 'full' },
  { path: 'admin/client-management', redirectTo: 'client-management', pathMatch: 'full' },
  { path: 'admin/safety-slip-management', redirectTo: 'safety-slip-management', pathMatch: 'full' },
  { path: 'admin/performance-management', redirectTo: 'performance-management', pathMatch: 'full' },
  { path: 'admin/refer-and-earn', redirectTo: 'refer-and-earn', pathMatch: 'full' },
  { path: 'admin/manpower-management', redirectTo: 'manpower-management', pathMatch: 'full' },
  { path: 'admin/billing-invoicing', redirectTo: 'billing-invoicing', pathMatch: 'full' },
  { path: 'admin/attendance-management', redirectTo: 'dashboard', pathMatch: 'full' },
  { path: 'admin/:moduleKey', redirectTo: ':moduleKey', pathMatch: 'full' },
  { path: '', pathMatch: 'full', redirectTo: 'login' },
  { path: '**', redirectTo: 'login' },
];
