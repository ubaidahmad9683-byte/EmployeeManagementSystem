import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { BillingInvoicingService } from '../../core/billing-invoicing.service';
import { ClientApprovalsService } from '../../core/client-approvals.service';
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
  };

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
    const metricLinks = fixture.nativeElement.querySelectorAll('a.admin-metric-card') as NodeListOf<HTMLAnchorElement>;
    expect(metricLinks).toHaveLength(5);
    expect(metricLinks[0].getAttribute('href')).toBe('/client-management/overview');
    expect(metricLinks[1].getAttribute('href')).toBe('/crm/employees');
    expect(metricLinks[2].getAttribute('href')).toBe('/billing-invoicing?tab=invoices');
    expect(metricLinks[3].getAttribute('href')).toBe('/billing-invoicing');
    expect(metricLinks[4].getAttribute('href')).toBe('/billing-invoicing?tab=outstanding');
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
});
