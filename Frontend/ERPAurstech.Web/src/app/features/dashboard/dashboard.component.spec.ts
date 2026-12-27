import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { BillingInvoicingService } from '../../core/billing-invoicing.service';
import { ClientApprovalApplication } from '../../core/client-approvals.models';
import { ClientApprovalsService } from '../../core/client-approvals.service';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { DashboardComponent } from './dashboard.component';

describe('DashboardComponent', () => {
  let http: HttpTestingController;
  const billingApi = {
    getDashboard: vi.fn(() => of({
      draftBillings: 0,
      awaitingApproval: 0,
      approvedBillings: 0,
      issuedInvoices: 1,
      overdueInvoices: 0,
      paidInvoices: 0,
      partiallyPaidInvoices: 1,
      pendingInvoices: 0,
      outstandingByCurrency: { INR: 3500 },
      sellerStateCode: 'MH',
    })),
    getInvoices: vi.fn(() => of({
      items: [{
        id: 'invoice-1',
        invoiceNumber: 'INV-2026-001',
        clientId: 'client-1',
        clientName: 'Northstar Services',
        billingRecordId: null,
        billingNumber: null,
        invoiceDate: '2026-12-16',
        dueDate: '2027-01-15',
        currencyCode: 'INR',
        totalAmount: 4500,
        paidAmount: 1000,
        balanceAmount: 3500,
        status: 'Partially Paid',
      }],
      page: 1,
      pageSize: 5,
      totalCount: 1,
    })),
    getOutstanding: vi.fn(() => of({
      items: [{
        invoiceId: 'invoice-1',
        invoiceNumber: 'INV-2026-001',
        clientId: 'client-1',
        clientName: 'Northstar Services',
        dueDate: '2027-01-15',
        currencyCode: 'INR',
        invoiceAmount: 4500,
        paidAmount: 1000,
        balanceAmount: 3500,
        status: 'Partially Paid',
      }],
      page: 1,
      pageSize: 100,
      totalCount: 1,
    })),
  };
  const employeeCrmApi = {
    searchEmployees: vi.fn(() => of({
      items: [{
        id: 'employee-1',
        employeeCode: 'E1001',
        firstName: 'Sam',
        lastName: 'Taylor',
        fullName: 'Sam Taylor',
        email: 'sam@example.com',
        mobileNumber: '1234567890',
        employmentStatus: 'Active',
        registrationStatus: 'Approved',
        joiningDate: '2026-12-01',
        createdAt: '2026-11-20T10:00:00Z',
        createdByUserId: null,
        version: 'v1',
      }],
      page: 1,
      pageSize: 10,
      totalCount: 1,
    })),
  };
  const approvalsApi = {
    getDashboard: vi.fn(() => of({
      totalApplications: 1,
      pendingApprovals: 1,
      underReview: 0,
      documentsPending: 0,
      clarificationRequired: 0,
      approvedClients: 0,
      rejectedApplications: 0,
      inactiveClients: 0,
      recentActivities: [],
    })),
    getApplications: vi.fn(() => of({
      items: [{
        clientId: 'client-1',
        clientCode: 'C1001',
        companyName: 'Northstar Services',
        contactPersonName: 'Alex Morgan',
        mobileNumber: '1234567890',
        email: 'alex@example.com',
        companyAddress: '100 Market Street',
        gstNumber: null,
        businessCategory: 'Business services',
        registrationStatus: 'Approved',
        registeredAt: '2026-12-20T10:00:00Z',
        createdAt: '2026-12-20T10:00:00Z',
        updatedAt: null,
        assignedReviewerUserId: null,
        assignedReviewerName: null,
        assignedReviewerEmail: null,
        documents: [],
      }],
      page: 1,
      pageSize: 10,
      totalCount: 1,
    })),
  };
  const openDialog = vi.fn(() => ({ close: vi.fn() }));

  beforeEach(async () => {
    vi.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            userRoles: () => ['Super Admin'],
            canManageClientAccounts: () => true,
          },
        },
        { provide: BillingInvoicingService, useValue: billingApi },
        { provide: ClientApprovalsService, useValue: approvalsApi },
        { provide: EmployeeCrmService, useValue: employeeCrmApi },
        { provide: MatDialog, useValue: { open: openDialog } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  it('renders the admin overview from live report, billing, and invoice data', () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();

    http.expectOne('/api/v1/admin/reports').flush({
      clients: 7,
      employees: 12,
      publishedJobs: 2,
      jobApplications: 4,
      activeAssignments: 1,
      invoices: 1,
      invoicedTotal: 4500,
      recordedPayments: 1000,
      safetySlips: 0,
      performanceSheets: 0,
    });
    http.expectOne(request =>
      request.url === '/api/v1/admin/reports/revenue-trend' &&
      request.params.get('months') === '6',
    ).flush([{
      year: new Date().getFullYear(),
      month: new Date().getMonth() + 1,
      currencyCode: 'INR',
      invoicedTotal: 4500,
      paymentsReceived: 1000,
    }]);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Total Clients');
    expect(text).toContain('7');
    expect(text).toContain('INR 4,500');
    expect(text).toContain('INR 3,500');
    expect(text).toContain('Northstar Services');
    expect(text).toContain('Total');
    expect(text).toContain('Partially Paid');
    expect(text).toContain('100%');
    expect(fixture.nativeElement.querySelectorAll('.billing-status-legend > span')).toHaveLength(4);
    const metricButtons = fixture.nativeElement.querySelectorAll('button.admin-metric-card-button') as NodeListOf<HTMLButtonElement>;
    expect(metricButtons).toHaveLength(5);
    expect(metricButtons[0].textContent).toContain('Total Clients');
    expect(metricButtons[0].hasAttribute('routerLink')).toBe(false);
    const metricLinks = fixture.nativeElement.querySelectorAll('a.admin-metric-card') as NodeListOf<HTMLAnchorElement>;
    expect(metricLinks).toHaveLength(0);
    metricButtons[0].click();
    expect(openDialog).toHaveBeenCalled();
    expect(approvalsApi.getApplications).toHaveBeenCalledWith({
      page: 1,
      pageSize: 10,
      sortBy: 'registeredAt',
      sortDescending: true,
    });
    metricButtons[1].click();
    expect(employeeCrmApi.searchEmployees).toHaveBeenCalledWith('', '', 1, 100);
    metricButtons[2].click();
    expect(billingApi.getInvoices).toHaveBeenCalledWith(1, 100, '', '', '', 'invoiceDate');
    expect(billingApi.getInvoices).toHaveBeenCalledTimes(2);
    metricButtons[3].click();
    expect(billingApi.getInvoices).toHaveBeenCalledTimes(3);
    metricButtons[4].click();
    expect(billingApi.getOutstanding).toHaveBeenCalledWith(1, 100, '');
    expect(openDialog).toHaveBeenCalledTimes(5);
    expect(fixture.nativeElement.querySelectorAll('.quick-access-item')).toHaveLength(8);
    expect(text).toContain('Revenue');
    expect(text).toContain('Invoices');
    expect(text).toContain('Last 6 Months');
    expect(fixture.nativeElement.querySelector('.revenue-series-revenue').getAttribute('points')).not.toBe('');
    expect(fixture.nativeElement.querySelectorAll('.revenue-month-labels span')).toHaveLength(6);

    const periodPicker = fixture.nativeElement.querySelector('.revenue-period-picker select') as HTMLSelectElement;
    periodPicker.value = '12';
    periodPicker.dispatchEvent(new Event('change'));
    http.expectOne(request =>
      request.url === '/api/v1/admin/reports/revenue-trend' &&
      request.params.get('months') === '12',
    ).flush([{
      year: new Date().getFullYear(),
      month: new Date().getMonth() + 1,
      currencyCode: 'INR',
      invoicedTotal: 4500,
      paymentsReceived: 1000,
    }]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.revenue-month-labels span')).toHaveLength(12);
    http.verify();
  });

  it('combines client search and filters and resets pagination when criteria change', () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    const component = fixture.componentInstance;
    const createClient = (
      clientId: string,
      companyName: string,
      registrationStatus: string,
      registeredAt: string,
    ): ClientApprovalApplication => ({
      clientId,
      clientCode: clientId.toUpperCase(),
      companyName,
      contactPersonName: 'Alex Morgan',
      mobileNumber: '1234567890',
      email: 'alex@example.com',
      companyAddress: '100 Market Street',
      gstNumber: null,
      businessCategory: 'Business services',
      registrationStatus,
      registeredAt,
      updatedAt: null,
      assignedReviewerUserId: null,
      assignedReviewerName: null,
      assignedReviewerEmail: null,
      documents: [],
    });

    component.totalClients.set([
      createClient('client-1', 'Northstar Services', 'Approved', '2026-12-20'),
      createClient('client-2', 'Northstar Logistics', 'Pending', '2026-12-18'),
      createClient('client-3', 'Other Services', 'Approved', '2026-11-20'),
    ]);
    component.totalClientsPage.set(2);
    component.setTotalClientsStatusFilter('Approved');
    expect(component.totalClientsPage()).toBe(1);

    component.totalClientsPage.set(2);
    component.setTotalClientsDateFrom('2026-12-01');
    expect(component.totalClientsPage()).toBe(1);

    component.setTotalClientsSearch('northstar');
    expect(component.filteredTotalClients().map(client => client.clientId)).toEqual(['client-1']);
    expect(component.visibleTotalClients().map(client => client.clientId)).toEqual(['client-1']);
    fixture.destroy();
  });

  it('changes the page size and returns pagination to the first page', () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    const component = fixture.componentInstance;
    component.totalEmployeesPage.set(2);

    component.setTotalEmployeesPageSize(25);

    expect(component.totalEmployeesPageSize()).toBe(25);
    expect(component.totalEmployeesPage()).toBe(1);
    fixture.destroy();
  });
});
