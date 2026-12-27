import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, TemplateRef, ViewChild, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { EMPTY, expand, finalize, forkJoin, reduce } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import {
  ClientApprovalApplication,
  ClientApprovalFilters,
  ClientApprovalHistory,
  ClientApprovalPage,
  ClientApprovalReviewer,
} from '../../core/client-approvals.models';
import { ClientApprovalsService } from '../../core/client-approvals.service';
import { AdminClientsService } from '../../core/admin-clients.service';
import { AdminClient } from '../../core/admin-clients.models';
import { DeleteConfirmationDialogComponent } from '../../core/delete-confirmation-dialog.component';
import { NotificationService } from '../../core/notification.service';
import { AppDatePipe } from '../../core/app-date.pipe';
import { AppDateInputComponent } from '../../core/app-date-input.component';
import { CustomSearchDropdownComponent } from '../../core/custom-search-dropdown.component';

type ReviewDecision = 'approve' | 'reject';
type ApplicationDetailSection = 'company' | 'contact' | 'documents' | 'additional' | 'history';

interface ReviewConfirmationData {
  action: ReviewDecision;
  companyName: string;
}

@Component({
  selector: 'app-review-confirmation-dialog',
  imports: [MatButtonModule, MatDialogModule, MatIconModule],
  templateUrl: './review-confirmation-dialog.component.html',
  styleUrl: './review-confirmation-dialog.component.scss',
})
export class ReviewConfirmationDialogComponent {
  protected readonly data = inject<ReviewConfirmationData>(MAT_DIALOG_DATA);
}

interface DocumentVerificationDialogData {
  companyName: string;
}

@Component({
  selector: 'app-document-verification-dialog',
  standalone: true,
  imports: [
    FormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
  ],
  templateUrl: './document-verification-dialog.component.html',
  styleUrl: './document-verification-dialog.component.scss',
})
export class DocumentVerificationDialogComponent {
  protected readonly data = inject<DocumentVerificationDialogData>(MAT_DIALOG_DATA);
  protected remarks = '';
  private readonly dialogRef = inject(MatDialogRef<DocumentVerificationDialogComponent, string>);

  protected submit(): void {
    this.dialogRef.close(this.remarks.trim());
  }
}

interface ClarificationRequestDialogData {
  companyName: string;
  clientCode: string;
}

@Component({
  selector: 'app-clarification-request-dialog',
  standalone: true,
  imports: [
    FormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
  ],
  templateUrl: './clarification-request-dialog.component.html',
  styleUrl: './clarification-request-dialog.component.scss',
})
export class ClarificationRequestDialogComponent {
  protected readonly data = inject<ClarificationRequestDialogData>(MAT_DIALOG_DATA);
  protected remarks = '';
  private readonly dialogRef = inject(MatDialogRef<ClarificationRequestDialogComponent>);

  protected submit(): void {
    const remarks = this.remarks.trim();
    if (remarks) {
      this.dialogRef.close(remarks);
    }
  }
}

@Component({
  selector: 'app-registrations',
  imports: [
    AppDateInputComponent,
    AppDatePipe,
    CustomSearchDropdownComponent,
    DatePipe,
    DecimalPipe,
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    SearchableDropdownModule,
    MatSortModule,
    MatTableModule,
    RouterLink,
    ReactiveFormsModule,
  ],
  templateUrl: './registrations.component.html',
  styleUrl: './registrations.component.scss',
})
export class RegistrationsComponent implements OnInit {
  @ViewChild('applicationDetailsDialog') private applicationDetailsDialog!: TemplateRef<unknown>;

  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly approvals = inject(ClientApprovalsService);
  private readonly clients = inject(AdminClientsService);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly notifications = inject(NotificationService);
  private applicationDetailsDialogRef: MatDialogRef<unknown> | null = null;

