import { HttpClient } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal, TemplateRef, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import {
  MatDialog,
  MatDialogConfig,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';
import { PermissionsService } from '../../core/permissions.service';
import { AppDateInputComponent } from '../../core/app-date-input.component';
import { AppDatePipe } from '../../core/app-date.pipe';
import { NotificationService } from '../../core/notification.service';
import {
  AttendanceDashboard,
  AttendanceReportPage,
  AttendanceReportRow,
  AttendanceTrendPoint,
} from '../../core/attendance.models';

interface AttendanceEmployeeOption {
  employeeId: string;
  employeeName: string;
  employeeCode: string;
}

interface ReportMetricStyle {
  label: string;
  icon: string;
  tone: 'blue' | 'violet' | 'green' | 'cyan' | 'indigo' | 'amber' | 'teal' | 'red' | 'pink';
}

const REPORT_METRIC_STYLES: Record<string, ReportMetricStyle> = {
  clients: { label: 'Clients', icon: 'business', tone: 'blue' },
  employees: { label: 'Employees', icon: 'groups', tone: 'violet' },
  publishedJobs: { label: 'Published Jobs', icon: 'work', tone: 'green' },
  jobApplications: { label: 'Job Applications', icon: 'assignment_ind', tone: 'cyan' },
  manpowerRequirements: { label: 'Manpower Requirements', icon: 'group_add', tone: 'teal' },
  activeAssignments: { label: 'Active Assignments', icon: 'assignment_turned_in', tone: 'green' },
  billingRecords: { label: 'Billing Records', icon: 'receipt_long', tone: 'blue' },
  invoices: { label: 'Invoices', icon: 'request_quote', tone: 'violet' },
  invoicedTotal: { label: 'Invoiced Total', icon: 'payments', tone: 'amber' },
  recordedPayments: { label: 'Recorded Payments', icon: 'paid', tone: 'green' },
  safetySlips: { label: 'Safety Slips', icon: 'health_and_safety', tone: 'red' },
  performanceSheets: { label: 'Performance Sheets', icon: 'monitoring', tone: 'indigo' },
  referrals: { label: 'Referrals', icon: 'redeem', tone: 'pink' },
};

@Component({
  selector: 'app-operations-management',
  imports: [
    MatButtonModule,
    MatDialogModule,
    NgTemplateOutlet,
    AppDateInputComponent,
    AppDatePipe,
    FormsModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatSelectModule,
    SearchableDropdownModule,
    ReactiveFormsModule,
  ],
  templateUrl: './operations-management.component.html',
  styleUrl: './operations-management.component.scss',
})
export class OperationsManagementComponent {
  @ViewChild('editorForm') private editorForm!: TemplateRef<unknown>;
  @ViewChild('reportInvoiceDialog') private reportInvoiceDialog!: TemplateRef<unknown>;

  private readonly route = inject(ActivatedRoute);
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly permissions = inject(PermissionsService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  private editorDialogRef: MatDialogRef<unknown> | null = null;
  private reportInvoiceDialogRef: MatDialogRef<unknown> | null = null;
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly editorOpen = signal(false);
  protected readonly records = signal<any[]>([]);
  protected readonly attendanceDashboard = signal<AttendanceDashboard | null>(null);
  protected readonly dashboardLoading = signal(false);
  protected readonly attendanceEmployees = signal<AttendanceEmployeeOption[]>([]);
  protected readonly attendanceEmployeesLoading = signal(false);
  protected readonly attendanceEmployeesError = signal('');
  protected readonly reportLoading = signal(false);
  protected readonly reportError = signal('');
  protected readonly reportRows = signal<AttendanceReportRow[]>([]);
  protected readonly reportTotalCount = signal(0);
  protected readonly reportPage = signal(1);
  protected readonly employeeSearch = signal('');
  protected readonly attendanceStatusFilter = signal('');
  protected readonly selectedAttendanceDate = signal(this.localDateString(new Date()));
  protected readonly attendanceCalendarMonth = signal(
    new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  protected readonly calendarWeekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  private readonly attendancePageSize = 25;
  protected readonly filteredAttendanceRows = computed(() => {
    const search = this.employeeSearch().trim().toLowerCase();
    const status = this.attendanceStatusFilter();
    return this.reportRows().filter(item =>
      (!status || item.status === status) &&
      (!search ||
        item.employeeName.toLowerCase().includes(search) ||
        item.employeeCode.toLowerCase().includes(search)),
    );
  });
  protected readonly calendarMonthLabel = computed(() =>
    new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' })
      .format(this.attendanceCalendarMonth()),
  );
  protected readonly calendarDays = computed(() => {
    const month = this.attendanceCalendarMonth();
    const firstOfMonth = new Date(month.getFullYear(), month.getMonth(), 1);
    const mondayOffset = (firstOfMonth.getDay() + 6) % 7;
    const gridStart = new Date(
      firstOfMonth.getFullYear(),
      firstOfMonth.getMonth(),
      1 - mondayOffset,
    );
    const today = this.localDateString(new Date());
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(
        gridStart.getFullYear(),
        gridStart.getMonth(),
        gridStart.getDate() + index,
      );
      const dateValue = this.localDateString(date);
      return {
        date: dateValue,
        dayOfMonth: date.getDate(),
        inCurrentMonth: date.getMonth() === month.getMonth(),
        isToday: dateValue === today,
      };
    });
  });
  protected readonly relatedRecords = signal<any[]>([]);
  protected readonly relatedKind = signal('');
  protected readonly relatedTitle = signal('');
  protected readonly correctionSearch = signal('');
  protected readonly correctionStatusFilter = signal<'All' | 'Pending' | 'Approved' | 'Rejected'>('All');
  protected readonly correctionPageIndex = signal(0);
  protected readonly correctionPageSize = signal(10);
  protected readonly filteredCorrections = computed(() => {
    const query = this.correctionSearch().trim().toLowerCase();
    const status = this.correctionStatusFilter();
    return this.relatedRecords().filter(item =>
      (status === 'All' || item.status === status) &&
      (!query || [
        item.employeeName,
        item.employeeCode,
        item.reason,
        item.attendanceDate,
        item.status,
      ].some(value => String(value ?? '').toLowerCase().includes(query))),
    );
  });
  protected readonly visibleRelatedRecords = computed(() => {
    if (this.relatedKind() !== 'corrections') return this.relatedRecords();
    const start = this.correctionPageIndex() * this.correctionPageSize();
    return this.filteredCorrections().slice(start, start + this.correctionPageSize());
  });
  protected readonly editorMode = signal<'create' | 'invoice' | 'payment' | 'assignment'>('create');
  private readonly selectedRecord = signal<any | null>(null);
  protected readonly moduleKey = signal('job-management');
  protected readonly title = signal('Job Management');
  protected readonly description = signal('');
  protected readonly icon = signal('work');

  protected readonly form = this.fb.group({
    jobTitle: [''],
    description: [''],
    location: [''],
    vacancyCount: [1, Validators.required],
    employmentType: ['Full-Time'],
    employeeId: [''],
    attendanceDate: [''],
    checkInTime: [''],
    checkOutTime: [''],
    workingHours: [''],
    status: ['Draft'],
    remarks: [''],
    clientId: [''],
    jobRole: [''],
    requiredCount: [1],
    workLocation: [''],
    shiftDetails: [''],
    periodStart: [''],
    periodEnd: [''],
    billingRecordId: [''],
    invoiceDate: [''],
    dueDate: [''],
    currencyCode: ['USD'],
    subtotal: [0],
    taxTotal: [0],
    discountTotal: [0],
    paymentAmount: [0],
    paymentDate: [''],
    paymentMethod: [''],
    referenceNumber: [''],
    paymentNotes: [''],
    assignmentStart: [''],
    assignmentEnd: [''],
  });

  constructor() {
    this.form.controls.checkInTime.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.updateAttendanceHours());
    this.form.controls.checkOutTime.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.updateAttendanceHours());
    this.permissions.load().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      error: () => this.error.set('Unable to load your permissions.'),
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const key = params.get('moduleKey') ?? 'job-management';
      this.moduleKey.set(key);
      this.configure(key);
      this.load();
    });
  }

  createLabel(): string {
    return this.moduleKey() === 'job-management' ? 'Create job posting'
      : this.moduleKey() === 'attendance-management' ? 'Add attendance'
      : this.moduleKey() === 'manpower-management' ? 'Create requirement'
      : 'Create billing';
  }

  editorTitle(): string {
    return this.editorMode() === 'invoice' ? 'Create invoice'
      : this.editorMode() === 'payment' ? 'Record invoice payment'
      : this.editorMode() === 'assignment' ? 'Assign employee'
      : this.createLabel();
  }

  can(permission: string): boolean {
    return this.permissions.loaded() && this.permissions.allows(permission);
  }

  canCreate(): boolean {
    const permission = this.moduleKey() === 'job-management' ? 'JobPosting.Create'
      : this.moduleKey() === 'attendance-management' ? 'Attendance.Create'
      : this.moduleKey() === 'manpower-management' ? 'Manpower.Create'
      : this.moduleKey() === 'billing-invoicing' ? 'Billing.Create'
      : '';
    return !!permission && this.can(permission);
  }

  protected attendanceEmployeeName(): string {
    const employeeId = this.form.controls.employeeId.value;
    return this.attendanceEmployees().find(employee => employee.employeeId === employeeId)?.employeeName ?? '';
  }

  canReviewApplication(status: string): boolean {
    return status !== 'Rejected' && status !== 'Joined' && (
      this.can('JobApplication.Update') || this.can('JobApplication.Approve') || this.can('JobApplication.Reject')
    );
  }

  showApplications(job: any): void {
    this.selectedRecord.set(job);
    this.relatedKind.set('applications');
    this.relatedTitle.set(`Applications for ${job.jobTitle}`);
    this.loadRelated(`/api/v1/admin/jobs/${job.id}/applications`);
  }

  showAssignments(requirement: any): void {
    this.selectedRecord.set(requirement);
    this.relatedKind.set('assignments');
    this.relatedTitle.set(`Assignments for ${requirement.jobRole}`);
    this.loadRelated('/api/v1/admin/assignments', item => item.manpowerRequirementId === requirement.id);
  }

  showInvoices(): void {
    this.relatedKind.set('invoices');
    this.relatedTitle.set('Invoices');
    this.loadRelated('/api/v1/admin/invoices');
  }

  openReportInvoiceDialog(record: any): void {
    if (record?.id !== 'invoices' || this.reportInvoiceDialogRef) return;
    this.showInvoices();
    this.reportInvoiceDialogRef = this.dialog.open(this.reportInvoiceDialog, {
      ariaLabelledBy: 'report-invoice-dialog-title',
      width: 'min(960px, 94vw)',
      maxWidth: '94vw',
    });
    const dialogRef = this.reportInvoiceDialogRef;
    dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.reportInvoiceDialogRef === dialogRef) {
        this.reportInvoiceDialogRef = null;
        this.relatedKind.set('');
      }
    });
  }

  showPayments(invoice: any): void {
    this.relatedKind.set('payments');
    this.relatedTitle.set(`Payments for ${invoice.invoiceNumber}`);
    this.loadRelated(`/api/v1/admin/invoices/${invoice.id}/payments`);
  }

  exportReport(): void {
    this.http.get('/api/v1/admin/reports/export', { responseType: 'blob' }).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'operations-report.csv';
        link.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.error.set('Unable to export the operations report.'),
    });
  }

  exportAttendanceReport(): void {
    const today = new Date();
    const from = this.localDateString(new Date(today.getFullYear(), today.getMonth(), 1));
    const to = this.localDateString(today);
    this.http.get('/api/v1/admin/attendance/report/export', {
      params: { from, to },
      responseType: 'blob',
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `attendance-${from}-${to}.csv`;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.error.set('Unable to export the attendance report.'),
    });
  }

  protected trendHeight(value: number): number {
    const dashboard = this.attendanceDashboard();
    if (!dashboard) return 0;
    const largestDay = Math.max(
      1,
      ...dashboard.dailyTrend.map(day =>
        day.present + day.absent + day.halfDay + day.onLeave),
    );
    return value === 0 ? 0 : (value / largestDay) * 100;
  }

  protected trendLabel(point: AttendanceTrendPoint): string {
    return `${point.date}: ${point.present} present, ${point.absent} absent, ${point.halfDay} half day, ${point.onLeave} on leave`;
  }

  protected refreshAttendance(): void {
    this.loadAttendanceDashboard();
    this.loadAttendanceReport();
  }

  protected selectAttendanceDate(date: string): void {
    if (date === this.selectedAttendanceDate()) return;
    this.selectedAttendanceDate.set(date);
    const [year, month] = date.split('-').map(Number);
    this.attendanceCalendarMonth.set(new Date(year, month - 1, 1));
    this.reportPage.set(1);
    this.refreshAttendance();
  }

  protected changeAttendanceDate(date: string | null): void {
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      this.selectAttendanceDate(date);
    }
  }

  protected changeCalendarMonth(offset: number): void {
    const current = this.attendanceCalendarMonth();
    this.attendanceCalendarMonth.set(
      new Date(current.getFullYear(), current.getMonth() + offset, 1),
    );
  }

  protected setEmployeeSearch(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLInputElement) {
      this.employeeSearch.set(target.value);
      this.resetReportPageForFilter();
    }
  }

  protected setAttendanceStatusFilter(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLSelectElement) {
      this.attendanceStatusFilter.set(target.value);
      this.resetReportPageForFilter();
    }
  }

  private resetReportPageForFilter(): void {
    if (this.reportPage() === 1) return;
    this.reportPage.set(1);
    this.loadAttendanceReport();
  }

  protected changeReportPage(offset: number): void {
    const nextPage = this.reportPage() + offset;
    if (nextPage < 1 || nextPage > this.reportPageCount()) return;
    this.reportPage.set(nextPage);
    this.loadAttendanceReport();
  }

  protected reportPageCount(): number {
    return Math.max(1, Math.ceil(this.reportTotalCount() / this.attendancePageSize));
  }

  protected reportRangeStart(): number {
    return this.reportTotalCount() === 0
      ? 0
      : (this.reportPage() - 1) * this.attendancePageSize + 1;
  }

  protected reportRangeEnd(): number {
    return Math.min(this.reportPage() * this.attendancePageSize, this.reportTotalCount());
  }

  protected formatAttendanceDate(value: string): string {
    const [year, month, day] = value.split('-').map(Number);
    if (!year || !month || !day) return value;
    return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short' })
      .format(new Date(year, month - 1, day));
  }

  protected formatAttendanceTime(value: string | null): string {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? '—'
      : new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit' }).format(date);
  }

  protected formatWorkingHours(value: number | null): string {
    return value === null ? '—' : `${value.toFixed(2)} h`;
  }

  protected attendanceStatusClass(status: string): string {
    switch (status.toLowerCase()) {
      case 'present': return 'present';
      case 'absent': return 'absent';
      case 'half day': return 'half-day';
      case 'leave': return 'leave';
      default: return 'other';
    }
  }

  protected hasAttendanceForDate(date: string): boolean {
    const point = this.attendanceDashboard()?.dailyTrend.find(item => item.date === date);
    return !!point && point.present + point.absent + point.halfDay + point.onLeave > 0;
  }

  openPayment(invoice: any): void {
    this.selectedRecord.set(invoice);
    this.editorMode.set('payment');
    this.resetForm();
    this.setRequiredControls(['paymentAmount', 'paymentDate']);
    this.form.controls.paymentAmount.addValidators(Validators.min(0.01));
    this.form.controls.paymentAmount.updateValueAndValidity({ emitEvent: false });
    this.editorOpen.set(true);
  }

  openAssignment(requirement: any): void {
    this.selectedRecord.set(requirement);
    this.editorMode.set('assignment');
    this.resetForm();
    this.setRequiredControls(['employeeId']);
    this.editorOpen.set(true);
  }

  updateBillingStatus(record: any, status: string): void {
    this.http.put(`/api/v1/admin/billing/${record.id}`, {
      periodStart: record.periodStart,
      periodEnd: record.periodEnd,
      status,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.notifications.success('Billing status updated.'); this.load(); },
      error: () => {
        this.error.set('Unable to update billing status.');
        this.notifications.error('Unable to update billing status.');
      },
    });
  }

  updateJobStatus(record: any, status: string): void {
    this.http.put(`/api/v1/admin/jobs/${record.id}`, {
      jobTitle: record.jobTitle,
      description: record.description,
      requiredExperienceYears: record.requiredExperienceYears,
      location: record.location,
      vacancyCount: record.vacancyCount,
      compensationDescription: record.compensationDescription,
      employmentType: record.employmentType,
      requiredJoiningDate: record.requiredJoiningDate,
      status,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.notifications.success('Job posting published.'); this.load(); },
      error: () => {
        this.error.set('Unable to publish the job posting.');
        this.notifications.error('Unable to publish the job posting.');
      },
    });
  }

  updateManpowerStatus(record: any, status: string): void {
    this.http.put(`/api/v1/admin/manpower/${record.id}`, {
      jobRole: record.jobRole,
      description: record.description,
      requiredCount: record.requiredCount,
      requiredExperienceYears: record.requiredExperienceYears,
      workLocation: record.workLocation,
      joiningDate: record.joiningDate,
      shiftDetails: record.shiftDetails,
      status,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.notifications.success(`Manpower requirement ${status.toLowerCase()}.`); this.load(); },
      error: () => {
        this.error.set('Unable to update the manpower requirement.');
        this.notifications.error('Unable to update the manpower requirement.');
      },
    });
  }

  updateInvoiceStatus(invoice: any, status: string): void {
    this.http.post(`/api/v1/admin/invoices/${invoice.id}/status`, { status }).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => { this.notifications.success('Invoice status updated.'); this.showInvoices(); },
      error: () => {
        this.error.set('Unable to update invoice status.');
        this.notifications.error('Unable to update invoice status.');
      },
    });
  }

  updateApplicationStatus(application: any, status: string): void {
    this.http.post(`/api/v1/admin/jobs/applications/${application.id}/status`, { status }).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        this.notifications.success('Application status updated.');
        const job = this.selectedRecord();
        if (job) this.showApplications(job);
      },
      error: () => {
        this.error.set('Unable to update the application status.');
        this.notifications.error('Unable to update the application status.');
      },
    });
  }

  reviewCorrection(correction: any, action: 'approve' | 'reject'): void {
    this.http.post(`/api/v1/admin/attendance/corrections/${correction.id}/${action}`, {}).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => { this.notifications.success(`Attendance correction ${action}d.`); this.showCorrections(); },
      error: () => {
        this.error.set(`Unable to ${action} the attendance correction.`);
        this.notifications.error(`Unable to ${action} the attendance correction.`);
      },
    });
  }

  protected updateCorrectionSearch(event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) return;
    this.correctionSearch.set(event.target.value);
    this.correctionPageIndex.set(0);
  }

  protected clearCorrectionSearch(): void {
    this.correctionSearch.set('');
    this.correctionPageIndex.set(0);
  }

  protected setCorrectionStatusFilter(status: 'All' | 'Pending' | 'Approved' | 'Rejected'): void {
    this.correctionStatusFilter.set(status);
    this.correctionPageIndex.set(0);
  }

  protected onCorrectionPageChange(event: PageEvent): void {
    this.correctionPageIndex.set(event.pageIndex);
    this.correctionPageSize.set(event.pageSize);
  }

  private showCorrections(): void {
    this.relatedKind.set('corrections');
    this.relatedTitle.set('Attendance corrections');
    this.correctionSearch.set('');
    this.correctionStatusFilter.set('All');
    this.correctionPageIndex.set(0);
    this.loadRelated('/api/v1/admin/attendance/corrections');
  }

  private loadRelated(url: string, filter?: (item: any) => boolean): void {
    this.http.get<any[]>(url).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: items => this.relatedRecords.set(filter ? items.filter(filter) : items),
      error: () => { this.relatedRecords.set([]); this.error.set('Unable to load related records.'); },
    });
  }

  openCreate(): void {
    this.editorMode.set('create');
    this.resetForm();
    this.form.controls.status.setValue(
      this.moduleKey() === 'attendance-management' ? 'Present' : 'Draft',
    );
    const required: Array<keyof typeof this.form.controls> = this.moduleKey() === 'job-management' ? ['jobTitle', 'description', 'location']
      : this.moduleKey() === 'attendance-management' ? ['employeeId', 'attendanceDate']
      : this.moduleKey() === 'manpower-management' ? ['clientId', 'jobRole', 'workLocation']
      : ['clientId', 'periodStart', 'periodEnd'];
    this.setRequiredControls(required);
    if (this.moduleKey() === 'attendance-management') {
      this.loadAttendanceEmployees();
    }
    this.editorOpen.set(true);
    if (['job-management', 'attendance-management', 'billing-invoicing'].includes(this.moduleKey())) {
      this.openEditorDialog({
        ariaLabelledBy: 'operations-editor-title',
        width: 'min(960px, 94vw)',
        maxWidth: '94vw',
      });
    }
  }

  closeEditor(): void {
    this.editorOpen.set(false);
    this.editorDialogRef?.close();
  }

  private openEditorDialog(config: MatDialogConfig<unknown>): void {
    if (this.editorDialogRef) return;

    this.editorDialogRef = this.dialog.open(this.editorForm, config);
    const dialogRef = this.editorDialogRef;
    dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.editorDialogRef === dialogRef) {
        this.editorDialogRef = null;
        this.editorOpen.set(false);
      }
    });
  }

  openInvoiceCreate(): void {
    this.editorMode.set('invoice');
    this.resetForm();
    this.setRequiredControls(['clientId', 'invoiceDate', 'dueDate', 'currencyCode']);
    this.editorOpen.set(true);
    this.openEditorDialog({
      ariaLabelledBy: 'operations-editor-title',
      width: 'min(960px, 94vw)',
      maxWidth: '94vw',
    });
  }

  private resetForm(): void {
    this.form.reset({
      jobTitle: '', description: '', location: '', vacancyCount: 1,
      employmentType: 'Full-Time', employeeId: '', attendanceDate: '',
      checkInTime: '', checkOutTime: '', workingHours: '',
      status: 'Draft', remarks: '', clientId: '', jobRole: '',
      requiredCount: 1, workLocation: '', shiftDetails: '',
      periodStart: '', periodEnd: '', billingRecordId: '',
      invoiceDate: '', dueDate: '', currencyCode: 'USD',
      subtotal: 0, taxTotal: 0, discountTotal: 0,
      paymentAmount: 0, paymentDate: '', paymentMethod: '',
      referenceNumber: '', paymentNotes: '',
      assignmentStart: '', assignmentEnd: '',
    });
  }

  private setRequiredControls(names: Array<keyof typeof this.form.controls>): void {
    Object.values(this.form.controls).forEach(control => {
      control.clearValidators();
      control.updateValueAndValidity({ emitEvent: false });
    });
    names.forEach(name => {
      const control = this.form.controls[name];
      control.setValidators(Validators.required);
      control.updateValueAndValidity({ emitEvent: false });
    });
  }

  load(): void {
    const key = this.moduleKey();
    if (key === 'attendance-management') {
      this.loadAttendanceDashboard();
      this.loadAttendanceReport();
      return;
    } else {
      this.attendanceDashboard.set(null);
    }
    if (key === 'reports-analytics') {
      this.loading.set(true);
      this.http.get<Record<string, number>>('/api/v1/admin/reports').pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: report => {
          this.records.set(Object.entries(report).map(([name, value]) => {
            const metric = REPORT_METRIC_STYLES[name] ?? {
              label: name,
              icon: 'insights',
              tone: 'blue' as const,
            };
            return {
              id: name,
              metricLabel: metric.label,
              metricValue: value,
              metricIcon: metric.icon,
              tone: metric.tone,
            };
          }));
          this.loading.set(false);
        },
        error: () => { this.error.set('Unable to load the operations report.'); this.loading.set(false); },
      });
      return;
    }

    if (!['job-management', 'attendance-management', 'manpower-management', 'billing-invoicing'].includes(key)) {
      this.loading.set(true);
      this.http.get<any>(`/api/v1/admin/modules/${encodeURIComponent(key)}`).subscribe({
        next: summary => {
          this.records.set(
            Object.entries(summary.metrics ?? {}).map(([name, value]) => ({
              id: name,
              jobTitle: name,
              status: String(value),
            })),
          );
          this.title.set(summary.title);
          this.description.set(summary.description);
          this.icon.set(summary.icon);
          this.loading.set(false);
        },
        error: () => { this.error.set('Unable to load module summary.'); this.loading.set(false); },
      });
      return;
    }
    const url = key === 'job-management' ? '/api/v1/admin/jobs'
      : key === 'attendance-management' ? '/api/v1/admin/attendance'
      : key === 'manpower-management' ? '/api/v1/admin/manpower'
      : '/api/v1/admin/billing';
    this.loading.set(true);
    this.http.get<any[]>(url).subscribe({
      next: data => {
        this.records.set(data);
        this.loading.set(false);
      },
      error: () => { this.error.set('Unable to load records.'); this.loading.set(false); },
    });
  }

  protected loadAttendanceEmployees(): void {
    this.attendanceEmployees.set([]);
    this.attendanceEmployeesLoading.set(true);
    this.attendanceEmployeesError.set('');
    this.http.get<AttendanceEmployeeOption[]>('/api/v1/admin/attendance/employees')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: employees => {
          this.attendanceEmployees.set(employees);
          this.attendanceEmployeesLoading.set(false);
        },
        error: () => {
          this.attendanceEmployeesLoading.set(false);
          this.attendanceEmployeesError.set('Unable to load employees. Try again.');
          this.notifications.error('Unable to load employees.');
        },
      });
  }

  private loadAttendanceDashboard(): void {
    this.dashboardLoading.set(true);
    this.error.set('');
    this.http.get<AttendanceDashboard>('/api/v1/admin/attendance/dashboard', {
      params: { date: this.selectedAttendanceDate() },
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: dashboard => {
        this.attendanceDashboard.set(dashboard);
        this.dashboardLoading.set(false);
      },
      error: () => {
        this.error.set('Unable to load attendance dashboard metrics.');
        this.dashboardLoading.set(false);
      },
    });
  }

  private loadAttendanceReport(): void {
    this.reportLoading.set(true);
    this.reportError.set('');
    this.http.get<AttendanceReportPage>('/api/v1/admin/attendance/report', {
      params: {
        from: this.selectedAttendanceDate(),
        to: this.selectedAttendanceDate(),
        page: this.reportPage(),
        pageSize: this.attendancePageSize,
      },
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: report => {
        this.reportRows.set(report.items);
        this.reportTotalCount.set(report.totalCount);
        this.reportLoading.set(false);
      },
      error: () => {
        this.reportRows.set([]);
        this.reportTotalCount.set(0);
        this.reportError.set('Unable to load attendance records. Please refresh and try again.');
        this.reportLoading.set(false);
      },
    });
  }

  private localDateString(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private updateAttendanceHours(): void {
    const { checkInTime, checkOutTime } = this.form.getRawValue();
    const hours = this.calculateWorkingHours(checkInTime, checkOutTime);
    this.form.controls.workingHours.setValue(hours === null ? '' : hours.toFixed(2), {
      emitEvent: false,
    });
  }

  protected setAttendanceTime(field: 'checkInTime' | 'checkOutTime'): void {
    const now = new Date();
    if (!this.form.controls.attendanceDate.value) {
      this.form.controls.attendanceDate.setValue(this.localDateString(now));
    }
    this.form.controls[field].setValue(
      `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
    );
  }

  private parseAttendanceTime(value: string | null): number | null {
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value ?? '');
    return match ? Number(match[1]) * 60 + Number(match[2]) : null;
  }

  private calculateWorkingHours(checkInTime: string | null, checkOutTime: string | null): number | null {
    const checkInMinutes = this.parseAttendanceTime(checkInTime);
    const checkOutMinutes = this.parseAttendanceTime(checkOutTime);
    if (checkInMinutes === null || checkOutMinutes === null) return null;
    const durationMinutes = checkOutMinutes - checkInMinutes;
    return durationMinutes < 0 ? null : Number((durationMinutes / 60).toFixed(2));
  }

  private attendanceTimestamp(dateValue: string | null, timeValue: string | null): string | null {
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue ?? '');
    const minutes = this.parseAttendanceTime(timeValue);
    if (!dateMatch || minutes === null) return null;

    const year = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const day = Number(dateMatch[3]);
    const date = new Date(year, month - 1, day, Math.floor(minutes / 60), minutes % 60);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
    return date.toISOString();
  }

  save(): void {
    const value = this.form.getRawValue();
    const key = this.moduleKey();
    let url = '';
    let body: any = {};
    if (this.editorMode() === 'payment') {
      const invoice = this.selectedRecord();
      if (!invoice) return;
      url = `/api/v1/admin/invoices/${invoice.id}/payments`;
      body = {
        amount: value.paymentAmount,
        paymentDate: value.paymentDate ? new Date(value.paymentDate).toISOString() : '',
        method: value.paymentMethod || null,
        referenceNumber: value.referenceNumber || null,
        notes: value.paymentNotes || null,
      };
    } else if (this.editorMode() === 'assignment') {
      const requirement = this.selectedRecord();
      if (!requirement) return;
      url = `/api/v1/admin/manpower/${requirement.id}/assign`;
      body = {
        employeeId: value.employeeId,
        startDate: value.assignmentStart || null,
        endDate: value.assignmentEnd || null,
      };
    } else if (this.editorMode() === 'invoice') {
      url = '/api/v1/admin/invoices';
      body = {
        clientId: value.clientId,
        billingRecordId: value.billingRecordId || null,
        invoiceDate: value.invoiceDate,
        dueDate: value.dueDate,
        currencyCode: value.currencyCode,
        subtotal: value.subtotal,
        taxTotal: value.taxTotal,
        discountTotal: value.discountTotal,
      };
    } else if (key === 'job-management') {
      url = '/api/v1/admin/jobs';
      body = { jobTitle: value.jobTitle, description: value.description, requiredExperienceYears: null,
        location: value.location, vacancyCount: value.vacancyCount,
        compensationDescription: null, employmentType: value.employmentType, requiredJoiningDate: null };
    } else if (key === 'attendance-management') {
      const workingHours = this.calculateWorkingHours(value.checkInTime, value.checkOutTime);
      if (this.parseAttendanceTime(value.checkInTime) !== null &&
          this.parseAttendanceTime(value.checkOutTime) !== null && workingHours === null) {
        this.notifications.error('Check-out must be later than check-in.');
        return;
      }
      url = '/api/v1/admin/attendance';
      body = { employeeId: value.employeeId, attendanceDate: value.attendanceDate,
        checkInAt: this.attendanceTimestamp(value.attendanceDate, value.checkInTime),
        checkOutAt: this.attendanceTimestamp(value.attendanceDate, value.checkOutTime),
        workingHours,
        status: value.status, remarks: value.remarks };
    } else if (key === 'manpower-management') {
      url = '/api/v1/admin/manpower';
      body = { clientId: value.clientId, jobRole: value.jobRole, description: null,
        requiredCount: value.requiredCount, requiredExperienceYears: null,
        workLocation: value.workLocation, joiningDate: null, shiftDetails: value.shiftDetails };
    } else {
      url = '/api/v1/admin/billing';
      body = { clientId: value.clientId, periodStart: value.periodStart, periodEnd: value.periodEnd };
    }
    this.loading.set(true);
    this.http.post(url, body).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.notifications.success(this.editorMode() === 'payment' ? 'Payment recorded.'
          : this.editorMode() === 'assignment' ? 'Employee assigned.'
          : 'Record created successfully.');
        this.closeEditor();
        if (this.moduleKey() === 'billing-invoicing' && this.relatedKind()) this.showInvoices();
        else if (this.moduleKey() === 'manpower-management' && this.selectedRecord()) this.showAssignments(this.selectedRecord());
        else this.load();
      },
      error: () => {
        this.error.set('Unable to complete the operation.');
        this.notifications.error('Unable to complete the operation.');
        this.loading.set(false);
      },
    });
  }

  cancel(record: any): void {
    if (this.moduleKey() !== 'job-management' ||
        !window.confirm(`Cancel the job posting "${record.jobTitle}"?`)) return;
    this.http.post(`/api/v1/admin/jobs/${record.id}/cancel`, {}).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => { this.notifications.success('Job posting cancelled.'); this.load(); },
      error: () => {
        this.error.set('Unable to cancel the job posting.');
        this.notifications.error('Unable to cancel the job posting.');
      },
    });
  }

  private configure(key: string): void {
    if (key === 'reports-analytics') {
      this.title.set('Reports & Analytics'); this.description.set('Cross-module operational totals at a glance.');
      this.icon.set('bar_chart');
    } else if (key === 'attendance-management') {
      this.title.set('Attendance Management'); this.description.set('Add and review employee attendance.');
      this.icon.set('schedule');
    } else if (key === 'manpower-management') {
      this.title.set('Manpower Management'); this.description.set('Create requirements and allocate employees.');
      this.icon.set('groups');
    } else if (key === 'billing-invoicing') {
      this.title.set('Billing & Invoicing'); this.description.set('Manage billing periods and invoices.');
      this.icon.set('receipt_long');
    } else {
      this.title.set('Job Management'); this.description.set('Create postings and manage applications.');
      this.icon.set('work');
    }
  }
}
