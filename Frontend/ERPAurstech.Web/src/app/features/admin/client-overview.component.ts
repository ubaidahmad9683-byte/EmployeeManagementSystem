import { DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, TemplateRef, ViewChild, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { finalize, forkJoin, Subscription } from 'rxjs';
import { ClientApprovalApplication, ClientApprovalDashboard } from '../../core/client-approvals.models';
import { ClientApprovalsService } from '../../core/client-approvals.service';

type ApplicationDetailsKind =
  | 'total'
  | 'pending'
  | 'under-review'
  | 'documents-pending'
  | 'clarification'
  | 'approved'
  | 'rejected';

const pendingApprovalStatuses = ['Submitted', 'Pending Assignment', 'Approval Pending', 'Resubmitted'];

interface ApplicationSummaryCounts {
  pending: number | null;
  underReview: number | null;
  documentsPending: number | null;
  clarification: number | null;
  approved: number | null;
  rejected: number | null;
}

@Component({
  selector: 'app-client-overview',
  imports: [DatePipe, MatButtonModule, MatDialogModule, MatIconModule, RouterLink],
  templateUrl: './client-overview.component.html',
  styleUrl: './client-overview.component.scss',
})
export class ClientOverviewComponent implements OnInit {
  @ViewChild('applicationDetailsDialog') private applicationDetailsDialog?: TemplateRef<unknown>;

  private readonly destroyRef = inject(DestroyRef);
  private readonly approvals = inject(ClientApprovalsService);
  private readonly dialog = inject(MatDialog);
  private applicationDetailsDialogRef: MatDialogRef<unknown> | null = null;
  private applicationDetailsRequest: Subscription | null = null;

  protected readonly dashboard = signal<ClientApprovalDashboard | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly applicationDetailsKind = signal<ApplicationDetailsKind>('total');
  protected readonly applicationDetailsItems = signal<ClientApprovalApplication[]>([]);
  protected readonly applicationDetailsLoading = signal(false);
  protected readonly applicationDetailsError = signal('');
  protected readonly applicationDetailsPage = signal(1);
  protected readonly applicationDetailsPageSize = 10;
  protected readonly applicationDetailsCount = signal<number | null>(null);
  protected readonly totalApplicationsCount = signal<number | null>(null);
  protected readonly totalApplicationsCountError = signal('');
  protected readonly applicationSummaryCounts = signal<ApplicationSummaryCounts>({
    pending: null,
    underReview: null,
    documentsPending: null,
    clarification: null,
    approved: null,
    rejected: null,
  });

  ngOnInit(): void {
    this.loadDashboard();
  }

  protected loadDashboard(): void {
    this.loading.set(true);
    this.error.set('');
    this.loadApplicationSummaryCounts();
    this.approvals.getDashboard().pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loading.set(false)),
    ).subscribe({
      next: data => this.dashboard.set(data),
      error: () => this.error.set('Could not load client overview statistics. Try again.'),
    });
  }

  protected openApplicationDetails(kind: ApplicationDetailsKind): void {
    this.applicationDetailsRequest?.unsubscribe();
    this.applicationDetailsRequest = null;
    this.applicationDetailsDialogRef?.close();
    this.applicationDetailsKind.set(kind);
    this.applicationDetailsItems.set([]);
    this.applicationDetailsError.set('');
    this.applicationDetailsPage.set(1);
    this.applicationDetailsCount.set(null);

    if (this.applicationDetailsDialog) {
      this.applicationDetailsDialogRef = this.dialog.open(this.applicationDetailsDialog, {
        ariaLabel: `${this.applicationDetailsTitle()} details`,
        maxHeight: '90vh',
        maxWidth: '95vw',
        panelClass: 'client-overview-applications-dialog',
        width: '760px',
      });
    }

    this.loadApplicationDetails();
  }

  protected applicationDetailsTitle(): string {
    switch (this.applicationDetailsKind()) {
      case 'total':
        return 'Total Applications';
      case 'pending':
        return 'Pending Approvals';
      case 'under-review':
        return 'Under Review';
      case 'documents-pending':
        return 'Documents Pending';
      case 'clarification':
        return 'Clarification Required';
      case 'approved':
        return 'Approved Clients';
      case 'rejected':
        return 'Rejected Applications';
    }
  }

  protected applicationDetailsPageCount(): number {
    return Math.max(1, Math.ceil((this.applicationDetailsCount() ?? 0) / this.applicationDetailsPageSize));
  }

  protected changeApplicationDetailsPage(page: number): void {
    if (page < 1 || page > this.applicationDetailsPageCount()) return;
    this.applicationDetailsPage.set(page);
    this.loadApplicationDetails();
  }

  protected loadApplicationDetails(): void {
    this.applicationDetailsRequest?.unsubscribe();
    this.applicationDetailsLoading.set(true);
    this.applicationDetailsError.set('');
    const status = this.applicationDetailsStatusFilter();
    this.applicationDetailsRequest = this.approvals.getApplications({
      page: this.applicationDetailsPage(),
      pageSize: this.applicationDetailsPageSize,
      sortBy: 'registeredAt',
      sortDescending: true,
      ...(status ? { status } : {}),
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.applicationDetailsLoading.set(false)),
    ).subscribe({
      next: result => {
        this.applicationDetailsItems.set(result.items);
        this.applicationDetailsCount.set(result.totalCount);
        if (this.applicationDetailsKind() === 'total') {
          this.totalApplicationsCount.set(result.totalCount);
        }
        this.totalApplicationsCountError.set('');
      },
      error: () => this.applicationDetailsError.set('Could not load matching client application details. Please try again.'),
    });
  }

  private applicationDetailsStatusFilter(): string | undefined {
    switch (this.applicationDetailsKind()) {
      case 'total':
        return undefined;
      case 'pending':
        return pendingApprovalStatuses.join(',');
      case 'under-review':
        return 'Under Review';
      case 'documents-pending':
        return 'Documents Pending';
      case 'clarification':
        return 'Clarification Required';
      case 'approved':
        return 'Approved';
      case 'rejected':
        return 'Rejected';
    }
  }

  protected loadApplicationSummaryCounts(): void {
    this.totalApplicationsCountError.set('');
    const countFilters = (status?: string) => ({
      page: 1,
      pageSize: 1,
      sortBy: 'registeredAt',
      sortDescending: true,
      ...(status ? { status } : {}),
    });
    forkJoin({
      total: this.approvals.getApplications(countFilters()),
      pending: this.approvals.getApplications(countFilters(pendingApprovalStatuses.join(','))),
      underReview: this.approvals.getApplications(countFilters('Under Review')),
      documentsPending: this.approvals.getApplications(countFilters('Documents Pending')),
      clarification: this.approvals.getApplications(countFilters('Clarification Required')),
      approved: this.approvals.getApplications(countFilters('Approved')),
      rejected: this.approvals.getApplications(countFilters('Rejected')),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: results => {
        this.totalApplicationsCount.set(results.total.totalCount);
        this.applicationSummaryCounts.set({
          pending: results.pending.totalCount,
          underReview: results.underReview.totalCount,
          documentsPending: results.documentsPending.totalCount,
          clarification: results.clarification.totalCount,
          approved: results.approved.totalCount,
          rejected: results.rejected.totalCount,
        });
      },
      error: () => this.totalApplicationsCountError.set('Could not load client application summary counts.'),
    });
  }
}
