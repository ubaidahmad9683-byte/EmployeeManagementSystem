import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { AuthService } from './core/auth.service';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render the application brand', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.brand')?.textContent).toContain('VTREAT MULTISERVICES PVT. LTD.');
    expect(compiled.querySelector('a[href="/client-enquiry"]')?.textContent).toContain('Client Enquiry');
    expect(compiled.querySelector('a[href="/employee-application"]')?.textContent).toContain('Apply Job');
    expect(compiled.querySelector('.guest-nav')?.textContent).not.toContain('Create account');
  });

  it('shows client workspace links without exposing staff CRM navigation', () => {
    const fixture = TestBed.createComponent(App);
    const auth = TestBed.inject(AuthService);
    auth.login({ email: 'client@example.test', password: 'test-password' }).subscribe();
    TestBed.inject(HttpTestingController)
      .expectOne('/api/v1/client-auth/login')
      .flush({
        accessToken: 'test-token',
        expiresAtUtc: '2026-12-05T00:00:00Z',
        roles: ['Client'],
        requiresPasswordSetup: false,
        setupToken: null,
      });
    fixture.detectChanges();

    const sidebar = (fixture.nativeElement as HTMLElement).querySelector('.portal-sidebar');
    for (const label of [
      'My Profile',
      'New Requirements',
      'Service Status',
      'Billing & Invoices',
      'Post / Safety Slips',
      'Performance Reports',
      'Refer & Earn',
      'Notifications',
    ]) {
      expect(sidebar?.textContent).toContain(label);
    }
    for (const target of [
      '/client/profile',
      '/client/requirements',
      '/client/service-status',
      '/client/invoices',
      '/client/safety-slips',
      '/client/performance',
      '/client/referrals',
      '/client/notifications',
    ]) {
      expect(sidebar?.querySelector(`a[href="${target}"]`)).toBeTruthy();
    }
    expect(sidebar?.textContent).not.toContain('My Employees');
    expect(sidebar?.querySelector('a[href="/client/employees"]')).toBeNull();
    expect(sidebar?.textContent).not.toContain('Employee Management');
    expect(sidebar?.textContent).not.toContain('Employee CRM');
  });

  it('shows Client Approval as an expandable submenu under Client Management', () => {
    const fixture = TestBed.createComponent(App);
    const auth = TestBed.inject(AuthService);
    auth.login({ email: 'admin@example.test', password: 'test-password' }).subscribe();
    TestBed.inject(HttpTestingController)
      .expectOne('/api/v1/client-auth/login')
      .flush({
        accessToken: 'test-token',
        expiresAtUtc: '2026-12-05T00:00:00Z',
        roles: ['Admin'],
        requiresPasswordSetup: false,
        setupToken: null,
      });
    fixture.detectChanges();

    const sidebar = (fixture.nativeElement as HTMLElement).querySelector('.portal-sidebar');
    const clientManagementToggle = sidebar?.querySelector(
      'button[aria-controls="client-management-submenu"]',
    ) as HTMLButtonElement | null;
    const employeeManagementToggle = sidebar?.querySelector(
      'button[aria-controls="employee-management-submenu"]',
    ) as HTMLButtonElement | null;
    expect(clientManagementToggle?.textContent).toContain('Client Management');
    expect(employeeManagementToggle?.textContent).toContain('Employee Management');
    expect(sidebar?.querySelector('a[href="/registrations"]')).toBeNull();
    expect(sidebar?.querySelector('button[aria-controls="approver-management-submenu"]')).toBeTruthy();
    expect(sidebar?.textContent).toContain('Employee Management');
    expect(sidebar?.textContent).not.toContain('Employee CRM');
    expect(sidebar?.textContent).not.toContain('Add Employee');
    expect(sidebar?.querySelector('a[href="/crm/employees"]')).toBeNull();

    employeeManagementToggle?.click();
    fixture.detectChanges();
    expect(sidebar?.querySelector('a[href="/crm/employees"]')?.textContent).toContain('Employee Directory');
    expect(sidebar?.querySelector('a[href="/crm/employees/new"]')?.textContent).toContain('Add Employee');
    expect(employeeManagementToggle?.getAttribute('aria-expanded')).toBe('true');

    clientManagementToggle?.click();
    fixture.detectChanges();
    expect(sidebar?.querySelector('a[href="/registrations"]')?.textContent).toContain('Client Approval');
    expect(sidebar?.querySelector('a[href="/client-management/overview"]')?.textContent).toContain('Client Overview');
    expect(clientManagementToggle?.getAttribute('aria-expanded')).toBe('true');

    expect(sidebar?.querySelector('a[href="/approvers"]')).toBeNull();
  });

  it('toggles the workspace sidebar from the top bar control', () => {
    const fixture = TestBed.createComponent(App);
    const auth = TestBed.inject(AuthService);
    auth.login({ email: 'admin@example.test', password: 'test-password' }).subscribe();
    TestBed.inject(HttpTestingController)
      .expectOne('/api/v1/client-auth/login')
      .flush({
        accessToken: 'test-token',
        expiresAtUtc: '2026-12-05T00:00:00Z',
        roles: ['Admin'],
        requiresPasswordSetup: false,
        setupToken: null,
      });
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const toggle = compiled.querySelector('.sidebar-toggle') as HTMLButtonElement;
    const initialExpanded = toggle.getAttribute('aria-expanded');
    expect(toggle).toBeTruthy();

    toggle.click();
    fixture.detectChanges();

    expect(toggle.getAttribute('aria-expanded')).not.toBe(initialExpanded);
  });

  it('shows Approvals Detail as a submenu under Approver Management', () => {
    const fixture = TestBed.createComponent(App);
    const auth = TestBed.inject(AuthService);
    auth.login({ email: 'admin@example.test', password: 'test-password' }).subscribe();
    TestBed.inject(HttpTestingController)
      .expectOne('/api/v1/client-auth/login')
      .flush({
        accessToken: 'test-token',
        expiresAtUtc: '2026-12-05T00:00:00Z',
        roles: ['Admin'],
        requiresPasswordSetup: false,
        setupToken: null,
      });
    fixture.detectChanges();

    const sidebar = (fixture.nativeElement as HTMLElement).querySelector('.portal-sidebar');
    const approverManagementToggle = sidebar?.querySelector(
      'button[aria-controls="approver-management-submenu"]',
    ) as HTMLButtonElement | null;
    expect(approverManagementToggle?.textContent).toContain('Approver Management');
    expect(sidebar?.querySelector('a[href="/approvers"]')).toBeNull();

    approverManagementToggle?.click();
    fixture.detectChanges();
    expect(sidebar?.querySelector('a[href="/approvers"]')?.textContent).toContain('Approvals Detail');
    expect(approverManagementToggle?.getAttribute('aria-expanded')).toBe('true');
  });
});
