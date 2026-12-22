import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { AppDateInputComponent } from '../../core/app-date-input.component';
import { AppDatePipe } from '../../core/app-date.pipe';
import { NotificationService } from '../../core/notification.service';
import { PermissionsService } from '../../core/permissions.service';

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
  clientId: string;
  employeeId: string | null;
  attachmentId: string | null;
  documentAvailable: boolean;
  clientName: string;
  title: string;
  details: string | null;
  slipNumber: string;
  documentDate: string;
  status: string;
  createdAt: string;
  createdByEmail: string;
}

interface SafetySlipHistoryEntry {
  action: string;
  occurredAt: string;
  actorEmail: string | null;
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
  employmentStatus: string;
}

interface EmployeeDirectoryResponse {
  items: EmployeeOption[];
}

interface ClientOption {
  id: string;
  companyName: string;
}

@Component({
  selector: 'app-admin-brs-management',
  imports: [
    AppDateInputComponent,
    AppDatePipe,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    ReactiveFormsModule,
  ],
  templateUrl: './admin-brs-management.component.html',
  styleUrl: './admin-brs-management.component.scss',
})
export class AdminBrsManagementComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly permissions = inject(PermissionsService);
  private readonly notifications = inject(NotificationService);

  protected readonly moduleKey = signal('safety-slip-management');
  protected readonly title = signal('Safety Slip Management');
  protected readonly description = signal('Create, review and track client safety slips.');
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly loadError = signal(false);
  protected readonly lookupError = signal('');
  protected readonly employeesLoading = signal(true);
  protected readonly clientsLoading = signal(true);
  protected readonly editorOpen = signal(false);
  protected readonly editorTitle = signal('Create record');
  protected readonly activeTab = signal('slips');
  protected readonly search = signal('');
  protected readonly safetySlips = signal<SafetySlipRecord[]>([]);
  protected readonly performanceSheets = signal<PerformanceRecord[]>([]);
  protected readonly referrals = signal<ReferralRecord[]>([]);
  protected readonly employees = signal<EmployeeOption[]>([]);
  protected readonly clients = signal<ClientOption[]>([]);
  protected readonly editingPerformanceId = signal<string | null>(null);
  protected readonly reviewingPerformanceId = signal<string | null>(null);
  protected readonly rewardReferralId = signal<string | null>(null);
  protected readonly safetyFile = signal<File | null>(null);
  protected readonly uploadingSafetyId = signal<string | null>(null);
  protected readonly historySlipId = signal<string | null>(null);
  protected readonly historyEntries = signal<SafetySlipHistoryEntry[]>([]);
  protected readonly historyLoading = signal(false);
  protected readonly historyError = signal(false);
  protected readonly performanceCriteria = PERFORMANCE_CRITERIA;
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
    employeeId: [''],
    title: ['', [Validators.required, Validators.maxLength(180)]],
    details: ['', Validators.maxLength(2000)],
    documentDate: ['', Validators.required],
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
    referrerEmail: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
    category: ['Water Bottle', Validators.required],
    referredName: ['', [Validators.required, Validators.maxLength(160)]],
    referredContact: ['', [Validators.pattern(/^[+]?[0-9\s()-]{7,20}$/)]],
    details: ['', Validators.maxLength(2000)],
  });

  protected readonly rewardForm = this.fb.group({
    amount: [0, [Validators.required, Validators.min(0)]],
    currencyCode: ['INR', [Validators.required, Validators.pattern(/^[A-Za-z]{3}$/)]],
  });

  constructor() {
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
    if (this.moduleKey() === 'safety-slip-management') return 'Create safety slip';
    if (this.moduleKey() === 'performance-management') return 'Create performance sheet';
    return 'Add referral';
  }

  protected setTab(tab: string): void {
    this.activeTab.set(tab);
    this.search.set('');
  }

  protected openEditor(): void {
    this.editingPerformanceId.set(null);
    this.rewardReferralId.set(null);
    this.editorTitle.set(this.createLabel());
    if (this.moduleKey() === 'safety-slip-management') {
      this.safetyForm.reset({
        clientId: '',
        employeeId: '',
        title: '',
        details: '',
        documentDate: this.today(),
      });
      this.safetyFile.set(null);
    } else if (this.moduleKey() === 'performance-management') {
      this.resetPerformanceForm();
    } else {
      this.referralForm.reset({
        referrerEmail: '',
        category: 'Water Bottle',
        referredName: '',
        referredContact: '',
        details: '',
      });
    }
    this.editorOpen.set(true);
  }

  protected cancelEditor(): void {
    this.editorOpen.set(false);
    this.editingPerformanceId.set(null);
    this.rewardReferralId.set(null);
    this.safetyFile.set(null);
    this.performanceForm.controls.employeeId.enable();
    this.performanceForm.controls.clientId.enable();
  }

  protected selectSafetyFile(event: Event): void {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) return;
    const file = input.files?.[0] ?? null;
    if (file && !this.isValidSafetyFile(file)) {
      this.safetyFile.set(null);
      input.value = '';
      this.notifications.error('Choose a PDF, PNG or JPEG file smaller than 10 MB.');
      return;
    }
    this.safetyFile.set(file);
  }

  protected uploadSafetyDocument(event: Event, record: SafetySlipRecord): void {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) return;
    const file = input.files?.[0];
    if (!file) return;
    if (!this.isValidSafetyFile(file)) {
      input.value = '';
      this.notifications.error('Choose a PDF, PNG or JPEG file smaller than 10 MB.');
      return;
    }

    const payload = new FormData();
    payload.append('file', file, file.name);
    this.uploadingSafetyId.set(record.id);
    this.http.post(
      `/api/v1/admin/safety-slips/${encodeURIComponent(record.id)}/document`,
      payload,
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.uploadingSafetyId.set(null);
        this.notifications.success('Safety slip document uploaded and queued for scanning.');
        this.load();
      },
      error: () => {
        this.uploadingSafetyId.set(null);
        this.notifications.error('The safety slip document could not be uploaded.');
        input.value = '';
      },
    });
  }

  protected saveSafetySlip(): void {
    if (this.safetyForm.invalid || this.saving()) {
      this.safetyForm.markAllAsTouched();
      return;
    }
    const form = this.safetyForm.getRawValue();
    this.saving.set(true);
    this.http.post<SafetySlipRecord>('/api/v1/admin/safety-slips', {
      clientId: form.clientId,
      employeeId: form.employeeId || null,
      title: form.title,
      details: form.details || null,
      documentDate: form.documentDate,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: slip => {
        const file = this.safetyFile();
        if (!file) {
          this.saving.set(false);
          this.cancelEditor();
          this.notifications.success('Safety slip created.', 3500);
          this.load();
          return;
        }

        const payload = new FormData();
        payload.append('file', file, file.name);
        this.http.post(
          `/api/v1/admin/safety-slips/${encodeURIComponent(slip.id)}/document`,
          payload,
        ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: () => {
            this.saving.set(false);
            this.cancelEditor();
            this.notifications.warning('Safety slip created. Its document is awaiting malware scanning.');
            this.load();
          },
          error: () => {
            this.saving.set(false);
            this.cancelEditor();
            this.notifications.warning('Safety slip was created, but its document upload failed.');
            this.load();
          },
        });
      },
      error: () => {
        this.saving.set(false);
        this.notifications.error('Safety slip could not be created.');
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
    this.editorOpen.set(true);
  }

  protected reviewPerformance(record: PerformanceRecord): void {
    this.reviewingPerformanceId.update(current => current === record.id ? null : record.id);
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
    if (this.referralForm.invalid || this.saving()) {
      this.referralForm.markAllAsTouched();
      return;
    }
    const form = this.referralForm.getRawValue();
    this.saving.set(true);
    this.http.post('/api/v1/admin/referrals', {
      referrerEmail: form.referrerEmail.trim(),
      category: form.category,
      referredName: form.referredName.trim(),
      referredContact: form.referredContact.trim() || null,
      details: form.details.trim() || null,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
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

  protected reviewSafety(record: SafetySlipRecord, status: 'Approved' | 'Rejected'): void {
    this.send(
      this.http.post(
        `/api/v1/admin/safety-slips/${encodeURIComponent(record.id)}/review`,
        { status },
      ),
      `Safety slip ${status.toLowerCase()}.`,
    );
  }

  protected downloadSafetyDocument(record: SafetySlipRecord): void {
    this.http.get(
      `/api/v1/admin/safety-slips/${encodeURIComponent(record.id)}/document`,
      { responseType: 'blob' },
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: blob => {
        const extension = blob.type === 'application/pdf'
          ? '.pdf'
          : blob.type === 'image/png' ? '.png' : blob.type === 'image/jpeg' ? '.jpg' : '';
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${record.slipNumber}${extension}`;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.notifications.error('The document is unavailable.'),
    });
  }

  protected matchesSearch(...values: Array<string | null | undefined>): boolean {
    const query = this.search().trim().toLowerCase();
    return !query || values.some(value => value?.toLowerCase().includes(query));
  }

  protected updateSearch(event: Event): void {
    const input = event.currentTarget;
    if (input instanceof HTMLInputElement) this.search.set(input.value);
  }

  protected saveReward(): void {
    this.createReward();
  }

  private loadLookups(): void {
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
    }
  }

  private send(request: import('rxjs').Observable<unknown>, successMessage: string): void {
    this.saving.set(true);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saving.set(false);
        this.editorOpen.set(false);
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