  readonly displayedColumns = [
    'applicationId', 'companyName', 'contactPerson', 'mobile', 'email', 'gstNumber',
    'businessCategory', 'registeredAt', 'assignedReviewer', 'documentStatus',
    'approvalStatus', 'actions',
  ];
  readonly statuses = [
    'Submitted', 'Pending Assignment', 'Under Review', 'Documents Pending',
    'Verification In Progress', 'Clarification Required', 'Resubmitted',
    'Approval Pending', 'On Hold', 'Approved', 'Rejected', 'Suspended', 'Inactive',
  ];
  readonly applications = signal<ClientApprovalApplication[]>([]);
  readonly reviewers = signal<ClientApprovalReviewer[]>([]);
  readonly selectedApplication = signal<ClientApprovalApplication | null>(null);
  readonly editingClientRecord = signal<AdminClient | null>(null);
  readonly editingApplicationId = signal<string | null>(null);
  readonly history = signal<ClientApprovalHistory[]>([]);
  readonly reviewerSelection = signal('');
  readonly printRows = signal<ClientApprovalApplication[]>([]);
  readonly loading = signal(true);
  readonly exporting = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly totalCount = signal(0);
  readonly page = signal(1);
  readonly pageSize = signal(10);
  readonly approvalPageCount = computed(() =>
    Math.max(1, Math.ceil(this.totalCount() / this.pageSize())),
  );
  readonly approvalRangeLabel = computed(() => {
    const totalCount = this.totalCount();
    if (totalCount === 0) return 'Showing 0 of 0 results';
    const firstItem = (this.page() - 1) * this.pageSize() + 1;
    const lastItem = Math.min(firstItem + this.pageSize() - 1, totalCount);
    return `Showing ${firstItem}–${lastItem} of ${totalCount} results`;
  });
  readonly sortBy = signal('registeredAt');
  readonly sortDescending = signal(true);
  readonly applicationDetailSection = signal<ApplicationDetailSection>('company');
  readonly search = signal('');
  readonly statusFilter = signal('');
  readonly statusSearch = signal('');
  readonly filteredStatuses = computed(() => {
    const term = this.statusSearch().trim().toLowerCase();
    return term
      ? this.statuses.filter(status => status.toLowerCase().includes(term))
      : this.statuses;
  });
  readonly categoryFilter = signal('');
  readonly reviewerFilter = signal('');
  readonly documentFilter = signal('');
  readonly registeredFrom = signal('');
  readonly registeredTo = signal('');
  readonly categories = computed(() => [...new Set(
    this.applications().map(item => item.businessCategory).filter((value): value is string => !!value),
  )].sort());
  readonly statusOptions = computed(() => ['All statuses', ...this.statuses]);
  readonly categoryOptions = computed(() => ['All categories', ...this.categories()]);
  readonly reviewerOptions = computed(() => [
    'All reviewers',
    ...this.reviewers()
      .filter(reviewer => reviewer.canBeAssigned)
      .map(reviewer => reviewer.displayName),
  ]);
  readonly selectedReviewerName = computed(() => {
    if (!this.reviewerFilter()) {
      return 'All reviewers';
    }
    return this.reviewers()
      .find(reviewer => reviewer.userId === this.reviewerFilter())
      ?.displayName ?? 'All reviewers';
  });
  readonly isReviewer = computed(() =>
    this.auth.userRoles().includes('Reviewer') &&
    !this.auth.userRoles().includes('Admin') &&
    !this.auth.userRoles().includes('Super Admin'),
  );
  readonly applicationEditForm = this.fb.group({
    companyName: ['', [Validators.required, Validators.maxLength(200)]],
    contactPersonName: ['', [Validators.required, Validators.maxLength(160)]],
    mobileNumber: ['', [Validators.required, Validators.pattern(/^[+0-9() .-]{7,32}$/)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
    companyAddress: ['', [Validators.required, Validators.maxLength(500)]],
    presentAddress: ['', [Validators.required, Validators.maxLength(500)]],
    gstNumber: ['', Validators.maxLength(32)],
    businessCategory: ['', [Validators.required, Validators.maxLength(100)]],
  });

  ngOnInit(): void {
    this.loadReviewers();
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const status = params.get('status') ?? '';
      this.statusFilter.set(this.statuses.includes(status) ? status : '');
      this.statusSearch.set(this.statusFilter());

      const documentStatus = params.get('documentStatus') ?? '';
      this.documentFilter.set(['Pending', 'Approved', 'Rejected'].includes(documentStatus)
        ? documentStatus
        : '');
      this.page.set(1);
      this.reload();
    });
  }

