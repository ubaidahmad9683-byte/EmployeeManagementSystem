import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, OnInit, TemplateRef, ViewChild, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
import { RouterLink } from '@angular/router';
import { finalize, forkJoin, Subscription } from 'rxjs';
import {
  ClientApprovalApplication,
  ClientApprovalDashboard,
  ClientApprovalFilters,
} from '../../core/client-approvals.models';
import { ClientApprovalsService } from '../../core/client-approvals.service';

type ApplicationDetailsKind =
  | 'total'
  | 'pending'
  | 'under-review'
  | 'documents-pending'
  | 'clarification'
  | 'approved'
  | 'rejected';

const applicationStatuses = [
  'Submitted',
  'Pending Assignment',
  'Under Review',
  'Documents Pending',
  'Verification In Progress',
  'Clarification Required',
  'Resubmitted',
  'Approval Pending',
  'On Hold',
  'Approved',
  'Suspended',
];

const applicationTabs = [
  { key: 'applications', label: 'Client Applications', statuses: applicationStatuses },
  { key: 'rejected', label: 'Rejected Applications', statuses: ['Rejected'] },
  { key: 'inactive', label: 'Inactive Applications', statuses: ['Inactive'] },
] as const;

type ApplicationGridTab = typeof applicationTabs[number]['key'];
type ApplicationGridFilter = 'search' | 'status' | 'businessCategory' | 'registeredFrom' | 'registeredTo';

interface ApplicationGridState {
  items: ClientApprovalApplication[];
  totalCount: number;
  page: number;
  pageSize: number;
  search: string;
  status: string;
  businessCategory: string;
  registeredFrom: string;
  registeredTo: string;
  sortBy: string;
  sortDescending: boolean;
  loading: boolean;
  error: string;
}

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
  imports: [
    DatePipe,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatSelectModule,
    MatSortModule,
    MatTableModule,
    MatTabsModule,
    NgTemplateOutlet,
    RouterLink,
  ],
  templateUrl: './client-overview.component.html',
  styleUrl: './client-overview.component.scss',
})
export class ClientOverviewComponent implements OnInit {
  @ViewChild('applicationDetailsDialog') private applicationDetailsDialog?: TemplateRef<unknown>;

  protected readonly applicationTabs = applicationTabs;
  protected readonly displayedColumns = [
    'clientCode',
    'companyName',
    'contactPersonName',
    'mobileNumber',
    'email',
    'businessCategory',
    'registeredAt',
    'registrationStatus',
  ];
  private readonly destroyRef = inject(DestroyRef);
  private readonly approvals = inject(ClientApprovalsService);
  private readonly dialog = inject(MatDialog);
  private applicationDetailsDialogRef: MatDialogRef<unknown> | null = null;
  private applicationDetailsRequest: Subscription | null = null;
  private readonly applicationGridRequests: Record<ApplicationGridTab, Subscription | null> = {
    applications: null,
    rejected: null,
    inactive: null,
  };

  protected readonly dashboard = signal<ClientApprovalDashboard | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly applicationGrids = signal<Record<ApplicationGridTab, ApplicationGridState>>({
    applications: this.createApplicationGridState(),
    rejected: this.createApplicationGridState(),
    inactive: this.createApplicationGridState(),
  });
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
    this.loadApplicationGrid('applications');
  }

  protected gridFor(tab: ApplicationGridTab): ApplicationGridState {
    return this.applicationGrids()[tab];
  }

  protected statusesFor(tab: ApplicationGridTab): readonly string[] {
    return applicationTabs.find(item => item.key === tab)?.statuses ?? [];
  }

  protected tabLabel(tab: ApplicationGridTab): string {
    return applicationTabs.find(item => item.key === tab)?.label ?? 'Client Applications';
  }

  protected selectApplicationTab(index: number): void {
    const tab = applicationTabs[index];
    if (tab) this.loadApplicationGrid(tab.key);
  }

  protected refreshApplicationGrid(tab: ApplicationGridTab): void {
    this.loadApplicationGrid(tab);
  }

  protected updateGridTextFilter(tab: ApplicationGridTab, field: 'search' | 'businessCategory', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.applyGridFilter(tab, field, value);
  }

  protected updateGridFilter(tab: ApplicationGridTab, field: ApplicationGridFilter, value: string): void {
    this.applyGridFilter(tab, field, value);
  }

  protected clearGridFilters(tab: ApplicationGridTab): void {
    this.applicationGrids.update(grids => ({
      ...grids,
      [tab]: {
        ...grids[tab],
        search: '',
        status: '',
        businessCategory: '',
        registeredFrom: '',
        registeredTo: '',
        page: 1,
      },
    }));
    this.loadApplicationGrid(tab);
  }

  protected pageGrid(tab: ApplicationGridTab, event: PageEvent): void {
    this.updateApplicationGrid(tab, { page: event.pageIndex + 1, pageSize: event.pageSize });
    this.loadApplicationGrid(tab);
  }

  protected sortGrid(tab: ApplicationGridTab, event: Sort): void {
    if (!event.direction) return;
    this.updateApplicationGrid(tab, {
      sortBy: event.active,
      sortDescending: event.direction === 'desc',
      page: 1,
    });
    this.loadApplicationGrid(tab);
  }

  protected statusClass(status: string): string {
    return `status-${status.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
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

  private createApplicationGridState(): ApplicationGridState {
    return {
      items: [],
      totalCount: 0,
      page: 1,
      pageSize: 10,
      search: '',
      status: '',
      businessCategory: '',
      registeredFrom: '',
      registeredTo: '',
      sortBy: 'registeredAt',
      sortDescending: true,
      loading: false,
      error: '',
    };
  }

  private applyGridFilter(tab: ApplicationGridTab, field: ApplicationGridFilter, value: string): void {
    this.updateApplicationGrid(tab, { [field]: value, page: 1 });
    this.loadApplicationGrid(tab);
  }

  private updateApplicationGrid(tab: ApplicationGridTab, update: Partial<ApplicationGridState>): void {
    this.applicationGrids.update(grids => ({
      ...grids,
      [tab]: { ...grids[tab], ...update },
    }));
  }

  private loadApplicationGrid(tab: ApplicationGridTab): void {
    this.applicationGridRequests[tab]?.unsubscribe();
    this.updateApplicationGrid(tab, { loading: true, error: '' });
    this.applicationGridRequests[tab] = this.approvals.getApplications(this.applicationGridFilters(tab)).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.updateApplicationGrid(tab, { loading: false })),
    ).subscribe({
      next: result => this.updateApplicationGrid(tab, {
        items: result.items,
        totalCount: result.totalCount,
      }),
      error: () => this.updateApplicationGrid(tab, {
        error: 'Could not load client applications. Please try again.',
      }),
    });
  }

  private applicationGridFilters(tab: ApplicationGridTab): ClientApprovalFilters {
    const grid = this.gridFor(tab);
    const tabStatuses = this.statusesFor(tab);
    return {
      page: grid.page,
      pageSize: grid.pageSize,
      search: grid.search.trim(),
      status: grid.status || tabStatuses.join(','),
      businessCategory: grid.businessCategory.trim(),
      registeredFrom: grid.registeredFrom || undefined,
      registeredTo: grid.registeredTo || undefined,
      sortBy: grid.sortBy,
      sortDescending: grid.sortDescending,
    };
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
        ariaLabelledBy: 'client-overview-applications-title',
        maxHeight: '90vh',
        maxWidth: '94vw',
        panelClass: ['app-details-dialog-panel', 'client-overview-applications-dialog'],
        width: 'min(760px, calc(100vw - 32px))',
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
