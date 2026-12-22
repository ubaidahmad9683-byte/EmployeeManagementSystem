import { TestBed } from '@angular/core/testing';
import { AuthService } from './core/auth.service';
import { routes } from './app.routes';
import { EmployeeCreateComponent } from './features/crm/employee-create.component';
import { EmployeeRecordsComponent } from './features/crm/employee-records.component';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { EmployeeDirectoryComponent } from './features/crm/employee-directory.component';
import { BillingInvoicingComponent } from './features/admin/billing-invoicing.component';

describe('overview route', () => {
  async function loadOverview(
    canManageEmployeeCrm: boolean,
    canManageClientAccounts = false,
  ): Promise<unknown> {
    await TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthService,
          useValue: {
            canManageEmployeeCrm: () => canManageEmployeeCrm,
            canManageClientAccounts: () => canManageClientAccounts,
          },
        },
      ],
    }).compileComponents();

    const overviewRoute = routes.find((route) => route.path === 'dashboard');
    if (!overviewRoute?.loadComponent) {
      throw new Error('Overview route component loader is missing.');
    }

    return await TestBed.runInInjectionContext(() => overviewRoute.loadComponent!());
  }

  it('loads Employee Management as Overview for users who can manage the CRM', async () => {
    expect(await loadOverview(true)).toBe(EmployeeDirectoryComponent);
  });

  it('loads the business dashboard for admins who can also manage client accounts', async () => {
    expect(await loadOverview(true, true)).toBe(DashboardComponent);
  });

  it('keeps the existing dashboard for other users', async () => {
    expect(await loadOverview(false)).toBe(DashboardComponent);
  });

  it('loads the saved employee records page for employee management', async () => {
    const employeeManagementRoute = routes.find((route) => route.path === 'crm/employees');
    if (!employeeManagementRoute?.loadComponent) {
      throw new Error('Employee records route component loader is missing.');
    }

    expect(await employeeManagementRoute.loadComponent()).toBe(EmployeeRecordsComponent);
  });

  it('loads the Add Employee page from its route', async () => {
    const employeeCreateRoute = routes.find((route) => route.path === 'crm/employees/new');
    if (!employeeCreateRoute?.loadComponent) {
      throw new Error('Add Employee route component loader is missing.');
    }

    expect(await employeeCreateRoute.loadComponent()).toBe(EmployeeCreateComponent);
  });

  it('loads the dedicated Finance billing and invoicing workspace', async () => {
    const billingRoute = routes.find((route) => route.path === 'billing-invoicing');
    if (!billingRoute?.loadComponent) {
      throw new Error('Billing and invoicing route component loader is missing.');
    }

    expect(await billingRoute.loadComponent()).toBe(BillingInvoicingComponent);
    expect(billingRoute.canActivate).toBeDefined();
  });

  it('does not expose employee self-registration as a public route', () => {
    expect(routes.some((route) => route.path === 'employee/register')).toBe(false);
  });

  it('redirects legacy attendance URLs away from the removed feature', () => {
    const retiredAttendanceRoutes = [
      ['client/attendance', 'client/profile'],
      ['attendance-management', 'dashboard'],
      ['admin/attendance-management', 'dashboard'],
    ];

    for (const [path, redirectTo] of retiredAttendanceRoutes) {
      expect(routes.find((route) => route.path === path)?.redirectTo).toBe(redirectTo);
    }
  });

  it('configures distinct workflows for Safety Slips, Performance, and Referrals', () => {
    const moduleKeys = [
      'safety-slip-management',
      'performance-management',
      'refer-and-earn',
    ].map((path) => routes.find((route) => route.path === path)?.data?.['moduleKey']);

    expect(moduleKeys).toEqual([
      'safety-slip-management',
      'performance-management',
      'refer-and-earn',
    ]);
  });
});
