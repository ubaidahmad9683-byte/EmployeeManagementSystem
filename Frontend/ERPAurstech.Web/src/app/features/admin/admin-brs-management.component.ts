import { Component, DestroyRef, computed, inject, signal, TemplateRef, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { AppDateInputComponent } from '../../core/app-date-input.component';
import { AppDatePipe } from '../../core/app-date.pipe';
import { DeleteConfirmationDialogComponent } from '../../core/delete-confirmation-dialog.component';
import { NotificationService } from '../../core/notification.service';
import { PermissionsService } from '../../core/permissions.service';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';
import { AuthService } from '../../core/auth.service';

const PERFORMANCE_CRITERIA = [
  { key: 'Attendance', label: 'Attendance' },
  { key: 'Work Quality', label: 'Work Quality' },
  { key: 'Productivity', label: 'Productivity' },
  { key: 'Discipline', label: 'Discipline' },
  { key: 'Communication', label: 'Communication' },
  { key: 'Task Completion', label: 'Task Completion' },
] as const;

interface SafetySlipRecord {
  id: string;
  projectSiteId: string | null;
  projectSiteName: string;
  clientId: string | null;
  clientName: string;
  employeeId: string | null;
  employeeCode: string | null;
  employeeName: string | null;
  designationName: string | null;
  employeeDepartmentName: string | null;
  supervisorEmployeeId: string | null;
  departmentId: string | null;
  departmentName: string | null;
  safetyType: string | null;
  priority: string | null;
  workLocation: string | null;
  supervisorName: string | null;
  workerCount: number | null;
  workDescription: string | null;
  workCategory: string | null;
  workStartDate: string | null;
  workEndDate: string | null;
  workStartTime: string | null;
  workEndTime: string | null;
  potentialHazards: string[];
  riskLevel: string | null;
  safetyPrecautions: string | null;
  ppeChecklist: Record<string, boolean>;
  ppeInspectionRemarks: string | null;
  safetyChecklist: Record<string, string>;
  safetyOfficerName: string | null;
  safetyOfficerEmployeeId: string | null;
  managerName: string | null;
  managerEmployeeId: string | null;
  approvalDate: string | null;
  approvedByName: string | null;
  approvalRemarks: string | null;
  rejectionReason: string | null;
  validUntil: string;
  remarks: string | null;
  attachmentId: string | null;
  documentAvailable: boolean;
  documents: SafetySlipDocument[];
  slipNumber: string;
  slipDate: string;
  documentDate: string;
  approvalStatus: string;
  status: string;
  createdAt: string;
  submittedBy: string;
}

interface SafetySlipDocument {
  id: string;
  documentType: string;
  originalFileName: string;
  mediaType: string;
  scanStatus: string;
}

interface ProjectSiteOption {
  id: string;
  name: string;
}

interface DepartmentOption {
  id: string;
  name: string;
}

interface SafetySlipHistoryEntry {
  action: string;
  status: string;
  occurredAt: string;
  actorEmail: string | null;
  rejectionReason: string | null;
  changes: string | null;
}

interface PerformanceDetail {
  parameterName: string;
  rating: number;
  comments: string | null;
}

interface PerformanceRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  clientId: string | null;
  periodStart: string;
  periodEnd: string;
  status: string;
  managerComments: string | null;
  details: PerformanceDetail[];
}

interface ReferralRecord {
  id: string;
  referrerEmail: string;
  category: string;
  referredName: string;
  referredContact: string | null;
  details: string | null;
  status: string;
  submittedAt: string;
  reviewedAt: string | null;
  candidateEmail: string | null;
  alternativeMobile: string | null;
  gender: string | null;
  dateOfBirth: string | null;
  currentLocation: string | null;
  preferredLocation: string | null;
  highestQualification: string | null;
  totalExperience: string | null;
  relevantExperience: string | null;
  currentCompany: string | null;
  currentCTC: string | null;
  expectedCTC: string | null;
  noticePeriod: string | null;
  skills: string | null;
  designationAppliedFor: string | null;
  jobPosition: string | null;
  additionalComments: string | null;
  stage: string;
  reward: {
    id: string;
    amount: number;
    currencyCode: string;
    status: string;
    approvedAt: string | null;
    paidAt: string | null;
    paymentReference: string | null;
  } | null;
}

interface EmployeeOption {
  id: string;
  employeeCode: string;
  fullName: string;
  mobileNumber: string | null;
  departmentId: string | null;
  departmentName: string | null;
  designationName: string | null;
  employmentStatus: string;
}

interface EmployeeDirectoryResponse {
  items: EmployeeOption[];
}

interface ClientOption {
  id: string;
  companyName: string;
}

interface SafetySlipLookupsResponse {
  clients: ClientOption[];
  departments: DepartmentOption[];
  employees: EmployeeOption[];
  submittedBy: string;
}

type SafetySlipDocumentType =
  | 'Employee ID Proof'
  | 'Safety Training Certificate'
  | 'Risk Assessment Document'
  | 'Site Inspection Photos'
  | 'Other Supporting Documents';

const SAFETY_TYPES = [
  'General Safety Permit',
  'Work at Height Permit',
  'Electrical Work Permit',
  'Hot Work Permit',
  'Confined Space Entry Permit',
  'Excavation Work Permit',
  'Heavy Equipment Operation',
  'Lifting Operations Permit',
  'Maintenance Work Permit',
  'Chemical Handling Permit',
];

const SAFETY_HAZARDS = [
  'Working at height',
  'Electrical exposure',
  'Hot work / fire',
  'Confined space',
  'Excavation or trench',
  'Heavy equipment',
  'Lifting operations',
  'Falling objects',
  'Chemical exposure',
  'Noise exposure',
  'Manual handling',
  'Slips, trips or falls',
];

const SAFETY_PPE = [
  { key: 'helmet', label: 'Safety Helmet' },
  { key: 'safetyShoes', label: 'Safety Shoes' },
  { key: 'safetyGloves', label: 'Safety Gloves' },
  { key: 'safetyGoggles', label: 'Safety Goggles' },
  { key: 'reflectiveJacket', label: 'Reflective Jacket' },
  { key: 'safetyHarness', label: 'Safety Harness' },
  { key: 'respirator', label: 'Face Mask / Respirator' },
  { key: 'earProtection', label: 'Ear Protection' },
  { key: 'fireExtinguisher', label: 'Fire Extinguisher' },
  { key: 'firstAidKit', label: 'First Aid Kit' },
] as const;

const SAFETY_CHECKLIST = [
  { key: 'workplaceInspected', label: 'Workplace inspected' },
  { key: 'emergencyExitAvailable', label: 'Emergency exit available' },
  { key: 'firstAidAvailable', label: 'First aid available' },
  { key: 'fireSafetyChecked', label: 'Fire safety checked' },
  { key: 'electricalSafetyChecked', label: 'Electrical safety checked' },
  { key: 'warningSignsDisplayed', label: 'Proper warning signs displayed' },
  { key: 'workersBriefed', label: 'Workers briefed on safety' },
] as const;

