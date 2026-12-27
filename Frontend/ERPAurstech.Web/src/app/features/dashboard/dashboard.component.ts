import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, TemplateRef, ViewChild, computed, inject, signal, type WritableSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { EMPTY, Observable, expand, finalize, reduce, Subscription } from 'rxjs';
import {
  BillingDashboard,
  BillingInvoicingService,
  InvoiceSummary,
  OutstandingItem,
} from '../../core/billing-invoicing.service';
import { ClientApprovalApplication, ClientApprovalDashboard } from '../../core/client-approvals.models';
import { ClientApprovalsService } from '../../core/client-approvals.service';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { EmployeeSummary } from '../../core/employee-crm.models';
import {
  ClientDashboardResponse,
  UserNotificationResponse,
} from '../../core/auth.models';
import { AuthService } from '../../core/auth.service';
import { AppDatePipe } from '../../core/app-date.pipe';
import { AppDateInputComponent } from '../../core/app-date-input.component';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';

interface AdminOperationsReportResponse {
  clients: number;
  employees: number;
  publishedJobs: number;
  jobApplications: number;
  activeAssignments: number;
  invoices: number;
  invoicedTotal: number;
  recordedPayments: number;
  safetySlips: number;
  performanceSheets: number;
}

interface AdminRevenueTrendMonth {
  year: number;
  month: number;
  currencyCode: string;
  invoicedTotal: number;
  paymentsReceived: number;
}

interface RevenueChartMonth {
  year: number;
  month: number;
  label: string;
  invoicedTotal: number;
  paymentsReceived: number;
}

interface DashboardAction {
  label: string;
  detail: string;
  count: number;
  icon: string;
  route: string;
  tone: 'blue' | 'amber' | 'red';
}

interface DashboardModuleLink {
  label: string;
  icon: string;
  route: string;
  tone: 'blue' | 'green' | 'violet' | 'amber' | 'cyan' | 'red';
}

interface BillingStatusSegment {
  label: string;
  count: number;
  percentage: number;
  color: string;
}

interface DashboardPagedResult<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
}

const DASHBOARD_DETAIL_BATCH_SIZE = 100;
const DASHBOARD_DETAIL_PAGE_SIZE_OPTIONS: readonly number[] = [10, 25, 50, 100];

function loadAllDashboardPages<T>(
  loadPage: (page: number, pageSize: number) => Observable<DashboardPagedResult<T>>,
): Observable<T[]> {
  return loadPage(1, DASHBOARD_DETAIL_BATCH_SIZE).pipe(
    expand(result =>
      result.items.length > 0 && result.page * result.pageSize < result.totalCount
        ? loadPage(result.page + 1, DASHBOARD_DETAIL_BATCH_SIZE)
        : EMPTY,
    ),
    reduce((items, result) => items.concat(result.items), [] as T[]),
  );
}

function matchesDashboardSearch(query: string, values: unknown[]): boolean {
  const normalizedQuery = query.trim().toLowerCase();
  return !normalizedQuery || values.some(value =>
    String(value ?? '').toLowerCase().includes(normalizedQuery),
  );
}

function matchesDashboardDateRange(
  value: string | null | undefined,
  from: string,
  to: string,
): boolean {
  if (!from && !to) return true;
  const date = String(value ?? '').slice(0, 10);
  return Boolean(date) && (!from || date >= from) && (!to || date <= to);
}

function dashboardStatuses(values: Array<string | null | undefined>): string[] {
  return [...new Set(values.map(value => String(value ?? '').trim()).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right));
}

function dashboardPage<T>(items: T[], page: number, pageSize: number): T[] {
  const start = (page - 1) * pageSize;
  return items.slice(start, start + pageSize);
}