  reload(): void {
    this.error.set('');
    this.loadApplications();
  }

  inputValue(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  selectApprovalStatus(value: string): void {
    if (value === '__cancel__') {
      this.statusFilter.set('');
      this.statusSearch.set('');
      this.applyFilters();
      return;
    }
    this.statusFilter.set(value);
    this.statusSearch.set(value === '' ? '' : value);
    this.applyFilters();
  }

  selectReviewer(displayName: string): void {
    if (displayName === 'All reviewers') {
      this.reviewerFilter.set('');
      this.applyFilters();
      return;
    }
    const reviewer = this.reviewers().find(item => item.displayName === displayName);
    this.reviewerFilter.set(reviewer?.userId ?? '');
    this.applyFilters();
  }

  applyFilters(): void {
    this.page.set(1);
    this.loadApplications();
  }

  clearFilters(): void {
    this.search.set('');
    this.statusFilter.set('');
    this.statusSearch.set('');
    this.categoryFilter.set('');
    this.reviewerFilter.set('');
    this.documentFilter.set('');
    this.registeredFrom.set('');
    this.registeredTo.set('');
    this.page.set(1);
    this.loadApplications();
  }

  onApprovalPageSizeChange(event: Event): void {
    const pageSize = Number((event.target as HTMLSelectElement).value);
    if (![10, 25, 50].includes(pageSize)) return;
    this.page.set(1);
    this.pageSize.set(pageSize);
    this.loadApplications();
  }

  previousApprovalPage(): void {
    if (this.page() <= 1) return;
    this.page.update(page => page - 1);
    this.loadApplications();
  }

  nextApprovalPage(): void {
    if (this.page() >= this.approvalPageCount()) return;
    this.page.update(page => page + 1);
    this.loadApplications();
  }

  sortChanged(event: Sort): void {
    if (!event.direction) {
      return;
    }

    this.sortBy.set(event.active);
    this.sortDescending.set(event.direction === 'desc');
    this.page.set(1);
    this.loadApplications();
  }

  viewDetails(row: ClientApprovalApplication): void {
    this.error.set('');
    this.applicationDetailSection.set('company');
    forkJoin({
      application: this.approvals.getApplication(row.clientId),
      history: this.approvals.getHistory(row.clientId),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => {
        this.selectedApplication.set(result.application);
        this.editingApplicationId.set(null);
        this.applicationEditForm.reset({
          companyName: result.application.companyName,
          contactPersonName: result.application.contactPersonName,
          mobileNumber: result.application.mobileNumber,
          email: result.application.email,
          companyAddress: result.application.companyAddress,
          gstNumber: result.application.gstNumber ?? '',
          businessCategory: result.application.businessCategory ?? '',
        });
        this.history.set(result.history);
        this.reviewerSelection.set(result.application.assignedReviewerUserId || '');
        if (!this.applicationDetailsDialogRef) {
          const dialogRef = this.dialog.open(this.applicationDetailsDialog, {
            ariaLabelledBy: 'application-details-title',
            maxHeight: 'calc(100vh - 48px)',
            maxWidth: '95vw',
            panelClass: 'app-details-dialog-panel',
            width: '520px',
          });
          this.applicationDetailsDialogRef = dialogRef;
          dialogRef.afterClosed().subscribe(() => {
            if (this.applicationDetailsDialogRef === dialogRef) {
              this.applicationDetailsDialogRef = null;
              this.selectedApplication.set(null);
              this.editingApplicationId.set(null);
            }
          });
        }
      },
      error: () => this.error.set('Could not load application details and history. Refresh and try again.'),
    });
  }

  closeApplicationDetails(): void {
    this.applicationDetailsDialogRef?.close();
  }

  selectApplicationDetailSection(section: ApplicationDetailSection): void {
    this.applicationDetailSection.set(section);
  }

  isEditingApplication(application: ClientApprovalApplication): boolean {
    return this.editingApplicationId() === application.clientId;
  }

  beginApplicationEdit(application: ClientApprovalApplication): void {
    if (this.busy()) return;
    this.error.set('');
    this.busy.set(true);
    this.clients.get(application.clientId).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.busy.set(false)),
    ).subscribe({
      next: client => {
        this.editingClientRecord.set(client);
        this.applicationEditForm.reset({
          companyName: client.companyName,
          contactPersonName: client.contactPersonName,
          mobileNumber: client.mobileNumber,
          email: client.email,
          companyAddress: client.companyAddress,
          presentAddress: client.presentAddress ?? '',
          gstNumber: client.gstNumber ?? '',
          businessCategory: client.businessCategory ?? '',
        });
        this.editingApplicationId.set(application.clientId);
      },
      error: error => {
        const message = this.clientMutationError(error, 'The client application could not be opened for editing.');
        this.error.set(message);
        this.notifications.error(message);
      },
    });
  }

  cancelApplicationEdit(): void {
    this.editingApplicationId.set(null);
    this.editingClientRecord.set(null);
    this.error.set('');
  }

  saveApplicationEdit(application: ClientApprovalApplication): void {
    if (this.busy()) return;
    const client = this.editingClientRecord();
    if (!client || client.id !== application.clientId) {
      this.error.set('The full client record is unavailable. Close and reopen this application before editing.');
      return;
    }
    if (!client.countryId || !client.stateId || !client.districtId) {
      this.error.set('This client has no complete registered location. Update its location in Client Management before editing.');
      return;
    }
    if (this.applicationEditForm.invalid) {
      this.applicationEditForm.markAllAsTouched();
      return;
    }

    const values = this.applicationEditForm.getRawValue();
    this.busy.set(true);
    this.error.set('');
    this.clients.update(application.clientId, {
      companyName: values.companyName.trim(),
      contactPersonName: values.contactPersonName.trim(),
      mobileNumber: values.mobileNumber.trim(),
      email: values.email.trim(),
      companyAddress: values.companyAddress.trim(),
      presentAddress: values.presentAddress.trim(),
      countryId: client.countryId ?? '',
      stateId: client.stateId ?? '',
      districtId: client.districtId ?? '',
      gstNumber: values.gstNumber.trim(),
      businessCategory: values.businessCategory.trim(),
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.busy.set(false)),
    ).subscribe({
      next: (updated: AdminClient) => {
        const updatedApplication: ClientApprovalApplication = {
          ...application,
          companyName: updated.companyName,
          contactPersonName: updated.contactPersonName,
          mobileNumber: updated.mobileNumber,
          email: updated.email,
          companyAddress: updated.companyAddress,
          gstNumber: updated.gstNumber ?? null,
          businessCategory: updated.businessCategory ?? null,
          updatedAt: updated.updatedAt ?? application.updatedAt,
        };
        this.selectedApplication.set(updatedApplication);
        this.applications.update(items => items.map(item =>
          item.clientId === updatedApplication.clientId ? updatedApplication : item,
        ));
        this.editingApplicationId.set(null);
        this.editingClientRecord.set(null);
        this.notifications.success('Client application updated.');
        this.reload();
      },
      error: error => {
        const message = this.clientMutationError(error, 'The client application could not be updated.');
        this.error.set(message);
        this.notifications.error(message);
      },
    });
  }

  deleteApplication(application: ClientApprovalApplication): void {
    if (this.busy()) return;
    this.dialog.open(DeleteConfirmationDialogComponent, {
      width: 'min(440px, calc(100vw - 32px))',
      maxWidth: 'calc(100vw - 32px)',
      autoFocus: false,
      panelClass: 'app-delete-confirmation-panel',
      data: {
        title: 'Delete Client Application?',
        question: 'Are you sure you want to delete this client application?',
        recordName: application.companyName,
        impact: 'will be removed from Client Approvals. Related records are protected by existing deletion rules.',
      },
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      if (confirmed !== true || this.busy()) return;
      this.busy.set(true);
      this.error.set('');
      this.clients.delete(application.clientId).pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.busy.set(false)),
      ).subscribe({
        next: () => {
          this.notifications.success('Client application deleted.');
          this.closeApplicationDetails();
          this.reload();
        },
        error: error => {
          const message = this.clientMutationError(error, 'The client application could not be deleted.', true);
          this.error.set(message);
          this.notifications.error(message);
        },
      });
    });
  }

  private clientMutationError(error: unknown, fallback: string, deleting = false): string {
    if (!(error instanceof HttpErrorResponse)) return fallback;
    if (error.status === 409) {
      return deleting
        ? 'This client has related records and cannot be deleted until those records are resolved.'
        : 'The client details conflict with current data. Refresh the record and try again.';
    }
    const body: unknown = error.error;
    if (typeof body === 'object' && body !== null) {
      const details = body as Record<string, unknown>;
      if (typeof details['detail'] === 'string' && details['detail'].trim()) return details['detail'];
      if (typeof details['title'] === 'string' && details['title'].trim()) return details['title'];
    }
    return fallback;
  }

  canAssign(application: ClientApprovalApplication): boolean {
    return !this.isReviewer() && this.isReviewable(application);
  }

  protected hasAssignableReviewer(): boolean {
    return this.reviewers().some(reviewer => reviewer.canBeAssigned);
  }

  canReview(application: ClientApprovalApplication): boolean {
    return this.isReviewable(application);
  }

  canDecide(application: ClientApprovalApplication): boolean {
    return !this.isReviewer() && this.isReviewable(application);
  }

  canApprove(application: ClientApprovalApplication): boolean {
    if (!this.canDecide(application)) {
      return false;
    }

    const companyDocuments = application.documents.filter(
      document => document.documentType === 'Company',
    );
    return companyDocuments.length > 0 &&
      companyDocuments.every(document => document.verificationStatus === 'Approved');
  }

  private isReviewable(application: ClientApprovalApplication): boolean {
    return ![
      'Approved',
      'Rejected',
      'On Hold',
      'Suspended',
      'Inactive',
    ].includes(application.registrationStatus);
  }

  documentStatus(application: ClientApprovalApplication): string {
    if (!application.documents.length) {
      return 'Not provided';
    }
    if (application.documents.some(item => item.verificationStatus === 'Rejected')) {
      return 'Re-upload required';
    }
    if (application.documents.some(item => item.verificationStatus === 'Pending')) {
      return 'Pending';
    }
    return 'Verified';
  }

  documentStatusClass(application: ClientApprovalApplication): string {
    const status = this.documentStatus(application);
    return status === 'Verified' ? 'approved' : status === 'Re-upload required' ? 'rejected' : 'pending';
  }

  statusClass(status: string): string {
    const normalized = status.toLowerCase();
    if (normalized === 'approved' || normalized === 'verified') return 'approved';
    if (normalized === 'rejected' || normalized === 'suspended') return 'rejected';
    if (normalized === 'under review' || normalized === 'verification in progress') return 'reviewing';
    if (normalized === 'clarification required' || normalized === 'documents pending' || normalized === 'pending') return 'attention';
    return 'pending';
  }

  startReview(application: ClientApprovalApplication): void {
    this.mutate(this.approvals.startReview(application.clientId), 'Application moved to review.');
  }

  assignReviewer(application: ClientApprovalApplication): void {
    const reviewerUserId = this.reviewerSelection();
    if (!this.canAssignSelectedReviewer()) return;
    this.mutate(this.approvals.assignReviewer(application.clientId, reviewerUserId), 'Reviewer assigned.');
  }

  protected reviewerLabel(reviewer: ClientApprovalReviewer): string {
    if (reviewer.canBeAssigned) return reviewer.displayName;
    return `${reviewer.displayName} — ${reviewer.hasActiveAccount ? 'reviewer access unavailable' : 'active account required'}`;
  }

  protected canAssignSelectedReviewer(): boolean {
    const selectedUserId = this.reviewerSelection();
    return !!selectedUserId &&
      this.reviewers().some(reviewer =>
        reviewer.userId === selectedUserId && reviewer.canBeAssigned,
      );
  }

  requestClarification(application: ClientApprovalApplication): void {
    this.dialog.open(ClarificationRequestDialogComponent, {
      width: 'min(560px, 94vw)',
      maxWidth: '94vw',
      data: {
        companyName: application.companyName,
        clientCode: application.clientCode,
      },
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(
      (remarks: string | undefined) => {
        if (!remarks) return;
        this.mutate(
          this.approvals.requestClarification(application.clientId, remarks),
          'Clarification request sent to the client.',
        );
      },
    );
  }

  holdApplication(application: ClientApprovalApplication): void {
    const remarks = window.prompt('Enter a reason for placing this application on hold:')?.trim();
    if (!remarks) return;
    this.mutate(this.approvals.putOnHold(application.clientId, remarks), 'Application placed on hold.');
  }

  confirmDecision(application: ClientApprovalApplication, action: ReviewDecision): void {
    let reason = '';
    if (action === 'reject') {
      reason = window.prompt('Enter the mandatory reason for rejection:')?.trim() || '';
      if (!reason) return;
    }

    this.dialog.open(ReviewConfirmationDialogComponent, {
      width: '440px',
      maxWidth: 'calc(100vw - 32px)',
      data: { action, companyName: application.companyName } satisfies ReviewConfirmationData,
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      if (!confirmed) return;
      const request = action === 'approve'
        ? this.approvals.approve(application.clientId)
        : this.approvals.reject(application.clientId, reason);
      this.mutate(request, action === 'approve' ? 'Client application approved.' : 'Client application rejected.');
    });
  }

  verifyDocument(application: ClientApprovalApplication, attachmentId: string): void {
    this.dialog.open<
      DocumentVerificationDialogComponent,
      DocumentVerificationDialogData,
      string
    >(DocumentVerificationDialogComponent, {
      width: 'min(520px, calc(100vw - 32px))',
      maxWidth: '94vw',
      ariaLabelledBy: 'verification-dialog-title',
      data: { companyName: application.companyName },
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(remarks => {
      if (remarks === undefined) return;
      this.mutate(
        this.approvals.verifyDocument(application.clientId, attachmentId, remarks),
        'Document verification saved.',
      );
    });
  }

  rejectDocument(application: ClientApprovalApplication, attachmentId: string): void {
    const reason = window.prompt('Enter the mandatory reason for requesting document re-upload:')?.trim();
    if (!reason) return;
    this.mutate(
      this.approvals.rejectDocument(application.clientId, attachmentId, reason),
      'Document re-upload requested.',
    );
  }

  openDocument(application: ClientApprovalApplication, attachmentId: string, preview: boolean): void {
    this.approvals.getDocument(application.clientId, attachmentId, preview)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: blob => {
          const url = URL.createObjectURL(blob);
          if (preview) {
            window.open(url, '_blank', 'noopener');
            window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
          } else {
            const fileName = application.documents.find(item => item.attachmentId === attachmentId)?.fileName || 'client-document';
            const link = window.document.createElement('a');
            link.href = url;
            link.download = fileName;
            link.click();
            URL.revokeObjectURL(url);
          }
        },
        error: () => this.error.set('Could not open this document. It may be unavailable in private storage.'),
      });
  }

  exportExcel(): void {
    this.loadAllForExport(rows => {
      const headers = [
        'Application ID', 'Company', 'Contact Person', 'Mobile', 'Email', 'GST',
        'Business Category', 'Registration Date', 'Assigned Reviewer',
        'Document Verification', 'Approval Status',
      ];
      const lines = rows.map(row => [
        row.clientCode, row.companyName, row.contactPersonName, row.mobileNumber,
        row.email, row.gstNumber || '', row.businessCategory || '', row.registeredAt,
        row.assignedReviewerName || '', this.documentStatus(row), row.registrationStatus,
      ]);
      const csv = [headers, ...lines]
        .map(values => values.map(value => `"${String(value).replaceAll('"', '""')}"`).join(','))
        .join('\r\n');
      this.downloadExport(`client-approvals-${new Date().toISOString().slice(0, 10)}.csv`, `\uFEFF${csv}`, 'text/csv;charset=utf-8');
    });
  }

  exportPdf(): void {
    this.loadAllForExport(rows => {
      this.printRows.set(rows);
      window.setTimeout(() => {
        window.print();
        this.printRows.set([]);
      }, 50);
    });
  }

  private loadApplications(): void {
    this.loading.set(true);
    this.approvals.getApplications(this.filters()).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loading.set(false)),
    ).subscribe({
      next: result => this.acceptPage(result),
      error: () => this.error.set('Could not load client applications. Check your access and try again.'),
    });
  }

  private loadReviewers(): void {
    this.approvals.getReviewers().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: items => this.reviewers.set(items),
      error: () => this.error.set('Could not load the reviewer directory.'),
    });
  }

  private filters(page = this.page(), pageSize = this.pageSize()): ClientApprovalFilters {
    return {
      search: this.search(),
      status: this.statusFilter(),
      businessCategory: this.categoryFilter(),
      reviewerUserId: this.reviewerFilter(),
      documentStatus: this.documentFilter(),
      registeredFrom: this.registeredFrom() ? new Date(`${this.registeredFrom()}T00:00:00`).toISOString() : undefined,
      registeredTo: this.registeredTo() ? new Date(`${this.registeredTo()}T23:59:59.999`).toISOString() : undefined,
      sortBy: this.sortBy(),
      sortDescending: this.sortDescending(),
      page,
      pageSize,
    };
  }

  private acceptPage(result: ClientApprovalPage): void {
    this.applications.set(result.items);
    this.totalCount.set(result.totalCount);
  }

  private mutate(request: ReturnType<ClientApprovalsService['approve']>, successMessage: string): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    request.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.busy.set(false)),
    ).subscribe({
      next: () => {
        this.notifications.success(successMessage);
        this.reload();
        const selected = this.selectedApplication();
        if (selected) this.viewDetails(selected);
      },
      error: () => this.error.set('The action could not be completed. Refresh the application and try again.'),
    });
  }

  private loadAllForExport(accept: (rows: ClientApprovalApplication[]) => void): void {
    if (this.exporting()) return;
    this.exporting.set(true);
    const filters = this.filters(1, 100);
    this.approvals.getApplications(filters).pipe(
      expand(result => result.page * result.pageSize < result.totalCount
        ? this.approvals.getApplications({ ...filters, page: result.page + 1 })
        : EMPTY),
      reduce((rows, result) => [...rows, ...result.items], [] as ClientApprovalApplication[]),
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.exporting.set(false)),
    ).subscribe({
      next: accept,
      error: () => this.error.set('Could not export all matching applications.'),
    });
  }

  private downloadExport(fileName: string, content: string, mediaType: string): void {
    const url = URL.createObjectURL(new Blob([content], { type: mediaType }));
    const link = window.document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  }
}
