import { Component, DestroyRef, inject, signal, TemplateRef, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { PermissionsService } from '../../core/permissions.service';
import { AppDateInputComponent } from '../../core/app-date-input.component';
import { AppDatePipe } from '../../core/app-date.pipe';
import { NotificationService } from '../../core/notification.service';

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
  status: string;
  reward: {
    id: string;
    amount: number;
    currencyCode: string;
    status: string;
    paymentReference: string | null;
  } | null;
}

@Component({
  selector: 'app-admin-brs-management',
  imports: [
    AppDateInputComponent,
    AppDatePipe,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSnackBarModule,
    MatTableModule,
    NgTemplateOutlet,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './admin-brs-management.component.html',
  styleUrl: './admin-brs-management.component.scss',
})
export class AdminBrsManagementComponent {
  @ViewChild('editorForm') private editorForm!: TemplateRef<unknown>;

  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly permissions = inject(PermissionsService);
  private readonly notifications = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private safetyEditorDialogRef: MatDialogRef<unknown> | null = null;

  protected readonly moduleKey = signal('safety-slip-management');
  protected readonly title = signal('Safety Slip Management');
  protected readonly description = signal('Create client safety posts and review safety slips.');
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly loadError = signal(false);
  protected readonly editorOpen = signal(false);
  protected readonly editorTitle = signal('Create record');
  protected readonly safetySlips = signal<SafetySlipRecord[]>([]);
  protected readonly performanceSheets = signal<PerformanceRecord[]>([]);
  protected readonly referrals = signal<ReferralRecord[]>([]);
  protected readonly editingPerformanceId = signal<string | null>(null);
  protected readonly rewardReferralId = signal<string | null>(null);
  protected readonly safetyFile = signal<File | null>(null);
  protected readonly safetyColumns = ['slipNumber', 'clientName', 'title', 'documentDate', 'status', 'actions'];
  protected readonly performanceColumns = ['employee', 'period', 'status', 'ratings', 'actions'];
  protected readonly referralColumns = ['referredName', 'referrer', 'category', 'status', 'reward', 'actions'];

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
    periodStart: ['', Validators.required],
    periodEnd: ['', Validators.required],
    managerComments: ['', Validators.maxLength(2000)],
    detailsText: ['', Validators.required],
  });

  protected readonly rewardForm = this.fb.group({
    amount: [0, [Validators.required, Validators.min(0)]],
    currencyCode: ['INR', [Validators.required, Validators.pattern(/^[A-Za-z]{3}$/)]],
  });

  constructor() {
    this.permissions.load().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      error: () => this.loadError.set(true),
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const configuredKey = this.route.snapshot.data['moduleKey'] as string | undefined;
      const key = params.get('moduleKey') ?? configuredKey ?? 'safety-slip-management';
      this.moduleKey.set(key);
      this.configure(key);
      this.load();
    });
  }

  protected allows(permission: string): boolean {
    return this.permissions.loaded() && this.permissions.allows(permission);
  }

  protected canCreate(): boolean {
    return this.moduleKey() === 'safety-slip-management'
      ? this.allows('SafetySlip.Create')
      : this.moduleKey() === 'performance-management' && this.allows('Performance.Create');
  }

  protected createLabel(): string {
    return this.moduleKey() === 'safety-slip-management' ? 'Create safety slip' : 'Create performance sheet';
  }

  protected openEditor(): void {
    this.editingPerformanceId.set(null);
    this.rewardReferralId.set(null);
    this.editorTitle.set(this.createLabel());
    if (this.moduleKey() === 'safety-slip-management') {
      this.safetyForm.reset({ clientId: '', employeeId: '', title: '', details: '', documentDate: '' });
      this.safetyFile.set(null);
    } else {
      this.performanceForm.reset({
        employeeId: '', clientId: '', periodStart: '', periodEnd: '',
        managerComments: '', detailsText: 'Quality | 0 |',
      });
    }
    this.editorOpen.set(true);
    if (this.moduleKey() === 'safety-slip-management') {
      this.safetyEditorDialogRef = this.dialog.open(this.editorForm, {
        ariaLabelledBy: 'safety-slip-editor-title',
        width: 'min(960px, 94vw)',
        maxWidth: '94vw',
      });
      const dialogRef = this.safetyEditorDialogRef;
      dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        if (this.safetyEditorDialogRef === dialogRef) {
          this.safetyEditorDialogRef = null;
          this.editorOpen.set(false);
        }
      });
    }
  }

  protected selectSafetyFile(event: Event): void {
    const target = event.target;
    this.safetyFile.set(
      target instanceof HTMLInputElement ? target.files?.[0] ?? null : null,
    );
  }

  protected cancelEditor(): void {
    this.editorOpen.set(false);
    this.safetyEditorDialogRef?.close();
    this.editingPerformanceId.set(null);
    this.rewardReferralId.set(null);
  }

  protected saveSafetySlip(): void {
    if (this.safetyForm.invalid || this.saving()) return;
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
              this.notifications.warning('Safety slip created. The document is awaiting malware scanning.');
              this.load();
            },
            error: () => {
              this.saving.set(false);
              this.cancelEditor();
              this.notifications.warning('Safety slip was created, but the document upload failed.');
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
    if (this.performanceForm.invalid || this.saving()) return;
    const form = this.performanceForm.getRawValue();
    const details = this.parseDetails(form.detailsText);
    if (!details) {
      this.notifications.warning('Enter each rating as criterion | score | comments.');
      return;
    }
    const body = {
      employeeId: form.employeeId,
      clientId: form.clientId || null,
      periodStart: form.periodStart,
      periodEnd: form.periodEnd,
      managerComments: form.managerComments || null,
      details,
    };
    const id = this.editingPerformanceId();
    this.send(
      id
        ? this.http.put(`/api/v1/admin/performance/${encodeURIComponent(id)}`, body)
        : this.http.post('/api/v1/admin/performance', body),
      id ? 'Performance sheet updated.' : 'Performance sheet created.',
    );
  }

  protected editPerformance(record: PerformanceRecord): void {
    this.editingPerformanceId.set(record.id);
    this.editorTitle.set('Update draft performance sheet');
    this.performanceForm.reset({
      employeeId: record.employeeId,
      clientId: record.clientId ?? '',
      periodStart: record.periodStart,
      periodEnd: record.periodEnd,
      managerComments: record.managerComments ?? '',
      detailsText: record.details
        .map(detail => `${detail.parameterName} | ${detail.rating} | ${detail.comments ?? ''}`)
        .join('\n'),
    });
    this.editorOpen.set(true);
  }

  protected reviewSafety(record: SafetySlipRecord, status: 'Approved' | 'Rejected'): void {
    this.send(
      this.http.post(`/api/v1/admin/safety-slips/${encodeURIComponent(record.id)}/review`, { status }),
      `Safety slip ${status.toLowerCase()}.`,
    );
  }

  protected downloadSafetyDocument(record: SafetySlipRecord): void {
    this.http.get(
      `/api/v1/admin/safety-slips/${encodeURIComponent(record.id)}/document`,
      { responseType: 'blob' },
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${record.slipNumber}`;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.notifications.error('The document is unavailable.'),
    });
  }

  protected reviewPerformance(record: PerformanceRecord, status: 'Approved' | 'Rejected'): void {
    this.send(
      this.http.post(`/api/v1/admin/performance/${encodeURIComponent(record.id)}/review`, { status }),
      `Performance sheet ${status.toLowerCase()}.`,
    );
  }

  protected reviewReferral(record: ReferralRecord, status: 'Under Review' | 'Approved' | 'Rejected'): void {
    this.send(
      this.http.post(`/api/v1/admin/referrals/${encodeURIComponent(record.id)}/review`, { status }),
      `Referral moved to ${status.toLowerCase()}.`,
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
    if (!referralId || this.rewardForm.invalid || this.saving()) return;
    const form = this.rewardForm.getRawValue();
    this.send(
      this.http.post(`/api/v1/admin/referrals/${encodeURIComponent(referralId)}/reward`, {
        amount: form.amount,
        currencyCode: form.currencyCode.toUpperCase(),
      }),
      'Referral reward created.',
    );
  }

  protected updateReward(record: ReferralRecord, status: 'Approved' | 'Rejected' | 'Paid'): void {
    if (!record.reward) return;
    this.send(
      this.http.put(`/api/v1/admin/referral-rewards/${encodeURIComponent(record.reward.id)}`, { status }),
      `Referral reward marked ${status.toLowerCase()}.`,
    );
  }

  protected ratingSummary(record: PerformanceRecord): string {
    return record.details.map(detail => `${detail.parameterName}: ${detail.rating}`).join(', ');
  }

  protected rewardSummary(record: ReferralRecord): string {
    return record.reward
      ? `${record.reward.amount} ${record.reward.currencyCode} · ${record.reward.status}`
      : '—';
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
    this.http.get<unknown[]>(url).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: items => {
        if (key === 'safety-slip-management') this.safetySlips.set(items as SafetySlipRecord[]);
        if (key === 'performance-management') this.performanceSheets.set(items as PerformanceRecord[]);
        if (key === 'refer-and-earn') this.referrals.set(items as ReferralRecord[]);
        this.loading.set(false);
      },
      error: () => {
        this.loadError.set(true);
        this.loading.set(false);
      },
    });
  }

  private send(request: import('rxjs').Observable<unknown>, successMessage: string): void {
    this.saving.set(true);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saving.set(false);
        this.editorOpen.set(false);
        this.notifications.success(successMessage, 3500);
        this.load();
      },
      error: () => {
        this.saving.set(false);
        this.notifications.error('The operation failed. Check your permissions and input, then try again.');
      },
    });
  }

  private parseDetails(value: string): PerformanceDetail[] | null {
    const rows = value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (!rows.length) return null;
    const details: PerformanceDetail[] = [];
    for (const row of rows) {
      const [parameterName, rawRating, ...commentParts] = row.split('|').map(part => part.trim());
      const rating = Number(rawRating);
      if (!parameterName || !Number.isFinite(rating) || rating < 0 || rating > 999.99) return null;
      details.push({
        parameterName,
        rating,
        comments: commentParts.join(' | ') || null,
      });
    }
    return details;
  }

  private configure(key: string): void {
    if (key === 'performance-management') {
      this.title.set('Performance Management');
      this.description.set('Create, update and review employee performance sheets.');
    } else if (key === 'refer-and-earn') {
      this.title.set('Referral Management');
      this.description.set('Review client referrals and administer rewards.');
    } else {
      this.title.set('Safety Slip Management');
      this.description.set('Create client safety posts and approve or reject slips.');
    }
  }
}