@Component({
  selector: 'app-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppDateInputComponent,
    AppDatePipe,
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    RouterLink,
    SearchableDropdownModule,
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
  @ViewChild('totalClientsDialog') private totalClientsDialog?: TemplateRef<unknown>;
  @ViewChild('totalEmployeesDialog') private totalEmployeesDialog?: TemplateRef<unknown>;
  @ViewChild('totalInvoicesDialog') private totalInvoicesDialog?: TemplateRef<unknown>;
  @ViewChild('totalRevenueDialog') private totalRevenueDialog?: TemplateRef<unknown>;
  @ViewChild('pendingPaymentsDialog') private pendingPaymentsDialog?: TemplateRef<unknown>;

  protected readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly http = inject(HttpClient);
  private readonly billingApi = inject(BillingInvoicingService);
  private readonly clientApprovalsApi = inject(ClientApprovalsService);
  private readonly employeeCrmApi = inject(EmployeeCrmService);
  private readonly dialog = inject(MatDialog);
  private totalClientsDialogRef: MatDialogRef<unknown> | null = null;
  private totalEmployeesDialogRef: MatDialogRef<unknown> | null = null;
  private totalInvoicesDialogRef: MatDialogRef<unknown> | null = null;
  private totalRevenueDialogRef: MatDialogRef<unknown> | null = null;
  private pendingPaymentsDialogRef: MatDialogRef<unknown> | null = null;
  private totalClientsRequest: Subscription | null = null;
  private totalEmployeesRequest: Subscription | null = null;
  private totalInvoicesRequest: Subscription | null = null;
  private totalRevenueRequest: Subscription | null = null;
  private pendingPaymentsRequest: Subscription | null = null;

  readonly clientLoading = signal(false);
  readonly notificationsLoading = signal(false);
  readonly notificationError = signal(false);
  readonly notificationActionError = signal(false);
  readonly notifications = signal<UserNotificationResponse[]>([]);
  readonly clientDashboard = signal<ClientDashboardResponse | null>(null);
  readonly report = signal<AdminOperationsReportResponse | null>(null);
  readonly billingDashboard = signal<BillingDashboard | null>(null);
  readonly revenueTrend = signal<AdminRevenueTrendMonth[]>([]);
  readonly approvalDashboard = signal<ClientApprovalDashboard | null>(null);
  readonly recentInvoices = signal<InvoiceSummary[]>([]);
  readonly reportLoading = signal(false);
  readonly billingLoading = signal(false);
  readonly revenueLoading = signal(false);
  readonly activityLoading = signal(false);
  readonly invoiceLoading = signal(false);
  readonly reportError = signal(false);
  readonly dashboardDetailPageSizeOptions = DASHBOARD_DETAIL_PAGE_SIZE_OPTIONS;
  readonly totalClients = signal<ClientApprovalApplication[]>([]);
  readonly totalClientsCount = signal(0);
  readonly totalClientsPage = signal(1);
  readonly totalClientsPageSize = signal(10);
  readonly totalClientsLoading = signal(false);
  readonly totalClientsError = signal('');
  readonly totalClientsSearch = signal('');
  readonly totalClientsStatusFilter = signal('');
  readonly totalClientsDateFrom = signal('');
  readonly totalClientsDateTo = signal('');
  readonly totalClientsStatuses = computed(() => dashboardStatuses(
    this.totalClients().map(client => client.registrationStatus),
  ));
  readonly filteredTotalClients = computed(() => {
    const status = this.totalClientsStatusFilter();
    const from = this.totalClientsDateFrom();
    const to = this.totalClientsDateTo();
    return this.totalClients().filter(client =>
      matchesDashboardSearch(this.totalClientsSearch(), [
        client.companyName,
        client.clientCode,
        client.contactPersonName,
        client.mobileNumber,
        client.email,
        client.businessCategory,
        client.registrationStatus,
      ]) &&
      (!status || client.registrationStatus === status) &&
      matchesDashboardDateRange(client.registeredAt || client.createdAt, from, to),
    );
  });
  readonly visibleTotalClients = computed(() => dashboardPage(
    this.filteredTotalClients(),
    this.totalClientsPage(),
    this.totalClientsPageSize(),
  ));
  readonly totalEmployees = signal<EmployeeSummary[]>([]);
  readonly totalEmployeesCount = signal(0);
  readonly totalEmployeesPage = signal(1);
  readonly totalEmployeesPageSize = signal(10);
  readonly totalEmployeesLoading = signal(false);
  readonly totalEmployeesError = signal('');
  readonly totalEmployeesSearch = signal('');
  readonly totalEmployeesStatusFilter = signal('');
  readonly totalEmployeesDateFrom = signal('');
  readonly totalEmployeesDateTo = signal('');
  readonly totalEmployeesStatuses = computed(() => dashboardStatuses(
    this.totalEmployees().map(employee => employee.employmentStatus),
  ));
  readonly filteredTotalEmployees = computed(() => {
    const status = this.totalEmployeesStatusFilter();
    const from = this.totalEmployeesDateFrom();
    const to = this.totalEmployeesDateTo();
    return this.totalEmployees().filter(employee =>
      matchesDashboardSearch(this.totalEmployeesSearch(), [
        employee.fullName,
        employee.employeeCode,
        employee.email,
        employee.mobileNumber,
        employee.registrationStatus,
        employee.employmentStatus,
      ]) &&
      (!status || employee.employmentStatus === status) &&
      matchesDashboardDateRange(employee.joiningDate || employee.createdAt, from, to),
    );
  });
  readonly visibleTotalEmployees = computed(() => dashboardPage(
    this.filteredTotalEmployees(),
    this.totalEmployeesPage(),
    this.totalEmployeesPageSize(),
  ));
  readonly totalInvoices = signal<InvoiceSummary[]>([]);
  readonly totalInvoicesCount = signal(0);
  readonly totalInvoicesPage = signal(1);
  readonly totalInvoicesPageSize = signal(10);
  readonly totalInvoicesLoading = signal(false);
  readonly totalInvoicesError = signal('');
  readonly totalInvoicesSearch = signal('');
  readonly totalInvoicesStatusFilter = signal('');
  readonly totalInvoicesDateFrom = signal('');
  readonly totalInvoicesDateTo = signal('');
  readonly totalInvoicesStatuses = computed(() => dashboardStatuses(
    this.totalInvoices().map(invoice => invoice.status),
  ));
  readonly filteredTotalInvoices = computed(() => {
    const status = this.totalInvoicesStatusFilter();
    const from = this.totalInvoicesDateFrom();
    const to = this.totalInvoicesDateTo();
    return this.totalInvoices().filter(invoice =>
      matchesDashboardSearch(this.totalInvoicesSearch(), [
        invoice.invoiceNumber,
        invoice.clientName,
        invoice.status,
        invoice.currencyCode,
        invoice.totalAmount,
        invoice.paidAmount,
        invoice.balanceAmount,
      ]) &&
      (!status || invoice.status === status) &&
      matchesDashboardDateRange(invoice.invoiceDate, from, to),
    );
  });
  readonly visibleTotalInvoices = computed(() => dashboardPage(
    this.filteredTotalInvoices(),
    this.totalInvoicesPage(),
    this.totalInvoicesPageSize(),
  ));
  readonly totalRevenueInvoices = signal<InvoiceSummary[]>([]);
  readonly totalRevenueInvoiceCount = signal(0);
  readonly totalRevenuePage = signal(1);
  readonly totalRevenuePageSize = signal(10);
  readonly totalRevenueLoading = signal(false);
  readonly totalRevenueError = signal('');
  readonly totalRevenueSearch = signal('');
  readonly totalRevenueStatusFilter = signal('');
  readonly totalRevenueDateFrom = signal('');
  readonly totalRevenueDateTo = signal('');
  readonly totalRevenueStatuses = computed(() => dashboardStatuses(
    this.totalRevenueInvoices().map(invoice => invoice.status),
  ));
  readonly filteredTotalRevenueInvoices = computed(() => {
    const status = this.totalRevenueStatusFilter();
    const from = this.totalRevenueDateFrom();
    const to = this.totalRevenueDateTo();
    return this.totalRevenueInvoices().filter(invoice =>
      matchesDashboardSearch(this.totalRevenueSearch(), [
        invoice.invoiceNumber,
        invoice.clientName,
        invoice.status,
        invoice.currencyCode,
        invoice.totalAmount,
        invoice.paidAmount,
        invoice.balanceAmount,
      ]) &&
      (!status || invoice.status === status) &&
      matchesDashboardDateRange(invoice.invoiceDate, from, to),
    );
  });
  readonly visibleTotalRevenueInvoices = computed(() => dashboardPage(
    this.filteredTotalRevenueInvoices(),
    this.totalRevenuePage(),
    this.totalRevenuePageSize(),
  ));
  readonly pendingPayments = signal<OutstandingItem[]>([]);
  readonly pendingPaymentsCount = signal(0);
  readonly pendingPaymentsPage = signal(1);
  readonly pendingPaymentsPageSize = signal(10);
  readonly pendingPaymentsLoading = signal(false);
  readonly pendingPaymentsError = signal('');
  readonly pendingPaymentsSearch = signal('');
  readonly pendingPaymentsStatusFilter = signal('');
  readonly pendingPaymentsDateFrom = signal('');
  readonly pendingPaymentsDateTo = signal('');
  readonly pendingPaymentsStatuses = computed(() => dashboardStatuses(
    this.pendingPayments().map(payment => payment.status),
  ));
  readonly filteredPendingPayments = computed(() => {
    const status = this.pendingPaymentsStatusFilter();
    const from = this.pendingPaymentsDateFrom();
    const to = this.pendingPaymentsDateTo();
    return this.pendingPayments().filter(payment =>
      matchesDashboardSearch(this.pendingPaymentsSearch(), [
        payment.invoiceNumber,
        payment.clientName,
        payment.status,
        payment.currencyCode,
        payment.invoiceAmount,
        payment.paidAmount,
        payment.balanceAmount,
      ]) &&
      (!status || payment.status === status) &&
      matchesDashboardDateRange(payment.dueDate, from, to),
    );
  });
  readonly visiblePendingPayments = computed(() => dashboardPage(
    this.filteredPendingPayments(),
    this.pendingPaymentsPage(),
    this.pendingPaymentsPageSize(),
  ));
  readonly billingError = signal(false);
  readonly revenueError = signal(false);
  readonly activityError = signal(false);
  readonly invoiceError = signal(false);
  readonly selectedRevenueCurrency = signal('INR');
  readonly selectedRevenueMonths = signal(6);
  readonly revenueCurrencies = computed(() =>
    [...new Set(this.revenueTrend().map(item => item.currencyCode))].sort(),
  );
  readonly revenueMonths = computed<RevenueChartMonth[]>(() => {
    const currency = this.selectedRevenueCurrency();
    const months = this.selectedRevenueMonths();
    const values = this.revenueTrend();
    const today = new Date();
    return Array.from({ length: months }, (_, index) => {
      const monthDate = new Date(Date.UTC(
        today.getUTCFullYear(),
        today.getUTCMonth() - months + 1 + index,
        1,
      ));
      const year = monthDate.getUTCFullYear();
      const month = monthDate.getUTCMonth() + 1;
      const item = values.find(value =>
        value.year === year && value.month === month && value.currencyCode === currency,
      );
      return {
        year,
        month,
        label: new Intl.DateTimeFormat('en', {
          month: 'short',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(monthDate),
        invoicedTotal: item?.invoicedTotal ?? 0,
        paymentsReceived: item?.paymentsReceived ?? 0,
      };
    });
  });
  readonly revenueAxisMaximum = computed(() => {
    const values = this.revenueMonths().flatMap(item => [item.invoicedTotal, item.paymentsReceived]);
    const roughStep = Math.max(...values, 1) / 3;
    const magnitude = 10 ** Math.floor(Math.log10(roughStep));
    const normalizedStep = roughStep / magnitude;
    const stepMultiplier = normalizedStep <= 1 ? 1 : normalizedStep <= 2 ? 2 : normalizedStep <= 5 ? 5 : 10;
    return stepMultiplier * magnitude * 3;
  });
  readonly recentActivities = computed(() =>
    (this.approvalDashboard()?.recentActivities ?? []).slice(0, 4),
  );
  readonly outstandingEntries = computed(() =>
    Object.entries(this.billingDashboard()?.outstandingByCurrency ?? {})
      .filter(([, amount]) => amount > 0)
      .map(([currency, amount]) => ({ currency, amount })),
  );
  readonly billingBreakdownAvailable = computed(() => {
    const dashboard = this.billingDashboard();
    return dashboard !== null &&
      Number.isFinite(dashboard.paidInvoices) &&
      Number.isFinite(dashboard.partiallyPaidInvoices) &&
      Number.isFinite(dashboard.pendingInvoices) &&
      Number.isFinite(dashboard.overdueInvoices);
  });
  readonly billingStatusSegments = computed<BillingStatusSegment[]>(() => {
    const dashboard = this.billingDashboard();
    const counts = [
      { label: 'Paid', count: dashboard?.paidInvoices ?? 0, color: '#1676e6' },
      { label: 'Partially Paid', count: dashboard?.partiallyPaidInvoices ?? 0, color: '#f39b00' },
      { label: 'Pending', count: dashboard?.pendingInvoices ?? 0, color: '#f05252' },
      { label: 'Overdue', count: dashboard?.overdueInvoices ?? 0, color: '#788aa9' },
    ];
    const total = dashboard?.issuedInvoices ?? 0;
    const percentages = counts.map(item => total ? Math.round((item.count / total) * 100) : 0);
    if (total) {
      const largestIndex = counts.reduce(
        (largest, item, index) => item.count > counts[largest].count ? index : largest,
        0,
      );
      percentages[largestIndex] += 100 - percentages.reduce((sum, percentage) => sum + percentage, 0);
    }

    return counts.map((item, index) => ({
      ...item,
      percentage: percentages[index],
    }));
  });
  readonly actionItems = computed<DashboardAction[]>(() => {
    const items: DashboardAction[] = [];
    const approvals = this.approvalDashboard();
    const billing = this.billingDashboard();
    if (approvals?.pendingApprovals) {
      items.push({
        label: 'Review client approvals',
        detail: 'Client applications awaiting review',
        count: approvals.pendingApprovals,
        icon: 'fact_check',
        route: '/registrations',
        tone: 'blue',
      });
    }
    if (approvals?.documentsPending) {
      items.push({
        label: 'Verify client documents',
        detail: 'Documents pending verification',
        count: approvals.documentsPending,
        icon: 'folder_open',
        route: '/registrations',
        tone: 'amber',
      });
    }
    if (billing?.awaitingApproval) {
      items.push({
        label: 'Approve billings',
        detail: 'Billing records awaiting approval',
        count: billing.awaitingApproval,
        icon: 'pending_actions',
        route: '/billing-invoicing',
        tone: 'amber',
      });
    }
    if (billing?.overdueInvoices) {
      items.push({
        label: 'Follow up overdue invoices',
        detail: 'Invoices past their due date',
        count: billing.overdueInvoices,
        icon: 'event_busy',
        route: '/billing-invoicing',
        tone: 'red',
      });
    }
    return items;
  });
  readonly moduleLinks: DashboardModuleLink[] = [
    { label: 'Create Billing', icon: 'post_add', route: '/billing-invoicing', tone: 'blue' },
    { label: 'Generate Invoice', icon: 'request_quote', route: '/billing-invoicing', tone: 'green' },
    { label: 'View Invoices', icon: 'receipt_long', route: '/billing-invoicing', tone: 'violet' },
    { label: 'Payments', icon: 'credit_card', route: '/billing-invoicing', tone: 'cyan' },
    { label: 'Client Management', icon: 'groups', route: '/client-management/overview', tone: 'blue' },
    { label: 'Employee Management', icon: 'badge', route: '/crm/employees', tone: 'amber' },
    { label: 'Job Management', icon: 'work', route: '/job-management', tone: 'violet' },
    { label: 'Reports', icon: 'bar_chart', route: '/reports-analytics', tone: 'green' },
  ];
  readonly outstandingAmount = computed(() =>
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(this.clientDashboard()?.outstandingAmount ?? 0),
  );
  readonly clientInitials = computed(() => {
    const name = this.clientDashboard()?.companyName?.trim();
    if (!name) {
      return 'ER';
    }

    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('');
  });

  ngOnInit(): void {
    if (this.auth.userRoles().includes('Client')) {
      this.loadClientDashboard();
      this.loadNotifications();
    } else if (this.auth.canManageClientAccounts()) {
      this.loadAdminDashboard();
    }
  }

  loadAdminDashboard(): void {
    this.loadAdminReport();
    this.loadBillingDashboard();
    this.loadRevenueTrend();
    this.loadApprovalDashboard();
    this.loadRecentInvoices();
  }

  loadAdminReport(): void {
    this.reportLoading.set(true);
    this.reportError.set(false);
    this.http
      .get<AdminOperationsReportResponse>('/api/v1/admin/reports')
      .pipe(finalize(() => this.reportLoading.set(false)))
      .subscribe({
        next: report => this.report.set(report),
        error: () => this.reportError.set(true),
      });
  }

  loadBillingDashboard(): void {
    this.billingLoading.set(true);
    this.billingError.set(false);
    this.billingApi
      .getDashboard()
      .pipe(finalize(() => this.billingLoading.set(false)))
      .subscribe({
        next: dashboard => this.billingDashboard.set(dashboard),
        error: () => this.billingError.set(true),
      });
  }

  loadRevenueTrend(months = this.selectedRevenueMonths()): void {
    this.revenueLoading.set(true);
    this.revenueError.set(false);
    this.http
      .get<AdminRevenueTrendMonth[]>('/api/v1/admin/reports/revenue-trend', { params: { months } })
      .pipe(finalize(() => this.revenueLoading.set(false)))
      .subscribe({
        next: trend => {
          const normalized = (Array.isArray(trend) ? trend : []).map(item => ({
            year: Number(item.year),
            month: Number(item.month),
            currencyCode: item.currencyCode || 'INR',
            invoicedTotal: Number(item.invoicedTotal ?? 0),
            paymentsReceived: Number(item.paymentsReceived ?? 0),
          }));
          this.revenueTrend.set(normalized);
          const currencies = [...new Set(trend.map(item => item.currencyCode))];
          if (currencies.length && !currencies.includes(this.selectedRevenueCurrency())) {
            this.selectedRevenueCurrency.set(currencies[0]);
          }
        },
        error: () => this.revenueError.set(true),
      });
  }

  loadApprovalDashboard(): void {
    this.activityLoading.set(true);
    this.activityError.set(false);
    this.clientApprovalsApi
      .getDashboard()
      .pipe(finalize(() => this.activityLoading.set(false)))
      .subscribe({
        next: dashboard => this.approvalDashboard.set(dashboard),
        error: () => this.activityError.set(true),
      });
  }

  loadRecentInvoices(): void {
    this.invoiceLoading.set(true);
    this.invoiceError.set(false);
    this.billingApi
      .getInvoices(1, 5, '', '', '', 'invoiceDate')
      .pipe(finalize(() => this.invoiceLoading.set(false)))
      .subscribe({
        next: result => this.recentInvoices.set(Array.isArray(result?.items) ? result.items : []),
        error: () => this.invoiceError.set(true),
      });
  }

  openTotalClientsDialog(): void {
    this.totalClientsRequest?.unsubscribe();
    this.totalClientsRequest = null;
    this.totalClientsDialogRef?.close();
    this.totalClients.set([]);
    this.totalClientsCount.set(0);
    this.totalClientsPage.set(1);
    this.totalClientsSearch.set('');
    this.totalClientsStatusFilter.set('');
    this.totalClientsDateFrom.set('');
    this.totalClientsDateTo.set('');
    this.totalClientsError.set('');

    if (this.totalClientsDialog) {
      this.totalClientsDialogRef = this.dialog.open(this.totalClientsDialog, {
        ariaLabelledBy: 'total-clients-details-title',
        maxHeight: '90vh',
        maxWidth: '94vw',
        panelClass: ['app-details-dialog-panel', 'total-clients-details-dialog-panel'],
        width: 'min(760px, calc(100vw - 32px))',
      });
    }

    this.loadTotalClients();
  }

  totalClientsPageCount(): number {
    return Math.max(1, Math.ceil(this.filteredTotalClients().length / this.totalClientsPageSize()));
  }

  changeTotalClientsPage(page: number): void {
    if (page < 1 || page > this.totalClientsPageCount()) return;
    this.totalClientsPage.set(page);
  }

  setTotalClientsPageSize(pageSize: number): void {
    this.updateDashboardDetailPageSize(pageSize, this.totalClientsPageSize, this.totalClientsPage);
  }

  setTotalClientsSearch(search: string): void {
    this.totalClientsSearch.set(search);
    this.totalClientsPage.set(1);
  }

  setTotalClientsStatusFilter(status: string): void {
    this.totalClientsStatusFilter.set(status);
    this.totalClientsPage.set(1);
  }

  setTotalClientsDateFrom(value: string): void {
    this.totalClientsDateFrom.set(value);
    this.totalClientsPage.set(1);
  }

  setTotalClientsDateTo(value: string): void {
    this.totalClientsDateTo.set(value);
    this.totalClientsPage.set(1);
  }

  loadTotalClients(): void {
    this.totalClientsRequest?.unsubscribe();
    this.totalClientsLoading.set(true);
    this.totalClientsError.set('');
    this.totalClientsRequest = loadAllDashboardPages((page, pageSize) =>
      this.clientApprovalsApi.getApplications({
        page,
        pageSize,
        sortBy: 'registeredAt',
        sortDescending: true,
      }),
    ).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.totalClientsLoading.set(false)),
    ).subscribe({
      next: items => {
        this.totalClients.set(items);
        this.totalClientsCount.set(items.length);
      },
      error: () => this.totalClientsError.set('Could not load client details. Please try again.'),
    });
  }

  openTotalEmployeesDialog(): void {
    this.totalEmployeesRequest?.unsubscribe();
    this.totalEmployeesDialogRef?.close();
    this.totalEmployees.set([]);
    this.totalEmployeesCount.set(0);
    this.totalEmployeesPage.set(1);
    this.totalEmployeesSearch.set('');
    this.totalEmployeesStatusFilter.set('');
    this.totalEmployeesDateFrom.set('');
    this.totalEmployeesDateTo.set('');
    this.totalEmployeesError.set('');
    if (this.totalEmployeesDialog) {
      this.totalEmployeesDialogRef = this.dialog.open(this.totalEmployeesDialog, {
        ariaLabel: 'Total employee details',
        maxHeight: '90vh',
        maxWidth: '95vw',
        panelClass: 'app-details-dialog-panel',
        width: '760px',
      });
    }
    this.loadTotalEmployees();
  }

  loadTotalEmployees(): void {
    this.totalEmployeesRequest?.unsubscribe();
    this.totalEmployeesLoading.set(true);
    this.totalEmployeesError.set('');
    this.totalEmployeesRequest = loadAllDashboardPages((page, pageSize) =>
      this.employeeCrmApi.searchEmployees('', '', page, pageSize),
    ).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.totalEmployeesLoading.set(false)),
    ).subscribe({
      next: items => {
        this.totalEmployees.set(items);
        this.totalEmployeesCount.set(items.length);
      },
      error: () => this.totalEmployeesError.set('Could not load employee details. Please try again.'),
    });
  }

  totalEmployeesPageCount(): number {
    return Math.max(1, Math.ceil(this.filteredTotalEmployees().length / this.totalEmployeesPageSize()));
  }

  changeTotalEmployeesPage(page: number): void {
    if (page < 1 || page > this.totalEmployeesPageCount()) return;
    this.totalEmployeesPage.set(page);
  }

  setTotalEmployeesPageSize(pageSize: number): void {
    this.updateDashboardDetailPageSize(pageSize, this.totalEmployeesPageSize, this.totalEmployeesPage);
  }

  setTotalEmployeesSearch(search: string): void {
    this.totalEmployeesSearch.set(search);
    this.totalEmployeesPage.set(1);
  }

  setTotalEmployeesStatusFilter(status: string): void {
    this.totalEmployeesStatusFilter.set(status);
    this.totalEmployeesPage.set(1);
  }

  setTotalEmployeesDateFrom(value: string): void {
    this.totalEmployeesDateFrom.set(value);
    this.totalEmployeesPage.set(1);
  }

  setTotalEmployeesDateTo(value: string): void {
    this.totalEmployeesDateTo.set(value);
    this.totalEmployeesPage.set(1);
  }

  openTotalInvoicesDialog(): void {
    this.totalInvoicesRequest?.unsubscribe();
    this.totalInvoicesDialogRef?.close();
    this.totalInvoices.set([]);
    this.totalInvoicesCount.set(0);
    this.totalInvoicesPage.set(1);
    this.totalInvoicesSearch.set('');
    this.totalInvoicesStatusFilter.set('');
    this.totalInvoicesDateFrom.set('');
    this.totalInvoicesDateTo.set('');
    this.totalInvoicesError.set('');
    if (this.totalInvoicesDialog) {
      this.totalInvoicesDialogRef = this.dialog.open(this.totalInvoicesDialog, {
        ariaLabel: 'Total invoice details',
        maxHeight: '90vh',
        maxWidth: '95vw',
        panelClass: 'app-details-dialog-panel',
        width: '760px',
      });
    }
    this.loadTotalInvoices();
  }

  loadTotalInvoices(): void {
    this.totalInvoicesRequest?.unsubscribe();
    this.totalInvoicesLoading.set(true);
    this.totalInvoicesError.set('');
    this.totalInvoicesRequest = loadAllDashboardPages((page, pageSize) =>
      this.billingApi.getInvoices(page, pageSize, '', '', '', 'invoiceDate'),
    ).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.totalInvoicesLoading.set(false)),
    ).subscribe({
      next: items => {
        this.totalInvoices.set(items);
        this.totalInvoicesCount.set(items.length);
      },
      error: () => this.totalInvoicesError.set('Could not load invoice details. Please try again.'),
    });
  }

  totalInvoicesPageCount(): number {
    return Math.max(1, Math.ceil(this.filteredTotalInvoices().length / this.totalInvoicesPageSize()));
  }

  changeTotalInvoicesPage(page: number): void {
    if (page < 1 || page > this.totalInvoicesPageCount()) return;
    this.totalInvoicesPage.set(page);
  }

  setTotalInvoicesPageSize(pageSize: number): void {
    this.updateDashboardDetailPageSize(pageSize, this.totalInvoicesPageSize, this.totalInvoicesPage);
  }

  setTotalInvoicesSearch(search: string): void {
    this.totalInvoicesSearch.set(search);
    this.totalInvoicesPage.set(1);
  }

  setTotalInvoicesStatusFilter(status: string): void {
    this.totalInvoicesStatusFilter.set(status);
    this.totalInvoicesPage.set(1);
  }

  setTotalInvoicesDateFrom(value: string): void {
    this.totalInvoicesDateFrom.set(value);
    this.totalInvoicesPage.set(1);
  }

  setTotalInvoicesDateTo(value: string): void {
    this.totalInvoicesDateTo.set(value);
    this.totalInvoicesPage.set(1);
  }

  openTotalRevenueDialog(): void {
    this.totalRevenueRequest?.unsubscribe();
    this.totalRevenueDialogRef?.close();
    this.totalRevenueInvoices.set([]);
    this.totalRevenueInvoiceCount.set(0);
    this.totalRevenuePage.set(1);
    this.totalRevenueSearch.set('');
    this.totalRevenueStatusFilter.set('');
    this.totalRevenueDateFrom.set('');
    this.totalRevenueDateTo.set('');
    this.totalRevenueError.set('');
    if (this.totalRevenueDialog) {
      this.totalRevenueDialogRef = this.dialog.open(this.totalRevenueDialog, {
        ariaLabel: 'Total revenue details',
        maxHeight: '90vh',
        maxWidth: '95vw',
        panelClass: 'app-details-dialog-panel',
        width: '760px',
      });
    }
    this.loadTotalRevenueInvoices();
  }

  loadTotalRevenueInvoices(): void {
    this.totalRevenueRequest?.unsubscribe();
    this.totalRevenueLoading.set(true);
    this.totalRevenueError.set('');
    this.totalRevenueRequest = loadAllDashboardPages((page, pageSize) =>
      this.billingApi.getInvoices(page, pageSize, '', '', '', 'invoiceDate'),
    ).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.totalRevenueLoading.set(false)),
    ).subscribe({
      next: items => {
        this.totalRevenueInvoices.set(items);
        this.totalRevenueInvoiceCount.set(items.length);
      },
      error: () => this.totalRevenueError.set('Could not load revenue details. Please try again.'),
    });
  }

  totalRevenuePageCount(): number {
    return Math.max(1, Math.ceil(this.filteredTotalRevenueInvoices().length / this.totalRevenuePageSize()));
  }

  changeTotalRevenuePage(page: number): void {
    if (page < 1 || page > this.totalRevenuePageCount()) return;
    this.totalRevenuePage.set(page);
  }

  setTotalRevenuePageSize(pageSize: number): void {
    this.updateDashboardDetailPageSize(pageSize, this.totalRevenuePageSize, this.totalRevenuePage);
  }

  setTotalRevenueSearch(search: string): void {
    this.totalRevenueSearch.set(search);
    this.totalRevenuePage.set(1);
  }

  setTotalRevenueStatusFilter(status: string): void {
    this.totalRevenueStatusFilter.set(status);
    this.totalRevenuePage.set(1);
  }

  setTotalRevenueDateFrom(value: string): void {
    this.totalRevenueDateFrom.set(value);
    this.totalRevenuePage.set(1);
  }

  setTotalRevenueDateTo(value: string): void {
    this.totalRevenueDateTo.set(value);
    this.totalRevenuePage.set(1);
  }

  openPendingPaymentsDialog(): void {
    this.pendingPaymentsRequest?.unsubscribe();
    this.pendingPaymentsDialogRef?.close();
    this.pendingPayments.set([]);
    this.pendingPaymentsCount.set(0);
    this.pendingPaymentsPage.set(1);
    this.pendingPaymentsSearch.set('');
    this.pendingPaymentsStatusFilter.set('');
    this.pendingPaymentsDateFrom.set('');
    this.pendingPaymentsDateTo.set('');
    this.pendingPaymentsError.set('');
    if (this.pendingPaymentsDialog) {
      this.pendingPaymentsDialogRef = this.dialog.open(this.pendingPaymentsDialog, {
        ariaLabel: 'Pending payments details',
        maxHeight: '90vh',
        maxWidth: '95vw',
        panelClass: 'app-details-dialog-panel',
        width: '760px',
      });
    }
    this.loadPendingPayments();
  }

  loadPendingPayments(): void {
    this.pendingPaymentsRequest?.unsubscribe();
    this.pendingPaymentsLoading.set(true);
    this.pendingPaymentsError.set('');
    this.pendingPaymentsRequest = loadAllDashboardPages((page, pageSize) =>
      this.billingApi.getOutstanding(page, pageSize, ''),
    ).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.pendingPaymentsLoading.set(false)),
    ).subscribe({
      next: items => {
        this.pendingPayments.set(items);
        this.pendingPaymentsCount.set(items.length);
      },
      error: () => this.pendingPaymentsError.set('Could not load pending payment details. Please try again.'),
    });
  }

  pendingPaymentsPageCount(): number {
    return Math.max(1, Math.ceil(this.filteredPendingPayments().length / this.pendingPaymentsPageSize()));
  }

  changePendingPaymentsPage(page: number): void {
    if (page < 1 || page > this.pendingPaymentsPageCount()) return;
    this.pendingPaymentsPage.set(page);
  }

  setPendingPaymentsPageSize(pageSize: number): void {
    this.updateDashboardDetailPageSize(pageSize, this.pendingPaymentsPageSize, this.pendingPaymentsPage);
  }

  setPendingPaymentsSearch(search: string): void {
    this.pendingPaymentsSearch.set(search);
    this.pendingPaymentsPage.set(1);
  }

  setPendingPaymentsStatusFilter(status: string): void {
    this.pendingPaymentsStatusFilter.set(status);
    this.pendingPaymentsPage.set(1);
  }

  setPendingPaymentsDateFrom(value: string): void {
    this.pendingPaymentsDateFrom.set(value);
    this.pendingPaymentsPage.set(1);
  }

  setPendingPaymentsDateTo(value: string): void {
    this.pendingPaymentsDateTo.set(value);
    this.pendingPaymentsPage.set(1);
  }

  private updateDashboardDetailPageSize(
    pageSize: number,
    pageSizeSignal: WritableSignal<number>,
    pageSignal: WritableSignal<number>,
  ): void {
    if (!DASHBOARD_DETAIL_PAGE_SIZE_OPTIONS.includes(pageSize)) return;
    pageSizeSignal.set(pageSize);
    pageSignal.set(1);
  }

  loadNotifications(): void {
    this.notificationsLoading.set(true);
    this.notificationError.set(false);
    this.auth
      .getRecentNotifications()
      .pipe(finalize(() => this.notificationsLoading.set(false)))
      .subscribe({
        next: (items) => this.notifications.set(items),
        error: () => this.notificationError.set(true),
      });
  }

  markNotificationRead(notification: UserNotificationResponse): void {
    this.notificationActionError.set(false);
    this.auth.markNotificationAsRead(notification.id).subscribe({
      next: () => this.notifications.update((items) =>
        items.map((item) =>
          item.id === notification.id
            ? { ...item, readAt: new Date().toISOString() }
            : item,
        ),
      ),
      error: () => this.notificationActionError.set(true),
    });
  }

  loadClientDashboard(): void {
    this.clientLoading.set(true);
    this.http
      .get<ClientDashboardResponse>('/api/v1/clients/dashboard')
      .pipe(finalize(() => this.clientLoading.set(false)))
      .subscribe({
        next: (dashboard) => this.clientDashboard.set(dashboard),
        error: () => this.clientDashboard.set(null),
      });
  }

  outstandingSummary(): string {
    const entries = this.outstandingEntries();
    if (!entries.length) {
      return this.billingDashboard() ? '0' : '—';
    }
    if (entries.length > 1) {
      return `${entries.length} currencies`;
    }
    return this.formatAmount(entries[0].amount, entries[0].currency);
  }

  formatAmount(amount: number, currency: string): string {
    const safeAmount = Number.isFinite(Number(amount)) ? Number(amount) : 0;
    return `${currency} ${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(safeAmount)}`;
  }

  formatChartAmount(amount: number): string {
    return new Intl.NumberFormat('en-IN', {
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(amount);
  }

  onRevenueCurrencyChange(event: Event): void {
    if (event.target instanceof HTMLSelectElement) {
      this.selectedRevenueCurrency.set(event.target.value);
    }
  }

  onRevenuePeriodChange(event: Event): void {
    if (!(event.target instanceof HTMLSelectElement)) {
      return;
    }

    const months = Number(event.target.value);
    if (![3, 6, 12].includes(months)) {
      return;
    }

    this.selectedRevenueMonths.set(months);
    this.loadRevenueTrend(months);
  }

  chartX(index: number): number {
    const monthCount = this.revenueMonths().length;
    return 22 + index * (456 / Math.max(monthCount - 1, 1));
  }

  chartY(value: number): number {
    return 164 - (value / this.revenueAxisMaximum()) * 144;
  }

  chartPoints(metric: 'invoicedTotal' | 'paymentsReceived'): string {
    return this.revenueMonths()
      .map((month, index) => `${this.chartX(index)},${this.chartY(month[metric])}`)
      .join(' ');
  }

  chartAreaPoints(metric: 'invoicedTotal' | 'paymentsReceived'): string {
    const points = this.chartPoints(metric);
    return `22,164 ${points} 478,164`;
  }

  billingDonutGradient(): string {
    const total = this.billingDashboard()?.issuedInvoices ?? 0;
    if (total === 0) {
      return '#e5edf6';
    }

    let position = 0;
    const stops = this.billingStatusSegments()
      .filter(segment => segment.count > 0)
      .map(segment => {
        const start = position;
        position += (segment.count / total) * 100;
        return `${segment.color} ${start}% ${position}%`;
      });
    return stops.length ? `conic-gradient(${stops.join(', ')})` : '#e5edf6';
  }

  activityIcon(action: string): string {
    const value = action.toLowerCase();
    if (value.includes('approv')) return 'task_alt';
    if (value.includes('document')) return 'description';
    if (value.includes('clarif')) return 'chat';
    return 'history';
  }

  activityTone(index: number): string {
    return ['activity-blue', 'activity-green', 'activity-violet', 'activity-amber'][index % 4];
  }
}
