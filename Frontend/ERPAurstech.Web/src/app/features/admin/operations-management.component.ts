import { HttpClient, HttpErrorResponse } from '@angular/common/http';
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
import { forkJoin } from 'rxjs';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';
import { PermissionsService } from '../../core/permissions.service';
import { AppDateInputComponent } from '../../core/app-date-input.component';
import { AppDatePipe } from '../../core/app-date.pipe';
import { NotificationService } from '../../core/notification.service';
import { DeleteConfirmationDialogComponent } from '../../core/delete-confirmation-dialog.component';
import type { EmployeeCatalogOption } from '../../core/employee-crm.models';
import { EmployeeCrmService } from '../../core/employee-crm.service';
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

interface ReportDetailRow {
  record?: string | null;
  details?: string | null;
  status?: string | null;
  date?: string | null;
  amount?: number | string | null;
  currency?: string | null;
}

type ReportDetailSortColumn = 'record' | 'details' | 'status' | 'date' | 'amount';
type JobSortColumn =
  | 'jobCode'
  | 'jobTitle'
  | 'departmentName'
  | 'designationName'
  | 'location'
  | 'employmentType'
  | 'status'
  | 'vacancyCount';

function jobApiErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof HttpErrorResponse)) return fallback;
  const body: unknown = error.error;
  if (typeof body !== 'object' || body === null) return fallback;
  const detail = (body as Record<string, unknown>)['error'];
  if (typeof detail === 'string' && detail.trim()) return detail;
  return fallback;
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
  @ViewChild('jobDetailsDialog') private jobDetailsDialog!: TemplateRef<unknown>;
  @ViewChild('reportMetricDialog') private reportMetricDialog!: TemplateRef<unknown>;

  private readonly route = inject(ActivatedRoute);
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly permissions = inject(PermissionsService);
  private readonly notifications = inject(NotificationService);
  private readonly employeeCrm = inject(EmployeeCrmService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  private editorDialogRef: MatDialogRef<unknown> | null = null;
  private jobDetailsDialogRef: MatDialogRef<unknown> | null = null;
  private reportMetricDialogRef: MatDialogRef<unknown> | null = null;
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly editorOpen = signal(false);
  protected readonly records = signal<any[]>([]);
  protected readonly jobRecordsLoadError = signal('');
  protected readonly departmentOptions = signal<EmployeeCatalogOption[]>([]);
  protected readonly designationOptions = signal<EmployeeCatalogOption[]>([]);
  protected readonly jobSearch = signal('');
  protected readonly jobDepartmentFilter = signal('');
  protected readonly jobDesignationFilter = signal('');
  protected readonly jobLocationFilter = signal('');
  protected readonly jobEmploymentTypeFilter = signal('');
  protected readonly jobStatusFilter = signal('');
  protected readonly jobSortColumn = signal<JobSortColumn>('jobTitle');
  protected readonly jobSortDirection = signal<'asc' | 'desc'>('asc');
  protected readonly jobPageIndex = signal(0);
  protected readonly jobPageSize = signal(10);
  protected readonly jobEditingId = signal<string | null>(null);
  protected readonly jobDetailsRecord = signal<any | null>(null);
  protected readonly jobDetailsEditing = signal(false);
  protected readonly jobDetailsApplicationsOpen = signal(false);
  protected readonly jobDetailsError = signal('');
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
  protected readonly jobDepartmentFilterOptions = computed(() => {
    const options = new Map(this.departmentOptions().map(option => [option.id, option]));
    for (const record of this.records()) {
      const id = String(record.departmentId ?? '');
      const name = String(record.departmentName ?? '');
      if (id && name && !options.has(id)) options.set(id, { id, name });
      if (!id && name && !options.has(name)) options.set(name, { id: name, name });
    }
    return [...options.values()].sort((left, right) => left.name.localeCompare(right.name));
  });
  protected readonly jobDesignationFilterOptions = computed(() => {
    const options = new Map(this.designationOptions().map(option => [option.id, option]));
    for (const record of this.records()) {
      const id = String(record.designationId ?? '');
      const name = String(record.designationName ?? '');
      if (id && name && !options.has(id)) options.set(id, { id, name });
      if (!id && name && !options.has(name)) options.set(name, { id: name, name });
    }
    return [...options.values()].sort((left, right) => left.name.localeCompare(right.name));
  });
  protected readonly jobLocationFilterOptions = computed(() =>
    [...new Set(this.records().map(record => String(record.location ?? '').trim()).filter(Boolean))]
      .sort((left, right) => left.localeCompare(right)),
  );
  protected readonly jobEmploymentTypeFilterOptions = computed(() =>
    [...new Set(this.records().map(record => String(record.employmentType ?? '').trim()).filter(Boolean))]
      .sort((left, right) => left.localeCompare(right)),
  );
  protected readonly jobStatusFilterOptions = computed(() =>
    [...new Set(this.records().map(record => String(record.status ?? '').trim()).filter(Boolean))]
      .sort((left, right) => left.localeCompare(right)),
  );
  protected readonly filteredJobRecords = computed(() => {
    const query = this.jobSearch().trim().toLowerCase();
    const department = this.jobDepartmentFilter();
    const designation = this.jobDesignationFilter();
    const location = this.jobLocationFilter();
    const employmentType = this.jobEmploymentTypeFilter();
    const status = this.jobStatusFilter();
    return this.records().filter(record => {
      const recordDepartment = String(record.departmentId || record.departmentName || '');
      const recordDesignation = String(record.designationId || record.designationName || '');
      const recordStatus = String(record.status ?? '');
      const normalizedStatus = recordStatus.toLowerCase();
      const statusSearch = normalizedStatus === 'published' ? 'active' : 'inactive';
      const searchValues = [
        record.jobTitle,
        record.jobCode,
        record.id,
        recordDepartment,
        record.departmentName,
        recordDesignation,
        record.designationName,
        record.location,
        record.employmentType,
        recordStatus,
        statusSearch,
      ];
      const matchesStatus = !status ||
        (status === '__active' && normalizedStatus === 'published') ||
        (status === '__inactive' && normalizedStatus !== 'published') ||
        recordStatus === status;
      return (!query || searchValues.some(value => String(value ?? '').toLowerCase().includes(query))) &&
        (!department || recordDepartment === department) &&
        (!designation || recordDesignation === designation) &&
        (!location || record.location === location) &&
        (!employmentType || record.employmentType === employmentType) &&
        matchesStatus;
    });
  });
  protected readonly sortedJobRecords = computed(() => {
    const direction = this.jobSortDirection() === 'asc' ? 1 : -1;
    const column = this.jobSortColumn();
    return [...this.filteredJobRecords()].sort((left, right) => {
      const leftValue = column === 'jobCode'
        ? left.jobCode || left.id
        : left[column];
      const rightValue = column === 'jobCode'
        ? right.jobCode || right.id
        : right[column];
      if (column === 'vacancyCount') {
        return (Number(leftValue || 0) - Number(rightValue || 0)) * direction;
      }
      return String(leftValue ?? '').localeCompare(String(rightValue ?? ''), undefined, {
        numeric: true,
        sensitivity: 'base',
      }) * direction;
    });
  });
  protected readonly visibleJobRecords = computed(() => {
    const start = this.jobPageIndex() * this.jobPageSize();
    return this.sortedJobRecords().slice(start, start + this.jobPageSize());
  });
  protected readonly jobPageCount = computed(() =>
    Math.max(1, Math.ceil(this.filteredJobRecords().length / this.jobPageSize())),
  );
  protected readonly jobRangeLabel = computed(() => {
    const total = this.filteredJobRecords().length;
    if (total === 0) return 'Showing 0 of 0 results';
    const first = this.jobPageIndex() * this.jobPageSize() + 1;
    const last = Math.min(first + this.jobPageSize() - 1, total);
    return `Showing ${first}–${last} of ${total} results`;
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
  protected readonly relatedLoading = signal(false);
  protected readonly relatedError = signal('');
  protected readonly reportDetailRows = signal<ReportDetailRow[]>([]);
  protected readonly reportDetailTitle = signal('');
  protected readonly reportDetailLoading = signal(false);
  protected readonly reportDetailError = signal('');
  protected readonly reportDetailSearch = signal('');
  protected readonly reportDetailStatusFilter = signal('');
  protected readonly reportDetailSortColumn = signal<ReportDetailSortColumn>('date');
  protected readonly reportDetailSortDirection = signal<'asc' | 'desc'>('desc');
  protected readonly reportDetailPageIndex = signal(0);
  protected readonly reportDetailPageSize = signal(10);
  protected readonly reportDetailStatuses = computed(() =>
    [...new Set(this.reportDetailRows()
      .map(row => String(row.status ?? '').trim())
      .filter(Boolean))]
      .sort((left, right) => left.localeCompare(right, undefined, { sensitivity: 'base' })),
  );
  protected readonly filteredReportDetailRows = computed(() => {
    const query = this.reportDetailSearch().trim().toLocaleLowerCase();
    const status = this.reportDetailStatusFilter();
    return this.reportDetailRows().filter(row =>
      (!status || String(row.status ?? '').trim() === status) &&
      (!query || [
        row.record,
        row.details,
        row.status,
        row.date,
        row.amount,
        row.currency,
      ].some(value => String(value ?? '').toLocaleLowerCase().includes(query))),
    );
  });
  protected readonly sortedReportDetailRows = computed(() => {
    const column = this.reportDetailSortColumn();
    const direction = this.reportDetailSortDirection() === 'asc' ? 1 : -1;
    return this.filteredReportDetailRows()
      .map((row, index) => ({ row, index }))
      .sort((left, right) => {
        const leftValue = String(left.row[column] ?? '').trim();
        const rightValue = String(right.row[column] ?? '').trim();
        if (!leftValue || !rightValue) {
          if (!leftValue && !rightValue) return left.index - right.index;
          return leftValue ? -1 : 1;
        }

        let comparison: number;
        if (column === 'amount') {
          const leftAmount = Number(leftValue);
          const rightAmount = Number(rightValue);
          comparison = Number.isFinite(leftAmount) && Number.isFinite(rightAmount)
            ? leftAmount - rightAmount
            : leftValue.localeCompare(rightValue, undefined, { numeric: true, sensitivity: 'base' });
        } else if (column === 'date') {
          const leftDate = Date.parse(leftValue);
          const rightDate = Date.parse(rightValue);
          comparison = Number.isNaN(leftDate) || Number.isNaN(rightDate)
            ? leftValue.localeCompare(rightValue, undefined, { numeric: true, sensitivity: 'base' })
            : leftDate - rightDate;
        } else {
          comparison = leftValue.localeCompare(
            rightValue,
            undefined,
            { numeric: true, sensitivity: 'base' },
          );
        }
        return comparison * direction || left.index - right.index;
      })
      .map(item => item.row);
  });
  protected readonly visibleReportDetailRows = computed(() => {
    const start = this.reportDetailPageIndex() * this.reportDetailPageSize();
    return this.sortedReportDetailRows().slice(start, start + this.reportDetailPageSize());
  });
  protected readonly reportDetailHasAmount = computed(() =>
    this.reportDetailRows().some(row => row.amount != null),
  );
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
    departmentId: [''],
    designationId: [''],
    requiredExperienceYears: [''],
    compensationDescription: [''],
    requiredJoiningDate: [''],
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
      if (key === 'job-management') this.loadJobCatalogOptions();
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
    return this.moduleKey() === 'job-management' && this.jobEditingId() ? 'Edit job posting'
      : this.editorMode() === 'invoice' ? 'Create invoice'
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

  protected setJobSearch(event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) return;
    this.jobSearch.set(event.target.value);
    this.jobPageIndex.set(0);
  }

  protected setJobDepartmentFilter(value: string): void {
    this.jobDepartmentFilter.set(value);
    this.jobPageIndex.set(0);
  }

  protected setJobDesignationFilter(value: string): void {
    this.jobDesignationFilter.set(value);
    this.jobPageIndex.set(0);
  }

  protected setJobLocationFilter(value: string): void {
    this.jobLocationFilter.set(value);
    this.jobPageIndex.set(0);
  }

  protected setJobEmploymentTypeFilter(value: string): void {
    this.jobEmploymentTypeFilter.set(value);
    this.jobPageIndex.set(0);
  }

  protected setJobStatusFilter(value: string): void {
    this.jobStatusFilter.set(value);
    this.jobPageIndex.set(0);
  }

  protected changeJobPageSize(event: Event): void {
    if (!(event.target instanceof HTMLSelectElement)) return;
    const size = Number(event.target.value);
    if (![10, 25, 50].includes(size)) return;
    this.jobPageSize.set(size);
    this.jobPageIndex.set(0);
  }

  protected previousJobPage(): void {
    if (this.jobPageIndex() > 0) this.jobPageIndex.update(index => index - 1);
  }

  protected nextJobPage(): void {
    if (this.jobPageIndex() + 1 < this.jobPageCount()) {
      this.jobPageIndex.update(index => index + 1);
    }
  }

  protected sortJobs(column: JobSortColumn): void {
    if (this.jobSortColumn() === column) {
      this.jobSortDirection.update(direction => direction === 'asc' ? 'desc' : 'asc');
    } else {
      this.jobSortColumn.set(column);
      this.jobSortDirection.set('asc');
    }
    this.jobPageIndex.set(0);
  }

  protected jobSortIcon(column: JobSortColumn): string {
    if (this.jobSortColumn() !== column) return 'unfold_more';
    return this.jobSortDirection() === 'asc' ? 'arrow_upward' : 'arrow_downward';
  }

  protected jobSortAria(column: JobSortColumn): 'ascending' | 'descending' | 'none' {
    if (this.jobSortColumn() !== column) return 'none';
    return this.jobSortDirection() === 'asc' ? 'ascending' : 'descending';
  }

  protected jobDepartmentName(record: any): string {
    return record.departmentName ||
      this.departmentOptions().find(option => option.id === record.departmentId)?.name ||
      '—';
  }

  protected jobDesignationName(record: any): string {
    return record.designationName ||
      this.designationOptions().find(option => option.id === record.designationId)?.name ||
      '—';
  }

  protected jobCode(record: any): string {
    return record.jobCode || record.id || '—';
  }

  protected jobDateInputValue(value: string | Date | null | undefined): string {
    if (!value) return '';
    if (value instanceof Date) {
      const year = value.getFullYear();
      const month = String(value.getMonth() + 1).padStart(2, '0');
      const day = String(value.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }
    return value.slice(0, 10);
  }

  private loadJobCatalogOptions(): void {
    forkJoin({
      departments: this.employeeCrm.getEmployeeCatalog('departments'),
      designations: this.employeeCrm.getEmployeeCatalog('designations'),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: catalogs => {
        this.departmentOptions.set(catalogs.departments);
        this.designationOptions.set(catalogs.designations);
      },
      error: error => {
        const message = jobApiErrorMessage(error, 'Job department and designation options could not be loaded.');
        this.error.set(message);
        this.notifications.error(message);
      },
    });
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
    this.jobDetailsApplicationsOpen.set(
      this.jobDetailsDialogRef !== null &&
      this.jobDetailsRecord()?.id === job.id,
    );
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

  openReportMetricDialog(record: any): void {
    if (!REPORT_METRIC_STYLES[record?.id] || this.reportMetricDialogRef) return;
    this.reportDetailTitle.set(record.metricLabel);
    this.reportDetailRows.set([]);
    this.reportDetailError.set('');
    this.reportDetailLoading.set(true);
    this.reportDetailSearch.set('');
    this.reportDetailStatusFilter.set('');
    this.reportDetailSortColumn.set('date');
    this.reportDetailSortDirection.set('desc');
    this.reportDetailPageIndex.set(0);
    this.reportDetailPageSize.set(10);
    this.http.get<ReportDetailRow[]>(`/api/v1/admin/reports/details/${encodeURIComponent(record.id)}`)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: rows => {
          this.reportDetailRows.set(rows);
          this.reportDetailLoading.set(false);
        },
        error: () => {
          this.reportDetailError.set(`Unable to load ${record.metricLabel.toLowerCase()} records.`);
          this.reportDetailLoading.set(false);
        },
      });
    this.reportMetricDialogRef = this.dialog.open(this.reportMetricDialog, {
      ariaLabelledBy: 'report-metric-dialog-title',
      panelClass: ['app-details-dialog-panel', 'report-metric-dialog-panel'],
      width: 'min(1040px, 94vw)',
      maxWidth: 'calc(100vw - 32px)',
    });
    const dialogRef = this.reportMetricDialogRef;
    dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.reportMetricDialogRef === dialogRef) {
        this.reportMetricDialogRef = null;
      }
    });
  }

  protected updateReportDetailSearch(event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) return;
    this.reportDetailSearch.set(event.target.value);
    this.reportDetailPageIndex.set(0);
  }

  protected clearReportDetailSearch(): void {
    this.reportDetailSearch.set('');
    this.reportDetailPageIndex.set(0);
  }

  protected setReportDetailStatusFilter(status: string): void {
    this.reportDetailStatusFilter.set(status);
    this.reportDetailPageIndex.set(0);
  }

  protected sortReportDetails(column: ReportDetailSortColumn): void {
    if (this.reportDetailSortColumn() === column) {
      this.reportDetailSortDirection.set(
        this.reportDetailSortDirection() === 'asc' ? 'desc' : 'asc',
      );
    } else {
      this.reportDetailSortColumn.set(column);
      this.reportDetailSortDirection.set('asc');
    }
    this.reportDetailPageIndex.set(0);
  }

  protected reportDetailAriaSort(column: ReportDetailSortColumn): 'ascending' | 'descending' | 'none' {
    if (this.reportDetailSortColumn() !== column) return 'none';
    return this.reportDetailSortDirection() === 'asc' ? 'ascending' : 'descending';
  }

  protected reportDetailSortIcon(column: ReportDetailSortColumn): string {
    if (this.reportDetailSortColumn() !== column) return 'unfold_more';
    return this.reportDetailSortDirection() === 'asc' ? 'arrow_upward' : 'arrow_downward';
  }

  protected changeReportDetailPage(event: PageEvent): void {
    this.reportDetailPageIndex.set(event.pageIndex);
    this.reportDetailPageSize.set(event.pageSize);
  }

  reportStatusTone(status: unknown): string {
    const value = String(status ?? '').trim().toLowerCase();
    if (['approved', 'fulfilled', 'active', 'paid', 'joined', 'completed'].includes(value)) {
      return 'success';
    }
    if (['new', 'pending', 'submitted', 'draft', 'reward pending'].includes(value)) {
      return 'warning';
    }
    if (['rejected', 'cancelled', 'overdue', 'inactive'].includes(value)) {
      return 'danger';
    }
    if (['in progress', 'partially fulfilled', 'under review', 'generated', 'sent', 'partially paid'].includes(value)) {
      return 'info';
    }
    return 'neutral';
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
      requiredJoiningDate: this.jobDateInputValue(record.requiredJoiningDate) || null,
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
        const message = 'Unable to update the application status.';
        this.relatedError.set(message);
        this.error.set(message);
        this.notifications.error(message);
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
    this.relatedRecords.set([]);
    this.relatedError.set('');
    this.relatedLoading.set(true);
    this.http.get<any[]>(url).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: items => {
        this.relatedRecords.set(filter ? items.filter(filter) : items);
        this.relatedLoading.set(false);
      },
      error: () => {
        const message = 'Unable to load related records.';
        this.relatedRecords.set([]);
        this.relatedError.set(message);
        this.relatedLoading.set(false);
        this.error.set(message);
      },
    });
  }

  openCreate(): void {
    this.jobEditingId.set(null);
    this.editorMode.set('create');
    this.resetForm();
    this.form.controls.status.setValue(
      this.moduleKey() === 'attendance-management' ? 'Present' : 'Draft',
    );
    const required: Array<keyof typeof this.form.controls> = this.moduleKey() === 'job-management' ? ['jobTitle', 'description', 'location', 'vacancyCount']
      : this.moduleKey() === 'attendance-management' ? ['employeeId', 'attendanceDate']
      : this.moduleKey() === 'manpower-management' ? ['clientId', 'jobRole', 'workLocation']
      : ['clientId', 'periodStart', 'periodEnd'];
    this.setRequiredControls(required);
    if (this.moduleKey() === 'job-management') this.addJobFormValidators();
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

  protected editJob(record: any): void {
    if (!this.can('JobPosting.Update') || !record?.id || this.editorDialogRef) return;
    this.prepareJobEdit(record);
    this.editorOpen.set(true);
    this.openEditorDialog({
      ariaLabelledBy: 'operations-editor-title',
      width: 'min(960px, 94vw)',
      maxWidth: '94vw',
    });
  }

  protected editJobFromDetails(record: any): void {
    if (!this.can('JobPosting.Update') || !record?.id || this.loading()) return;
    this.prepareJobEdit(record);
    this.jobDetailsApplicationsOpen.set(false);
    this.jobDetailsError.set('');
    this.jobDetailsEditing.set(true);
  }

  protected cancelJobDetailsEdit(): void {
    if (this.loading()) return;
    this.jobDetailsEditing.set(false);
    this.jobDetailsError.set('');
    this.jobEditingId.set(null);
    this.resetForm();
  }

  private prepareJobEdit(record: any): void {
    this.editorMode.set('create');
    this.jobEditingId.set(record.id);
    this.resetForm();
    this.form.reset({
      jobTitle: record.jobTitle ?? '',
      description: record.description ?? '',
      location: record.location ?? '',
      vacancyCount: Number(record.vacancyCount ?? 1),
      employmentType: record.employmentType ?? '',
      departmentId: record.departmentId ?? '',
      designationId: record.designationId ?? '',
      requiredExperienceYears: record.requiredExperienceYears == null
        ? ''
        : String(record.requiredExperienceYears),
      compensationDescription: record.compensationDescription ?? '',
      requiredJoiningDate: this.jobDateInputValue(record.requiredJoiningDate),
    });
    this.setRequiredControls(['jobTitle', 'description', 'location', 'vacancyCount']);
    this.addJobFormValidators();
    this.error.set('');
  }

  private addJobFormValidators(): void {
    this.form.controls.jobTitle.addValidators(Validators.maxLength(180));
    this.form.controls.location.addValidators(Validators.maxLength(200));
    this.form.controls.vacancyCount.addValidators(Validators.min(1));
    this.form.controls.requiredExperienceYears.addValidators([
      Validators.min(0),
      Validators.max(999.99),
    ]);
    this.form.controls.compensationDescription.addValidators(Validators.maxLength(250));
    this.form.controls.employmentType.addValidators(Validators.maxLength(40));
    Object.values(this.form.controls).forEach(control =>
      control.updateValueAndValidity({ emitEvent: false }),
    );
  }

  closeEditor(): void {
    this.jobEditingId.set(null);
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
      employmentType: 'Full-Time', departmentId: '', designationId: '',
      requiredExperienceYears: '', compensationDescription: '', requiredJoiningDate: '',
      employeeId: '', attendanceDate: '',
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
    this.error.set('');
    if (key === 'job-management') {
      this.jobPageIndex.set(0);
      this.jobRecordsLoadError.set('');
    }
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
        if (key === 'job-management') {
          this.jobRecordsLoadError.set('');
          const currentJob = this.jobDetailsRecord();
          const updatedJob = currentJob &&
            data.find(record => record.id === currentJob.id);
          if (updatedJob) this.jobDetailsRecord.set(updatedJob);
        }
        this.loading.set(false);
      },
      error: error => {
        const message = key === 'job-management'
          ? jobApiErrorMessage(error, 'Job postings could not be loaded.')
          : 'Unable to load records.';
        if (key === 'job-management') this.jobRecordsLoadError.set(message);
        else this.error.set(message);
        this.loading.set(false);
      },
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
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue();
    const key = this.moduleKey();
    const jobEditingId = this.jobEditingId();
    const isJobEdit = key === 'job-management' && jobEditingId !== null;
    const isJobDetailsEdit = isJobEdit && this.jobDetailsEditing();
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
      url = jobEditingId
        ? `/api/v1/admin/jobs/${encodeURIComponent(jobEditingId)}`
        : '/api/v1/admin/jobs';
      body = {
        jobTitle: value.jobTitle,
        description: value.description,
        requiredExperienceYears: value.requiredExperienceYears === ''
          ? null
          : Number(value.requiredExperienceYears),
        location: value.location,
        departmentId: value.departmentId || null,
        designationId: value.designationId || null,
        vacancyCount: value.vacancyCount,
        compensationDescription: value.compensationDescription || null,
        employmentType: value.employmentType || null,
        requiredJoiningDate: value.requiredJoiningDate || null,
      };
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
    const request = isJobEdit ? this.http.put(url, body) : this.http.post(url, body);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        if (isJobDetailsEdit) {
          const current = this.jobDetailsRecord();
          if (current) {
            this.jobDetailsRecord.set({
              ...current,
              ...body,
              departmentName: body.departmentId
                ? this.departmentOptions().find(option => option.id === body.departmentId)?.name ?? current.departmentName
                : '',
              designationName: body.designationId
                ? this.designationOptions().find(option => option.id === body.designationId)?.name ?? current.designationName
                : '',
            });
          }
          this.jobDetailsEditing.set(false);
          this.jobDetailsError.set('');
          this.jobEditingId.set(null);
          this.resetForm();
        } else {
          this.closeEditor();
        }
        this.notifications.success(isJobEdit ? 'Job posting updated.'
          : key === 'job-management' ? 'Job posting created.'
          : this.editorMode() === 'payment' ? 'Payment recorded.'
          : this.editorMode() === 'assignment' ? 'Employee assigned.'
          : 'Record created successfully.');
        if (this.moduleKey() === 'billing-invoicing' && this.relatedKind()) this.showInvoices();
        else if (this.moduleKey() === 'manpower-management' && this.selectedRecord()) this.showAssignments(this.selectedRecord());
        else this.load();
      },
      error: error => {
        const message = key === 'job-management'
          ? jobApiErrorMessage(error, isJobEdit ? 'Job posting could not be updated.' : 'Job posting could not be created.')
          : 'Unable to complete the operation.';
        this.error.set(message);
        if (isJobDetailsEdit) this.jobDetailsError.set(message);
        this.notifications.error(message);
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
      next: () => {
        if (this.jobDetailsRecord()?.id === record.id) {
          this.jobDetailsRecord.update(job => job ? { ...job, status: 'Cancelled' } : job);
          this.jobDetailsError.set('');
        }
        this.notifications.success('Job posting cancelled.');
        this.load();
      },
      error: () => {
        const message = 'Unable to cancel the job posting.';
        if (this.jobDetailsRecord()?.id === record.id) this.jobDetailsError.set(message);
        this.error.set(message);
        this.notifications.error(message);
      },
    });
  }

  protected viewJob(record: any): void {
    if (!this.can('JobPosting.Read') || this.jobDetailsDialogRef) return;
    this.jobEditingId.set(null);
    this.jobDetailsRecord.set(record);
    this.jobDetailsEditing.set(false);
    this.jobDetailsApplicationsOpen.set(false);
    this.jobDetailsError.set('');
    this.jobDetailsDialogRef = this.dialog.open(this.jobDetailsDialog, {
      ariaLabelledBy: 'job-details-title',
      width: 'min(760px, 94vw)',
      maxWidth: 'calc(100vw - 32px)',
      panelClass: ['app-details-dialog-panel', 'job-details-dialog-panel'],
    });
    const dialogRef = this.jobDetailsDialogRef;
    dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.jobDetailsDialogRef === dialogRef) {
        this.jobDetailsDialogRef = null;
        this.jobDetailsRecord.set(null);
        this.jobDetailsEditing.set(false);
        this.jobDetailsApplicationsOpen.set(false);
        this.jobDetailsError.set('');
        this.jobEditingId.set(null);
        this.resetForm();
      }
    });
  }

  protected deleteJob(record: any): void {
    if (!this.can('JobPosting.Delete') || this.loading()) return;
    this.dialog.open(DeleteConfirmationDialogComponent, {
      width: 'min(440px, calc(100vw - 32px))',
      maxWidth: 'calc(100vw - 32px)',
      autoFocus: false,
      panelClass: 'app-delete-confirmation-panel',
      data: {
        title: 'Delete Job Posting?',
        question: 'Are you sure you want to delete this job posting?',
        recordName: record.jobTitle,
        impact: 'will be removed from Job Management. Postings with linked applications cannot be deleted.',
      },
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      if (confirmed === true) this.performJobDelete(record);
    });
  }

  private performJobDelete(record: any): void {
    this.error.set('');
    this.loading.set(true);
    this.http.delete<void>(`/api/v1/admin/jobs/${encodeURIComponent(record.id)}`)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.notifications.success('Job posting deleted.');
          if (this.jobDetailsRecord()?.id === record.id) this.jobDetailsDialogRef?.close();
          this.load();
        },
        error: error => {
          const message = jobApiErrorMessage(error, 'Job posting could not be deleted.');
          if (this.jobDetailsRecord()?.id === record.id) this.jobDetailsError.set(message);
          this.error.set(message);
          this.notifications.error(message);
          this.loading.set(false);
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