@Component({
  selector: 'app-admin-brs-management',
  imports: [
    AppDateInputComponent,
    AppDatePipe,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatDialogModule,
    MatPaginatorModule,
    MatSelectModule,
    ReactiveFormsModule,
    SearchableDropdownModule,
  ],
  templateUrl: './admin-brs-management.component.html',
  styleUrl: './admin-brs-management.component.scss',
})
export class AdminBrsManagementComponent {
  protected readonly Math = Math;
  protected readonly Number = Number;
  @ViewChild('safetyEditorDialog') private safetyEditorDialog!: TemplateRef<unknown>;
  @ViewChild('performanceEditorDialog') private performanceEditorDialog!: TemplateRef<unknown>;
  @ViewChild('performanceReviewDialog') private performanceReviewDialog!: TemplateRef<unknown>;
  @ViewChild('referralEditorDialog') private referralEditorDialog!: TemplateRef<unknown>;

  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly permissions = inject(PermissionsService);
  protected readonly notifications = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthService);
  private safetyEditorDialogRef: MatDialogRef<unknown> | null = null;
  private performanceEditorDialogRef: MatDialogRef<unknown> | null = null;
  private performanceReviewDialogRef: MatDialogRef<unknown> | null = null;
  private referralEditorDialogRef: MatDialogRef<unknown> | null = null;

  protected readonly moduleKey = signal('safety-slip-management');
  protected readonly title = signal('Safety Slip Management');
  protected readonly description = signal('Create, review and track client safety slips.');
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly loadError = signal(false);
  protected readonly lookupError = signal('');
  protected readonly employeesLoading = signal(true);
  protected readonly clientsLoading = signal(true);
  protected readonly projectsLoading = signal(false);
  protected readonly editorOpen = signal(false);
  protected readonly editorTitle = signal('Create record');
  protected readonly activeTab = signal('slips');
  protected readonly search = signal('');
  protected readonly safetySlips = signal<SafetySlipRecord[]>([]);
  protected readonly safetyStatusOptions = [
    'Draft',
    'Pending',
    'Under Inspection',
    'Active',
    'Expired',
    'Rejected',
    'Closed',
    'Cancelled',
  ];
  protected readonly safetyStatusFilter = signal('');
  protected readonly safetyDocumentFilter = signal('all');
  protected readonly safetyTypeFilter = signal('');
  protected readonly safetyTypeOptions = computed(() =>
    [...new Set(this.safetySlips()
      .map(row => String(row.safetyType || '').trim())
      .filter(Boolean))]
      .sort((a, b) => a.localeCompare(b)),
  );
  protected readonly safetyPageIndex = signal(0);
  protected readonly safetyPageSize = signal(25);
  protected readonly filteredSafetySlips = computed(() => {
    const query = this.search().trim().toLowerCase();
    const status = this.safetyStatusFilter();
    const documentFilter = this.safetyDocumentFilter();
    const safetyType = this.safetyTypeFilter();
    return this.safetySlips().filter(row => {
      const matchesQuery = !query || [
        row.slipNumber,
        row.clientName,
        row.projectSiteName,
        row.employeeName,
        row.employeeCode,
        row.safetyType,
        row.status,
        row.approvalStatus,
        row.departmentName,
        row.workLocation,
        row.supervisorName,
        row.safetyOfficerName,
        row.managerName,
      ].some(value => String(value ?? '').toLowerCase().includes(query)) ||
        row.documents.some(document => [
          document.documentType,
          document.originalFileName,
          document.scanStatus,
        ].some(value => String(value ?? '').toLowerCase().includes(query)));
      const matchesStatus = !status || row.status === status;
      const matchesDocuments = documentFilter === 'all' ||
        (documentFilter === 'with' ? row.documentAvailable : !row.documentAvailable);
      const matchesType = !safetyType || row.safetyType === safetyType;
      return matchesQuery && matchesStatus && matchesDocuments && matchesType;
    });
  });
  protected readonly visibleSafetySlips = computed(() => {
    const start = this.safetyPageIndex() * this.safetyPageSize();
    return this.filteredSafetySlips().slice(start, start + this.safetyPageSize());
  });
  protected readonly performanceSheets = signal<PerformanceRecord[]>([]);
  protected readonly referrals = signal<ReferralRecord[]>([]);
  protected readonly referralDashboard = signal<any | null>(null);
  protected readonly referralResume = signal<File | null>(null);
  protected readonly selectedReferral = signal<ReferralRecord | null>(null);
  protected readonly editingReferral = signal(false);
  protected readonly referralLink = signal(this.buildReferralLink());
  protected readonly referralStatusFilter = signal('');
  protected readonly referralDateFrom = signal('');
  protected readonly referralDateTo = signal('');
  protected readonly referralDateFromControl = this.fb.control('');
  protected readonly referralDateToControl = this.fb.control('');
  protected readonly referralPageIndex = signal(0);
  protected readonly referralPageSize = signal(10);
  protected readonly filteredReferrals = computed(() => {
    const query = this.search().trim().toLowerCase();
    const status = this.referralStatusFilter();
    const dateFrom = this.referralDateFrom();
    const dateTo = this.referralDateTo();
    return this.referrals().filter(row => {
      const matchesQuery = !query || [
        row.referredName,
        row.candidateEmail,
        row.referredContact,
        row.jobPosition,
        row.status,
        row.category,
      ].some(value => String(value ?? '').toLowerCase().includes(query));
      const matchesStatus = !status || row.status === status || row.stage === status;
      const date = String(row.submittedAt ?? '').slice(0, 10);
      const matchesDate = (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
      return matchesQuery && matchesStatus && matchesDate;
    });
  });
  protected readonly visibleReferrals = computed(() => {
    const start = this.referralPageIndex() * this.referralPageSize();
    return this.filteredReferrals().slice(start, start + this.referralPageSize());
  });
  protected readonly employees = signal<EmployeeOption[]>([]);
  protected readonly clients = signal<ClientOption[]>([]);
  protected readonly departments = signal<DepartmentOption[]>([]);
  protected readonly projectSites = signal<ProjectSiteOption[]>([]);
  protected readonly submittedBy = signal('');
  protected readonly editingSafetyId = signal<string | null>(null);
  protected readonly expandedSafetyId = signal<string | null>(null);
  protected readonly reviewingSafetyId = signal<string | null>(null);
  protected readonly safetyFiles = signal<Record<SafetySlipDocumentType, File[]>>({
    'Employee ID Proof': [],
    'Safety Training Certificate': [],
    'Risk Assessment Document': [],
    'Site Inspection Photos': [],
    'Other Supporting Documents': [],
  });
  protected readonly editingPerformanceId = signal<string | null>(null);
  protected readonly reviewingPerformance = signal<PerformanceRecord | null>(null);
  protected readonly rewardReferralId = signal<string | null>(null);
  protected readonly historySlipId = signal<string | null>(null);
  protected readonly historyEntries = signal<SafetySlipHistoryEntry[]>([]);
  protected readonly historyLoading = signal(false);
  protected readonly historyError = signal(false);
  protected readonly performanceCriteria = PERFORMANCE_CRITERIA;
  protected readonly safetyTypes = SAFETY_TYPES;
  protected readonly safetyHazards = SAFETY_HAZARDS;
  protected readonly safetyPpe = SAFETY_PPE;
  protected readonly safetyChecklist = SAFETY_CHECKLIST;
  protected readonly safetyDocumentTypes: ReadonlyArray<{
    type: SafetySlipDocumentType;
    multiple: boolean;
  }> = [
    { type: 'Employee ID Proof', multiple: false },
    { type: 'Safety Training Certificate', multiple: false },
    { type: 'Risk Assessment Document', multiple: false },
    { type: 'Site Inspection Photos', multiple: true },
    { type: 'Other Supporting Documents', multiple: true },
  ];
  protected readonly referralCategories = [
    { label: 'Water Bottle', value: 'Water Bottle' },
    { label: 'Attendance', value: 'Attendance' },
    { label: 'Manpower', value: 'Man Power' },
    { label: 'Client', value: 'Client' },
    { label: 'Digital Marketing', value: 'Digital Marketing' },
  ];

  private lookupsRequested = false;

  protected readonly safetyForm = this.fb.group({
    clientId: ['', Validators.required],
    projectSiteId: ['__new__', Validators.required],
    projectSiteName: ['', Validators.maxLength(180)],
    slipDate: ['', Validators.required],
    safetyType: ['', Validators.required],
    priority: ['Medium', Validators.required],
    departmentId: ['', Validators.required],
    workLocation: ['', [Validators.required, Validators.maxLength(300)]],
    employeeId: ['', Validators.required],
    supervisorEmployeeId: ['', Validators.required],
    workerCount: [1, [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)]],
    workDescription: ['', [Validators.required, Validators.maxLength(2000)]],
    workCategory: ['', Validators.required],
    workStartDate: ['', Validators.required],
    workEndDate: ['', Validators.required],
    workStartTime: ['', Validators.required],
    workEndTime: ['', Validators.required],
    potentialHazards: this.fb.control<string[]>([], Validators.required),
    riskLevel: ['', Validators.required],
    safetyPrecautions: ['', [Validators.required, Validators.maxLength(4000)]],
    helmet: [false],
    safetyShoes: [false],
    safetyGloves: [false],
    safetyGoggles: [false],
    reflectiveJacket: [false],
    safetyHarness: [false],
    respirator: [false],
    earProtection: [false],
    fireExtinguisher: [false],
    firstAidKit: [false],
    ppeInspectionRemarks: ['', Validators.maxLength(2000)],
    workplaceInspected: ['', Validators.required],
    emergencyExitAvailable: ['', Validators.required],
    firstAidAvailable: ['', Validators.required],
    fireSafetyChecked: ['', Validators.required],
    electricalSafetyChecked: ['', Validators.required],
    warningSignsDisplayed: ['', Validators.required],
    workersBriefed: ['', Validators.required],
    remarks: ['', Validators.maxLength(2000)],
    safetyOfficerEmployeeId: ['', Validators.required],
    managerEmployeeId: ['', Validators.required],
  }, {
    validators: control => {
      const startDate = String(control.get('workStartDate')?.value ?? '');
      const endDate = String(control.get('workEndDate')?.value ?? '');
      const startTime = String(control.get('workStartTime')?.value ?? '');
      const endTime = String(control.get('workEndTime')?.value ?? '');
      if (startDate && endDate && endDate < startDate) return { invalidWorkWindow: true };
      if (startDate && startDate === endDate && startTime && endTime && endTime <= startTime) {
        return { invalidWorkWindow: true };
      }
      return null;
    },
  });

  protected readonly safetyReviewForm = this.fb.group({
    status: ['Under Inspection', Validators.required],
    rejectionReason: ['', Validators.maxLength(2000)],
    approvalRemarks: ['', Validators.maxLength(2000)],
  });

  protected readonly performanceForm = this.fb.group({
    employeeId: ['', Validators.required],
    clientId: [''],
    period: [this.currentMonth(), Validators.required],
    managerComments: ['', Validators.maxLength(2000)],
    criteria: this.fb.array(
      PERFORMANCE_CRITERIA.map(() => this.fb.group({
        rating: [0, [Validators.required, Validators.min(1), Validators.max(5)]],
        comments: ['', Validators.maxLength(500)],
      })),
    ),
  });

  protected readonly referralForm = this.fb.group({
    candidateFullName: ['', [Validators.required, Validators.maxLength(160)]],
    candidateEmail: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
    mobileNumber: ['', [Validators.required, Validators.pattern(/^[+]?[0-9\s()-]{7,20}$/)]],
    alternativeMobileNumber: ['', [Validators.pattern(/^[+]?[0-9\s()-]{7,20}$/)]],
    gender: ['', Validators.required],
    dateOfBirth: ['', Validators.required],
    currentLocation: ['', Validators.required],
    preferredLocation: ['', Validators.required],
    highestQualification: ['', Validators.required],
    totalExperience: ['', Validators.required],
    relevantExperience: ['', Validators.required],
    currentCompany: [''],
    currentCTC: [''],
    expectedCTC: ['', Validators.required],
    noticePeriod: ['', Validators.required],
    skills: ['', [Validators.required, Validators.maxLength(2000)]],
    designationAppliedFor: ['', [Validators.required, Validators.maxLength(200)]],
    jobPosition: ['', [Validators.required, Validators.maxLength(200)]],
    additionalComments: ['', Validators.maxLength(4000)],
  });

  protected readonly rewardForm = this.fb.group({
    amount: [0, [Validators.required, Validators.min(0)]],
    currencyCode: ['INR', [Validators.required, Validators.pattern(/^[A-Za-z]{3}$/)]],
  });

  constructor() {
    this.referralDateFromControl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(value => this.setReferralDateFrom(value));
    this.referralDateToControl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(value => this.setReferralDateTo(value));
    this.permissions.load().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      error: () => this.lookupError.set('Access permissions could not be loaded.'),
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const configuredKey = this.route.snapshot.data['moduleKey'] as string | undefined;
      const key = params.get('moduleKey') ?? configuredKey ?? 'safety-slip-management';
      this.moduleKey.set(key);
      this.configure(key);
      if (key !== 'refer-and-earn' && !this.lookupsRequested) {
        this.lookupsRequested = true;
        this.loadLookups();
      }
      this.load();
    });
  }

  protected allows(permission: string): boolean {
    return this.permissions.loaded() && this.permissions.allows(permission);
  }

  protected canCreate(): boolean {
    if (this.moduleKey() === 'safety-slip-management') return this.allows('SafetySlip.Create');
    if (this.moduleKey() === 'performance-management') return this.allows('Performance.Create');
    return this.moduleKey() === 'refer-and-earn' && this.allows('Referral.Create');
  }

  protected createLabel(): string {
    if (this.moduleKey() === 'safety-slip-management') return 'Create Safety Slip';
    if (this.moduleKey() === 'performance-management') return 'Create Performance Sheet';
    return 'Add referral';
  }

  protected setTab(tab: string): void {
    this.activeTab.set(tab);
    this.search.set('');
  }

  protected setSafetyStatusFilter(status: string): void {
    this.safetyStatusFilter.set(status);
    this.safetyPageIndex.set(0);
  }

  protected setSafetyDocumentFilter(filter: string): void {
    this.safetyDocumentFilter.set(filter);
    this.safetyPageIndex.set(0);
  }

  protected setSafetyTypeFilter(safetyType: string): void {
    this.safetyTypeFilter.set(safetyType);
    this.safetyPageIndex.set(0);
  }

  protected changeSafetyPage(event: PageEvent): void {
    this.safetyPageIndex.set(event.pageIndex);
    this.safetyPageSize.set(event.pageSize);
  }

  protected openEditor(): void {
    this.editingPerformanceId.set(null);
    this.rewardReferralId.set(null);
    this.selectedReferral.set(null);
    this.editingReferral.set(false);
    this.editorTitle.set(this.createLabel());
    if (this.moduleKey() === 'safety-slip-management') {
      this.editingSafetyId.set(null);
      this.safetyForm.reset();
      this.safetyForm.controls.slipDate.setValue(this.today());
      this.onSafetyProjectChange();
      this.projectSites.set([]);
      this.resetSafetyFiles();
    } else if (this.moduleKey() === 'performance-management') {
      this.resetPerformanceForm();
      this.openPerformanceEditorDialog();
      return;
    } else {
      this.referralForm.reset({
        candidateFullName: '',
        candidateEmail: '',
        mobileNumber: '',
        alternativeMobileNumber: '',
        gender: '',
        dateOfBirth: '',
        currentLocation: '',
        preferredLocation: '',
        highestQualification: '',
        totalExperience: '',
        relevantExperience: '',
        currentCompany: '',
        currentCTC: '',
        expectedCTC: '',
        noticePeriod: '',
        skills: '',
        designationAppliedFor: '',
        jobPosition: '',
        additionalComments: '',
      });
      this.referralResume.set(null);
    }
    this.editorOpen.set(true);
    if (this.moduleKey() === 'safety-slip-management') {
      this.openSafetyEditorDialog();
    } else if (this.moduleKey() === 'refer-and-earn') {
      this.openReferralEditorDialog();
    }
  }

  protected cancelEditor(): void {
    this.safetyEditorDialogRef?.close();
    this.safetyEditorDialogRef = null;
    this.performanceEditorDialogRef?.close();
    this.performanceEditorDialogRef = null;
    this.referralEditorDialogRef?.close();
    this.referralEditorDialogRef = null;
    this.editorOpen.set(false);
    this.editingSafetyId.set(null);
    this.editingPerformanceId.set(null);
    this.rewardReferralId.set(null);
    this.selectedReferral.set(null);
    this.editingReferral.set(false);
    this.resetSafetyFiles();
    this.performanceForm.controls.employeeId.enable();
    this.performanceForm.controls.clientId.enable();
  }

  protected onSafetyClientChange(): void {
    const clientId = this.safetyForm.controls.clientId.value;
    this.projectSites.set([]);
    this.safetyForm.controls.projectSiteId.setValue('__new__');
    this.safetyForm.controls.projectSiteName.setValue('');
    this.onSafetyProjectChange();
    if (!clientId) return;

    this.projectsLoading.set(true);
    this.http.get<ProjectSiteOption[]>('/api/v1/admin/safety-slips/projects', {
      params: { clientId },
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: sites => {
        this.projectSites.set(sites);
        this.projectsLoading.set(false);
      },
      error: () => {
        this.projectsLoading.set(false);
        this.lookupError.set('Project / site options could not be loaded.');
      },
    });
  }

  protected onSafetyProjectChange(): void {
    const projectSiteName = this.safetyForm.controls.projectSiteName;
    if (this.safetyForm.controls.projectSiteId.value === '__new__') {
      projectSiteName.setValidators([Validators.required, Validators.maxLength(180)]);
    } else {
      projectSiteName.setValidators([Validators.maxLength(180)]);
      projectSiteName.setValue('');
    }
    projectSiteName.updateValueAndValidity();
  }

  protected onSafetyEmployeeChange(): void {
    const employee = this.selectedSafetyEmployee();
    if (employee?.departmentId) {
      this.safetyForm.controls.departmentId.setValue(employee.departmentId);
    }
  }

  protected selectedSafetyEmployee(): EmployeeOption | undefined {
    const employeeId = this.safetyForm.controls.employeeId.value;
    return this.employees().find(employee => employee.id === employeeId);
  }

  protected submittedByValue(): string {
    const edited = this.safetySlips().find(slip => slip.id === this.editingSafetyId());
    return edited?.submittedBy || this.submittedBy();
  }

  protected editingSafetyStatus(): string {
    return this.safetySlips().find(slip => slip.id === this.editingSafetyId())?.approvalStatus || '';
  }

  protected editingSafetySlipNumber(): string {
    return this.safetySlips().find(slip => slip.id === this.editingSafetyId())?.slipNumber || '';
  }

  protected editingSafetyApprovalDate(): string {
    return this.safetySlips().find(slip => slip.id === this.editingSafetyId())?.approvalDate || '';
  }

  protected selectSafetyDocuments(event: Event, type: SafetySlipDocumentType): void {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) return;
    const files = Array.from(input.files ?? []);
    if (files.some(file => !this.isValidSafetyFile(file))) {
      input.value = '';
      this.notifications.error('Choose PDF, PNG or JPEG files smaller than 10 MB each.');
      return;
    }
    const next = { ...this.safetyFiles() };
    next[type] = files;
    const totalFiles = Object.values(next).reduce((count, selected) => count + selected.length, 0);
    const totalBytes = Object.values(next).reduce(
      (size, selected) => size + selected.reduce((fileSize, file) => fileSize + file.size, 0),
      0,
    );
    if (totalFiles > 10 || totalBytes > 30 * 1024 * 1024) {
      input.value = '';
      this.notifications.error('Upload no more than 10 files or 30 MB in total.');
      return;
    }
    if (!this.safetyDocumentTypes.find(option => option.type === type)?.multiple && files.length > 1) {
      input.value = '';
      this.notifications.error('Choose one file for this document category.');
      return;
    }
    this.safetyFiles.set(next);
  }

  protected removeSafetyFile(type: SafetySlipDocumentType, index: number): void {
    const next = { ...this.safetyFiles() };
    next[type] = next[type].filter((_, fileIndex) => fileIndex !== index);
    this.safetyFiles.set(next);
  }

  protected saveSafetySlip(status: 'Draft' | 'Pending' = 'Pending'): void {
    if (this.safetyForm.invalid || this.saving()) {
      this.safetyForm.markAllAsTouched();
      return;
    }
    const form = this.safetyForm.getRawValue();
    const payload = {
      ...form,
      workerCount: Number(form.workerCount),
      projectSiteName: form.projectSiteName.trim(),
      workLocation: form.workLocation.trim(),
      workDescription: form.workDescription.trim(),
      safetyPrecautions: form.safetyPrecautions.trim(),
      potentialHazards: form.potentialHazards,
      ppeChecklist: Object.fromEntries(
        this.safetyPpe.map(item => [item.key, form[item.key]]),
      ),
      safetyChecklist: Object.fromEntries(
        this.safetyChecklist.map(item => [item.key, form[item.key]]),
      ),
      approvalStatus: status,
    };
    const editingId = this.editingSafetyId();
    const request = editingId
      ? this.http.put<SafetySlipRecord>(
          `/api/v1/admin/safety-slips/${encodeURIComponent(editingId)}`,
          payload,
        )
      : this.http.post<SafetySlipRecord>('/api/v1/admin/safety-slips', payload);
    this.saving.set(true);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: slip => {
        const selectedFiles = Object.entries(this.safetyFiles())
          .flatMap(([type, files]) => files.map(file => ({ type, file })));
        if (!selectedFiles.length) {
          this.finishSafetySave(editingId ? 'Safety slip updated.' : status === 'Draft'
            ? 'Safety slip saved as draft.'
            : 'Safety slip submitted for approval.');
          return;
        }
        const documents = new FormData();
        selectedFiles.forEach(({ type, file }) => {
          documents.append('files', file, file.name);
        });
        documents.append('documentTypes', JSON.stringify(selectedFiles.map(item => item.type)));
        this.http.post(
          `/api/v1/admin/safety-slips/${encodeURIComponent(slip.id)}/documents`,
          documents,
        ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: () => this.finishSafetySave(editingId ? 'Safety slip updated.' : status === 'Draft'
            ? 'Safety slip saved as draft.'
            : 'Safety slip submitted for approval. Documents are queued for malware scanning.'),
          error: () => {
            this.saving.set(false);
            this.cancelEditor();
            this.notifications.warning('Safety slip was saved, but its documents could not be uploaded.');
            this.load();
          },
        });
      },
      error: () => {
        this.saving.set(false);
        this.notifications.error('Safety slip could not be saved. Check the required fields and permissions.');
      },
    });
  }

  protected editSafetySlip(record: SafetySlipRecord): void {
    if (!record.clientId) return;
    this.editingSafetyId.set(record.id);
    this.editorTitle.set(`Edit safety slip · ${record.slipNumber}`);
    this.resetSafetyFiles();
    this.safetyForm.reset({
      clientId: record.clientId,
      projectSiteId: record.projectSiteId || '__new__',
      projectSiteName: '',
      slipDate: record.slipDate,
      safetyType: record.safetyType || '',
      priority: record.priority || 'Medium',
      departmentId: record.departmentId || '',
      workLocation: record.workLocation || '',
      employeeId: record.employeeId || '',
      supervisorEmployeeId: record.supervisorEmployeeId || '',
      workerCount: record.workerCount || 1,
      workDescription: record.workDescription || '',
      workCategory: record.workCategory || '',
      workStartDate: record.workStartDate || '',
      workEndDate: record.workEndDate || '',
      workStartTime: record.workStartTime?.slice(0, 5) || '',
      workEndTime: record.workEndTime?.slice(0, 5) || '',
      potentialHazards: record.potentialHazards || [],
      riskLevel: record.riskLevel || '',
      safetyPrecautions: record.safetyPrecautions || '',
      helmet: record.ppeChecklist?.['helmet'] ?? false,
      safetyShoes: record.ppeChecklist?.['safetyShoes'] ?? false,
      safetyGloves: record.ppeChecklist?.['safetyGloves'] ?? false,
      safetyGoggles: record.ppeChecklist?.['safetyGoggles'] ?? false,
      reflectiveJacket: record.ppeChecklist?.['reflectiveJacket'] ?? false,
      safetyHarness: record.ppeChecklist?.['safetyHarness'] ?? false,
      respirator: record.ppeChecklist?.['respirator'] ?? false,
      earProtection: record.ppeChecklist?.['earProtection'] ?? false,
      fireExtinguisher: record.ppeChecklist?.['fireExtinguisher'] ?? false,
      firstAidKit: record.ppeChecklist?.['firstAidKit'] ?? false,
      ppeInspectionRemarks: record.ppeInspectionRemarks || '',
      workplaceInspected: record.safetyChecklist?.['workplaceInspected'] || '',
      emergencyExitAvailable: record.safetyChecklist?.['emergencyExitAvailable'] || '',
      firstAidAvailable: record.safetyChecklist?.['firstAidAvailable'] || '',
      fireSafetyChecked: record.safetyChecklist?.['fireSafetyChecked'] || '',
      electricalSafetyChecked: record.safetyChecklist?.['electricalSafetyChecked'] || '',
      warningSignsDisplayed: record.safetyChecklist?.['warningSignsDisplayed'] || '',
      workersBriefed: record.safetyChecklist?.['workersBriefed'] || '',
      remarks: record.remarks || '',
      safetyOfficerEmployeeId: record.safetyOfficerEmployeeId || '',
      managerEmployeeId: record.managerEmployeeId || '',
    });
    this.onSafetyProjectChange();
    this.editorOpen.set(true);
    this.openSafetyEditorDialog();
    this.projectsLoading.set(true);
    this.http.get<ProjectSiteOption[]>('/api/v1/admin/safety-slips/projects', {
      params: { clientId: record.clientId },
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: sites => {
        this.projectSites.set(sites);
        this.projectsLoading.set(false);
      },
      error: () => {
        this.projectsLoading.set(false);
        this.lookupError.set('Project / site options could not be loaded.');
      },
    });
  }

  protected savePerformance(): void {
    if (this.performanceForm.invalid || this.saving()) {
      this.performanceForm.markAllAsTouched();
      return;
    }
    const form = this.performanceForm.getRawValue();
    const period = this.periodDates(form.period);
    if (!period) {
      this.notifications.error('Choose a valid performance period.');
      return;
    }
    const details = form.criteria.map((criterion, index) => ({
      parameterName: PERFORMANCE_CRITERIA[index].key,
      rating: Number(criterion.rating),
      comments: criterion.comments.trim() || null,
    }));
    const updateBody = {
      periodStart: period.start,
      periodEnd: period.end,
      managerComments: form.managerComments || null,
      details,
    };
    const id = this.editingPerformanceId();
    const request = id
      ? this.http.put(
          `/api/v1/admin/performance/${encodeURIComponent(id)}`,
          updateBody,
        )
      : this.http.post('/api/v1/admin/performance', {
          employeeId: form.employeeId,
          clientId: form.clientId || null,
          ...updateBody,
        });
    this.send(request, id ? 'Performance sheet saved.' : 'Performance sheet created.');
  }

  protected editPerformance(record: PerformanceRecord): void {
    this.editingPerformanceId.set(record.id);
    this.editorTitle.set('Update draft performance sheet');
    const period = record.periodStart.slice(0, 7);
    this.performanceForm.reset({
      employeeId: record.employeeId,
      clientId: record.clientId ?? '',
      period,
      managerComments: record.managerComments ?? '',
      criteria: PERFORMANCE_CRITERIA.map(criterion => {
        const detail = record.details.find(
          item => item.parameterName.toLowerCase() === criterion.key.toLowerCase(),
        );
        return {
          rating: detail?.rating ?? 0,
          comments: detail?.comments ?? '',
        };
      }),
    });
    this.performanceForm.controls.employeeId.disable();
    this.performanceForm.controls.clientId.disable();
    this.openPerformanceEditorDialog();
  }

  protected reviewPerformance(record: PerformanceRecord): void {
    if (this.performanceReviewDialogRef) return;
    this.reviewingPerformance.set(record);
    this.performanceReviewDialogRef = this.dialog.open(this.performanceReviewDialog, {
      ariaLabelledBy: 'performance-review-title',
      width: 'min(1040px, 98vw)',
      height: 'min(820px, 96vh)',
      maxWidth: '98vw',
      maxHeight: '96vh',
      panelClass: ['app-details-dialog-panel', 'performance-review-dialog'],
      autoFocus: false,
    });
    this.performanceReviewDialogRef.afterClosed().subscribe(() => {
      this.performanceReviewDialogRef = null;
      this.reviewingPerformance.set(null);
    });
  }

  protected approvePerformance(record: PerformanceRecord): void {
    this.reviewPerformanceStatus(record, 'Approved');
  }

  protected rejectPerformance(record: PerformanceRecord): void {
    this.reviewPerformanceStatus(record, 'Rejected');
  }

  protected performanceOverall(record: PerformanceRecord): string {
    const ratings = record.details.map(detail => Number(detail.rating)).filter(rating => rating > 0);
    return ratings.length
      ? `${(ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length).toFixed(1)} / 5`
      : '—';
  }

  protected criterionAverage(criterion: string): string {
    const ratings = this.performanceSheets()
      .flatMap(sheet => sheet.details)
      .filter(detail => detail.parameterName.toLowerCase() === criterion.toLowerCase())
      .map(detail => Number(detail.rating))
      .filter(rating => rating > 0);
    return ratings.length
      ? (ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length).toFixed(1)
      : '0.0';
  }

  protected criterionAveragePercent(criterion: string): number {
    const average = Number(this.criterionAverage(criterion));
    return Math.max(0, Math.min(100, average * 20));
  }

  protected overallRating(): string {
    const ratings = this.performanceForm.controls.criteria.getRawValue()
      .map(criterion => Number(criterion.rating))
      .filter(rating => rating >= 1 && rating <= 5);
    return ratings.length
      ? `${(ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length).toFixed(1)} / 5`
      : '— / 5';
  }

  protected clientName(clientId: string | null): string {
    if (!clientId) return 'Not assigned';
    return this.clients().find(client => client.id === clientId)?.companyName ?? clientId;
  }

  protected downloadPerformanceSheet(record: PerformanceRecord): void {
    const rows = [
      ['Employee', record.employeeName],
      ['Client / Project', this.clientName(record.clientId)],
      ['Performance Period', `${record.periodStart} - ${record.periodEnd}`],
      ['Status', record.status],
      ['Overall Rating', this.performanceOverall(record)],
      ['Manager Comments', record.managerComments ?? ''],
      [],
      ['Criterion', 'Rating (1-5)', 'Remarks'],
      ...record.details.map(detail => [
        detail.parameterName,
        String(detail.rating),
        detail.comments ?? '',
      ]),
    ];
    this.downloadCsv(
      `performance-${record.employeeName.replace(/[^A-Za-z0-9-]+/g, '-')}.csv`,
      rows,
    );
  }

  protected submitReferral(): void {
    if (this.selectedReferral()) {
      this.updateReferral();
      return;
    }
    if (this.referralForm.invalid || this.saving()) {
      this.referralForm.markAllAsTouched();
      return;
    }
    const form = this.referralForm.getRawValue();
    this.saving.set(true);
    const data = new FormData();
    Object.entries(form).forEach(([key, value]) => data.append(key, String(value ?? '').trim()));
    const resume = this.referralResume();
    if (resume) data.append('resume', resume, resume.name);
    this.http.post('/api/v1/admin/referrals', data).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saving.set(false);
        this.cancelEditor();
        this.notifications.success('Referral submitted.', 3500);
        this.load();
      },
      error: error => {
        this.saving.set(false);
        if (error.status === 404) {
          this.notifications.error('No user account was found for that referrer email.');
          return;
        }
        this.notifications.error('Referral could not be submitted. Check the fields and permissions.');
      },
    });
  }

  protected openReferralDetails(record: ReferralRecord): void {
    if (this.referralEditorDialogRef) return;
    this.selectedReferral.set(record);
    this.editingReferral.set(false);
    this.populateReferralForm(record);
    this.referralResume.set(null);
    this.editorOpen.set(true);
    this.openReferralEditorDialog();
  }

  protected startReferralEdit(record: ReferralRecord): void {
    if (!this.canEditReferral(record) || this.saving()) return;
    this.populateReferralForm(record);
    this.editingReferral.set(true);
  }

  protected cancelReferralEdit(): void {
    const record = this.selectedReferral();
    if (!record) return;
    this.populateReferralForm(record);
    this.referralResume.set(null);
    this.editingReferral.set(false);
  }

  protected canEditReferral(record: ReferralRecord): boolean {
    return this.allows('Referral.Update') && this.referralCanBeChanged(record);
  }

  protected canDeleteReferral(record: ReferralRecord): boolean {
    return this.allows('Referral.Delete') && this.referralCanBeChanged(record);
  }

  protected referralCanBeChanged(record: ReferralRecord): boolean {
    return record.status === 'Submitted' && !record.reward;
  }

  protected updateReferral(): void {
    const record = this.selectedReferral();
    if (!record || !this.canEditReferral(record) || this.referralForm.invalid || this.saving()) {
      this.referralForm.markAllAsTouched();
      return;
    }
    const form = this.referralForm.getRawValue();
    const payload = Object.fromEntries(
      Object.entries(form).map(([key, value]) => [key, String(value ?? '').trim()]),
    );
    this.saving.set(true);
    this.http.put(
      `/api/v1/admin/referrals/${encodeURIComponent(record.id)}`,
      payload,
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saving.set(false);
        this.selectedReferral.set({
          ...record,
          referredName: form.candidateFullName.trim(),
          referredContact: form.mobileNumber.trim(),
          candidateEmail: form.candidateEmail.trim(),
          alternativeMobile: form.alternativeMobileNumber.trim() || null,
          gender: form.gender,
          dateOfBirth: form.dateOfBirth,
          currentLocation: form.currentLocation.trim(),
          preferredLocation: form.preferredLocation.trim(),
          highestQualification: form.highestQualification.trim(),
          totalExperience: form.totalExperience.trim(),
          relevantExperience: form.relevantExperience.trim(),
          currentCompany: form.currentCompany.trim() || null,
          currentCTC: form.currentCTC.trim() || null,
          expectedCTC: form.expectedCTC.trim(),
          noticePeriod: form.noticePeriod.trim(),
          skills: form.skills.trim(),
          designationAppliedFor: form.designationAppliedFor.trim(),
          jobPosition: form.jobPosition.trim(),
          additionalComments: form.additionalComments.trim(),
        });
        this.editingReferral.set(false);
        this.referralPageIndex.set(0);
        this.notifications.success('Referral updated.', 3500);
        this.load();
      },
      error: error => {
        this.saving.set(false);
        const message = typeof error.error?.error === 'string'
          ? error.error.error
          : error.status === 403
            ? 'You do not have permission to update referrals.'
            : 'Referral could not be updated. Check the fields and try again.';
        this.notifications.error(message);
      },
    });
  }

  protected deleteReferral(record: ReferralRecord): void {
    if (!this.canDeleteReferral(record) || this.saving()) return;
    this.dialog.open(DeleteConfirmationDialogComponent, {
      width: 'min(440px, calc(100vw - 32px))',
      maxWidth: 'calc(100vw - 32px)',
      autoFocus: false,
      panelClass: 'app-delete-confirmation-panel',
      data: {
        title: 'Delete Referral?',
        question: 'Are you sure you want to delete this referral?',
        recordName: record.referredName,
        impact: 'This submitted referral will be permanently removed. Referrals linked to a reward cannot be deleted.',
      },
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      if (confirmed !== true || this.saving()) return;
      this.saving.set(true);
      this.http.delete(`/api/v1/admin/referrals/${encodeURIComponent(record.id)}`)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: () => {
            this.saving.set(false);
            this.referralPageIndex.set(0);
            this.cancelEditor();
            this.notifications.success('Referral deleted.', 3500);
            this.load();
          },
          error: error => {
            this.saving.set(false);
            const message = typeof error.error?.error === 'string'
              ? error.error.error
              : error.status === 403
                ? 'You do not have permission to delete referrals.'
                : 'Referral could not be deleted. It may have changed status or be linked to a reward.';
            this.notifications.error(message);
          },
        });
    });
  }

  protected reviewReferral(record: ReferralRecord, status: 'Under Review' | 'Approved' | 'Rejected'): void {
    this.send(
      this.http.post(
        `/api/v1/admin/referrals/${encodeURIComponent(record.id)}/review`,
        { status },
      ),
      status === 'Under Review' ? 'Referral moved to review.' : `Referral ${status.toLowerCase()}.`,
    );
  }

  protected openRewardEditor(record: ReferralRecord): void {
    this.rewardReferralId.set(record.id);
    this.editorTitle.set(`Create reward for ${record.referredName}`);
    this.rewardForm.reset({ amount: 0, currencyCode: 'INR' });
    this.editorOpen.set(true);
  }

  protected createReward(): void {
    const referralId = this.rewardReferralId();
    if (!referralId || this.rewardForm.invalid || this.saving()) {
      this.rewardForm.markAllAsTouched();
      return;
    }
    const form = this.rewardForm.getRawValue();
    this.send(
      this.http.post(
        `/api/v1/admin/referrals/${encodeURIComponent(referralId)}/reward`,
        { amount: form.amount, currencyCode: form.currencyCode.toUpperCase() },
      ),
      'Referral reward created.',
    );
  }

  protected updateReward(record: ReferralRecord, status: 'Approved' | 'Rejected' | 'Paid'): void {
    if (!record.reward) return;
    this.send(
      this.http.put(
        `/api/v1/admin/referral-rewards/${encodeURIComponent(record.reward.id)}`,
        { status },
      ),
      `Referral reward marked ${status.toLowerCase()}.`,
    );
  }

  protected rewardSummary(record: ReferralRecord): string {
    return record.reward
      ? `${record.reward.amount.toLocaleString()} ${record.reward.currencyCode} · ${record.reward.status}`
      : 'No reward yet';
  }

  protected paidEarningsSummary(): string {
    return this.earningsSummary(['Paid']);
  }

  protected pendingEarningsSummary(): string {
    return this.earningsSummary(['Pending', 'Approved']);
  }

  protected referralsInCategory(category: string): number {
    return this.referrals().filter(record => record.category === category).length;
  }

  protected toggleSafetyHistory(record: SafetySlipRecord): void {
    if (this.historySlipId() === record.id) {
      this.historySlipId.set(null);
      return;
    }
    this.historySlipId.set(record.id);
    this.historyEntries.set([]);
    this.historyLoading.set(true);
    this.historyError.set(false);
    this.http.get<SafetySlipHistoryEntry[]>(
      `/api/v1/admin/safety-slips/${encodeURIComponent(record.id)}/history`,
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: entries => {
        this.historyEntries.set(entries);
        this.historyLoading.set(false);
      },
      error: () => {
        this.historyError.set(true);
        this.historyLoading.set(false);
      },
    });
  }

  protected historyAction(action: string): string {
    return action.replace(/([a-z])([A-Z])/g, '$1 $2');
  }

  protected toggleSafetyDetails(record: SafetySlipRecord): void {
    this.expandedSafetyId.update(current => current === record.id ? null : record.id);
  }

  protected beginSafetyReview(record: SafetySlipRecord, status: string): void {
    this.reviewingSafetyId.set(record.id);
    this.safetyReviewForm.reset({
      status,
      rejectionReason: '',
      approvalRemarks: '',
    });
    this.updateSafetyReviewValidators(status);
  }

  protected cancelSafetyReview(): void {
    this.reviewingSafetyId.set(null);
  }

  protected safetyReviewOptions(record: SafetySlipRecord): string[] {
    const statuses: Record<string, string[]> = {
      Draft: ['Pending', 'Cancelled'],
      Pending: ['Under Inspection', 'Rejected', 'Cancelled'],
      'Under Inspection': ['Approved', 'Rejected', 'Cancelled'],
      Approved: ['Closed'],
      Rejected: ['Pending', 'Cancelled'],
    };
    return statuses[record.approvalStatus] || [];
  }

  protected updateSafetyReviewStatus(status: string): void {
    this.safetyReviewForm.controls.status.setValue(status);
    this.updateSafetyReviewValidators(status);
  }

  protected saveSafetyReview(record: SafetySlipRecord): void {
    if (this.safetyReviewForm.invalid || this.saving()) {
      this.safetyReviewForm.markAllAsTouched();
      return;
    }
    const form = this.safetyReviewForm.getRawValue();
    this.saving.set(true);
    this.http.post(
      `/api/v1/admin/safety-slips/${encodeURIComponent(record.id)}/review`,
      {
        status: form.status,
        rejectionReason: form.rejectionReason.trim() || null,
        approvalRemarks: form.approvalRemarks.trim() || null,
      },
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saving.set(false);
        this.reviewingSafetyId.set(null);
        this.notifications.success(`Safety slip ${form.status.toLowerCase()}.`, 3500);
        this.load();
      },
      error: () => {
        this.saving.set(false);
        this.notifications.error('Safety slip status could not be updated.');
      },
    });
  }

  protected downloadSafetyDocument(record: SafetySlipRecord, file?: SafetySlipDocument): void {
    const url = file
      ? `/api/v1/admin/safety-slips/${encodeURIComponent(record.id)}/documents/${encodeURIComponent(file.id)}`
      : `/api/v1/admin/safety-slips/${encodeURIComponent(record.id)}/document`;
    this.http.get(
      url,
      { responseType: 'blob' },
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: blob => {
        const extension = blob.type === 'application/pdf'
          ? '.pdf'
          : blob.type === 'image/png' ? '.png' : blob.type === 'image/jpeg' ? '.jpg' : '';
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = file?.originalFileName || `${record.slipNumber}${extension}`;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.notifications.error('The document is unavailable.'),
    });
  }

  protected downloadSafetyPdf(record: SafetySlipRecord): void {
    const url = `/api/v1/admin/safety-slips/${encodeURIComponent(record.id)}/pdf`;
    this.http.get(url, { responseType: 'blob' }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: blob => this.downloadBlob(blob, `${record.slipNumber}.pdf`),
      error: () => this.notifications.error('The safety slip PDF could not be generated.'),
    });
  }

  protected employeeSummary(employee: EmployeeOption | undefined): string {
    return employee ? `${employee.employeeCode} · ${employee.fullName}` : '';
  }

  protected matchesSearch(...values: Array<string | null | undefined>): boolean {
    const query = this.search().trim().toLowerCase();
    return !query || values.some(value => value?.toLowerCase().includes(query));
  }

  protected updateSearch(event: Event): void {
    const input = event.currentTarget;
    if (input instanceof HTMLInputElement) {
      this.search.set(input.value);
      this.safetyPageIndex.set(0);
      this.referralPageIndex.set(0);
    }
  }

  protected setReferralStatusFilter(status: string): void {
    this.referralStatusFilter.set(status);
    this.referralPageIndex.set(0);
  }

  protected setReferralDateFrom(value: string): void {
    this.referralDateFrom.set(value);
    this.referralPageIndex.set(0);
  }

  protected setReferralDateTo(value: string): void {
    this.referralDateTo.set(value);
    this.referralPageIndex.set(0);
  }

  protected changeReferralPage(event: PageEvent): void {
    this.referralPageIndex.set(event.pageIndex);
    this.referralPageSize.set(event.pageSize);
  }

  protected async copyReferralLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.referralLink());
      this.notifications.success('Referral link copied.', 2500);
    } catch {
      this.notifications.error('Referral link could not be copied.');
    }
  }

  protected shareReferral(channel: 'whatsapp' | 'email' | 'native'): void {
    const text = `Submit your referral: ${this.referralLink()}`;
    if (channel === 'whatsapp') {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    } else if (channel === 'email') {
      window.location.href = `mailto:?subject=${encodeURIComponent('Employee referral')}&body=${encodeURIComponent(text)}`;
    } else if (navigator.share) {
      void navigator.share({ title: 'Employee referral', text, url: this.referralLink() });
    } else {
      void this.copyReferralLink();
    }
  }

  protected exportReferrals(format: 'excel' | 'pdf'): void {
    const rows = this.filteredReferrals();
    if (format === 'pdf') {
      window.print();
      return;
    }
    const header = ['Candidate Name', 'Email', 'Mobile', 'Job Position', 'Referral Date', 'Status', 'Reward', 'Payment Status'];
    const csvRows = rows.map(row => [
      row.referredName,
      row.candidateEmail || '',
      row.referredContact || '',
      row.jobPosition || '',
      String(row.submittedAt || '').slice(0, 10),
      row.status,
      row.reward ? String(row.reward.amount) : '',
      row.reward?.status || '',
    ]);
    this.downloadCsv('referrals.csv', [header, ...csvRows]);
  }

  protected selectReferralResume(event: Event): void {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) return;
    const file = input.files?.[0] ?? null;
    const allowed = [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ];
    if (file && (!allowed.includes(file.type) || file.size > 10 * 1024 * 1024)) {
      this.notifications.error('Resume must be PDF, DOC or DOCX and no larger than 10 MB.');
      input.value = '';
      this.referralResume.set(null);
      return;
    }
    this.referralResume.set(file);
  }

  private buildReferralLink(): string {
    const token = this.auth.getAccessToken();
    let reference = '';
    if (token) {
      try {
        const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        reference = String(payload.sub || payload.email || '').trim();
      } catch {
        reference = '';
      }
    }
    const code = reference
      ? btoa(reference).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_').slice(-12)
      : 'refer';
    return `${window.location.origin}/refer-and-earn?ref=${encodeURIComponent(code)}`;
  }

  protected saveReward(): void {
    this.createReward();
  }

  private loadLookups(): void {
    if (this.moduleKey() === 'safety-slip-management') {
      this.http.get<SafetySlipLookupsResponse>('/api/v1/admin/safety-slips/options')
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: result => {
            this.clients.set(result.clients);
            this.departments.set(result.departments);
            this.employees.set(result.employees);
            this.submittedBy.set(result.submittedBy);
            this.clientsLoading.set(false);
            this.employeesLoading.set(false);
          },
          error: () => {
            this.clientsLoading.set(false);
            this.employeesLoading.set(false);
            this.lookupError.set('Safety slip client, employee and department options could not be loaded.');
          },
        });
      return;
    }

    this.http.get<EmployeeDirectoryResponse>('/api/v1/crm/employees', {
      params: { page: '1', pageSize: '100' },
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => {
        this.employees.set(result.items.filter(employee => employee.employmentStatus === 'Active'));
        this.employeesLoading.set(false);
      },
      error: () => {
        this.employeesLoading.set(false);
        this.lookupError.set('Employee options could not be loaded.');
      },
    });

    this.http.get<ClientOption[]>('/api/v1/admin/billing/clients')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: clients => {
          this.clients.set(clients);
          this.clientsLoading.set(false);
        },
        error: () => {
          this.clientsLoading.set(false);
          this.lookupError.update(message =>
            message ? `${message} Client options could not be loaded.` : 'Client options could not be loaded.',
          );
        },
      });
  }

  private load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    const key = this.moduleKey();
    const url = key === 'safety-slip-management'
      ? '/api/v1/admin/safety-slips'
      : key === 'performance-management'
        ? '/api/v1/admin/performance'
        : '/api/v1/admin/referrals';
    if (key === 'safety-slip-management') {
      this.safetyPageIndex.set(0);
      this.http.get<SafetySlipRecord[]>(url).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: items => {
          this.safetySlips.set(items);
          this.loading.set(false);
        },
        error: () => {
          this.loadError.set(true);
          this.loading.set(false);
        },
      });
    } else if (key === 'performance-management') {
      this.http.get<PerformanceRecord[]>(url).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: items => {
          this.performanceSheets.set(items);
          this.loading.set(false);
        },
        error: () => {
          this.loadError.set(true);
          this.loading.set(false);
        },
      });
    } else {
      this.http.get<ReferralRecord[]>(url).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: items => {
          this.referrals.set(items);
          this.loading.set(false);
        },
        error: () => {
          this.loadError.set(true);
          this.loading.set(false);
        },
      });
      this.http.get<any>('/api/v1/admin/referrals/dashboard')
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: dashboard => this.referralDashboard.set(dashboard),
        });
    }
  }

  private send(request: import('rxjs').Observable<unknown>, successMessage: string): void {
    this.saving.set(true);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saving.set(false);
        this.editorOpen.set(false);
        this.performanceEditorDialogRef?.close();
        this.performanceEditorDialogRef = null;
        this.editingPerformanceId.set(null);
        this.rewardReferralId.set(null);
        this.performanceForm.controls.employeeId.enable();
        this.performanceForm.controls.clientId.enable();
        this.notifications.success(successMessage, 3500);
        this.load();
      },
      error: () => {
        this.saving.set(false);
        this.notifications.error('The operation failed. Check your permissions and input, then try again.');
      },
    });
  }

  private updateSafetyReviewValidators(status: string): void {
    const rejectionReason = this.safetyReviewForm.controls.rejectionReason;
    rejectionReason.setValidators(
      status === 'Rejected'
        ? [Validators.required, Validators.maxLength(2000)]
        : [Validators.maxLength(2000)],
    );
    rejectionReason.updateValueAndValidity();
  }

  private finishSafetySave(message: string): void {
    this.saving.set(false);
    this.cancelEditor();
    this.notifications.success(message, 3500);
    this.load();
  }

  private openSafetyEditorDialog(): void {
    if (this.safetyEditorDialogRef || !this.safetyEditorDialog) return;
    this.safetyEditorDialogRef = this.dialog.open(this.safetyEditorDialog, {
      ariaLabelledBy: 'safety-editor-title',
      width: 'min(1180px, 96vw)',
      maxWidth: '96vw',
      maxHeight: '92vh',
      panelClass: 'safety-editor-dialog',
      autoFocus: false,
    });
    this.safetyEditorDialogRef.afterClosed().subscribe(() => {
      this.safetyEditorDialogRef = null;
      this.editorOpen.set(false);
      this.editingSafetyId.set(null);
      this.resetSafetyFiles();
    });
  }

  private openPerformanceEditorDialog(): void {
    if (this.performanceEditorDialogRef || !this.performanceEditorDialog) return;
    this.editorOpen.set(true);
    this.performanceEditorDialogRef = this.dialog.open(this.performanceEditorDialog, {
      ariaLabelledBy: 'performance-editor-title',
      width: 'min(1180px, 96vw)',
      maxWidth: '96vw',
      maxHeight: '92vh',
      panelClass: 'performance-editor-dialog',
      autoFocus: false,
    });
    this.performanceEditorDialogRef.afterClosed().subscribe(() => {
      this.performanceEditorDialogRef = null;
      this.editorOpen.set(false);
      this.editingPerformanceId.set(null);
      this.performanceForm.controls.employeeId.enable();
      this.performanceForm.controls.clientId.enable();
    });
  }

  private openReferralEditorDialog(): void {
    if (this.referralEditorDialogRef || !this.referralEditorDialog) return;
    this.referralEditorDialogRef = this.dialog.open(this.referralEditorDialog, {
      ariaLabelledBy: 'referral-editor-title',
      width: 'min(1180px, 96vw)',
      maxWidth: '96vw',
      maxHeight: '92vh',
      panelClass: 'referral-editor-dialog',
      autoFocus: false,
    });
    this.referralEditorDialogRef.afterClosed().subscribe(() => {
      this.referralEditorDialogRef = null;
      this.editorOpen.set(false);
      this.rewardReferralId.set(null);
      this.referralResume.set(null);
      this.selectedReferral.set(null);
      this.editingReferral.set(false);
    });
  }

  private populateReferralForm(record: ReferralRecord): void {
    this.referralForm.reset({
      candidateFullName: record.referredName,
      candidateEmail: record.candidateEmail || '',
      mobileNumber: record.referredContact || '',
      alternativeMobileNumber: record.alternativeMobile || '',
      gender: record.gender || '',
      dateOfBirth: String(record.dateOfBirth || '').slice(0, 10),
      currentLocation: record.currentLocation || '',
      preferredLocation: record.preferredLocation || '',
      highestQualification: record.highestQualification || '',
      totalExperience: record.totalExperience || '',
      relevantExperience: record.relevantExperience || '',
      currentCompany: record.currentCompany || '',
      currentCTC: record.currentCTC || '',
      expectedCTC: record.expectedCTC || '',
      noticePeriod: record.noticePeriod || '',
      skills: record.skills || '',
      designationAppliedFor: record.designationAppliedFor || '',
      jobPosition: record.jobPosition || '',
      additionalComments: record.additionalComments ?? record.details ?? '',
    });
  }

  private resetSafetyFiles(): void {
    this.safetyFiles.set({
      'Employee ID Proof': [],
      'Safety Training Certificate': [],
      'Risk Assessment Document': [],
      'Site Inspection Photos': [],
      'Other Supporting Documents': [],
    });
  }

  private downloadBlob(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  }

  private reviewPerformanceStatus(record: PerformanceRecord, status: 'Approved' | 'Rejected'): void {
    this.send(
      this.http.post(
        `/api/v1/admin/performance/${encodeURIComponent(record.id)}/review`,
        { status },
      ),
      `Performance sheet ${status.toLowerCase()}.`,
    );
  }

  private resetPerformanceForm(): void {
    this.performanceForm.controls.employeeId.enable();
    this.performanceForm.controls.clientId.enable();
    this.performanceForm.reset({
      employeeId: '',
      clientId: '',
      period: this.currentMonth(),
      managerComments: '',
      criteria: PERFORMANCE_CRITERIA.map(() => ({ rating: 0, comments: '' })),
    });
  }

  private periodDates(period: string): { start: string; end: string } | null {
    const match = /^(\d{4})-(\d{2})$/.exec(period);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (month < 1 || month > 12) return null;
    const monthText = String(month).padStart(2, '0');
    const lastDay = new Date(year, month, 0).getDate();
    return {
      start: `${year}-${monthText}-01`,
      end: `${year}-${monthText}-${String(lastDay).padStart(2, '0')}`,
    };
  }

  private currentMonth(): string {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  }

  private isValidSafetyFile(file: File): boolean {
    return file.size > 0 &&
      file.size <= 10 * 1024 * 1024 &&
      /\.(pdf|png|jpe?g)$/i.test(file.name);
  }

  private today(): string {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  }

  private downloadCsv(fileName: string, rows: string[][]): void {
    const csv = rows.map(row => row.map(value => {
      const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
      const escaped = safe.replace(/"/g, '""');
      return /[",\r\n]/.test(escaped) ? `"${escaped}"` : escaped;
    }).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  }

  private earningsSummary(statuses: string[]): string {
    const totals = new Map<string, number>();
    for (const referral of this.referrals()) {
      const reward = referral.reward;
      if (!reward || !statuses.includes(reward.status)) continue;
      totals.set(
        reward.currencyCode,
        (totals.get(reward.currencyCode) ?? 0) + reward.amount,
      );
    }
    return totals.size
      ? [...totals.entries()]
          .map(([currency, amount]) => `${currency} ${amount.toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}`)
          .join(' · ')
      : 'INR 0.00';
  }

  private configure(key: string): void {
    if (key === 'performance-management') {
      this.title.set('Performance Management');
      this.description.set('Create, review and track employee performance sheets.');
      this.activeTab.set('sheets');
    } else if (key === 'refer-and-earn') {
      this.title.set('Referral Management');
      this.description.set('Submit referrals, review decisions and track earnings.');
      this.activeTab.set('referrals');
    } else {
      this.title.set('Safety Slip Management');
      this.description.set('Create safety slips, manage documents and review status history.');
      this.activeTab.set('slips');
    }
  }
}
