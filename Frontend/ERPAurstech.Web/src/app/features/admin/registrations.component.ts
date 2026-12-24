import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, DestroyRef, OnInit, TemplateRef, ViewChild, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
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
import { NotificationService } from '../../core/notification.service';
import { AppDatePipe } from '../../core/app-date.pipe';
import { AppDateInputComponent } from '../../core/app-date-input.component';
import { CustomSearchDropdownComponent } from '../../core/custom-search-dropdown.component';

type ReviewDecision = 'approve' | 'reject';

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
    MatPaginatorModule,
    MatSelectModule,
    SearchableDropdownModule,
    MatSortModule,
    MatTableModule,
    MatTabsModule,
    RouterLink,
  ],
  templateUrl: './registrations.component.html',
  styleUrl: './registrations.component.scss',
})
export class RegistrationsComponent implements OnInit {
  @ViewChild('applicationDetailsDialog') private applicationDetailsDialog!: TemplateRef<unknown>;

  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly approvals = inject(ClientApprovalsService);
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
  readonly history = signal<ClientApprovalHistory[]>([]);
  readonly reviewerSelection = signal('');
  readonly printRows = signal<ClientApprovalApplication[]>([]);
  readonly loading = signal(true);
  readonly exporting = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly totalCount = signal(0);
  readonly page = signal(1);
  readonly pageSize = signal(20);
  readonly sortBy = signal('registeredAt');
  readonly sortDescending = signal(true);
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

  pageChanged(event: PageEvent): void {
    this.page.set(event.pageIndex + 1);
    this.pageSize.set(event.pageSize);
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
    forkJoin({
      application: this.approvals.getApplication(row.clientId),
      history: this.approvals.getHistory(row.clientId),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => {
        this.selectedApplication.set(result.application);
        this.history.set(result.history);
        this.reviewerSelection.set(result.application.assignedReviewerUserId || '');
        if (!this.applicationDetailsDialogRef) {
          const dialogRef = this.dialog.open(this.applicationDetailsDialog, {
            ariaLabelledBy: 'application-details-title',
            maxHeight: '90vh',
            maxWidth: '640px',
            panelClass: 'application-details-dialog',
            width: 'min(640px, calc(100vw - 32px))',
          });
          this.applicationDetailsDialogRef = dialogRef;
          dialogRef.afterClosed().subscribe(() => {
            if (this.applicationDetailsDialogRef === dialogRef) {
              this.applicationDetailsDialogRef = null;
              this.selectedApplication.set(null);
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
