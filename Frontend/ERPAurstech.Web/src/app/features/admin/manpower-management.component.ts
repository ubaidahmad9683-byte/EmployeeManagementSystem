import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal, TemplateRef, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { finalize } from 'rxjs';
import { AdminClient } from '../../core/admin-clients.models';
import { AdminClientsService } from '../../core/admin-clients.service';
import { DeleteConfirmationDialogComponent } from '../../core/delete-confirmation-dialog.component';
import { PermissionsService } from '../../core/permissions.service';
import { NotificationService } from '../../core/notification.service';
import { AppDateInputComponent } from '../../core/app-date-input.component';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';

type ManpowerView = 'roster' | 'allocations' | 'availability';

interface ManpowerRequirement {
  id: string;
  clientId: string;
  clientName: string;
  jobRole: string;
  description?: string;
  requiredCount: number;
  requiredExperienceYears?: number;
  workLocation: string;
  joiningDate?: string;
  shiftDetails?: string;
  status: string;
  submittedAt: string;
  allocatedCount: number;
  joinedCount: number;
  assignmentCount?: number;
}

interface RosterAssignment {
  id: string;
  requirementId: string;
  clientId: string;
  clientName: string;
  jobRole: string;
  workLocation: string;
  shiftDetails?: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  designation?: string;
  skills?: string;
  experienceYears?: number;
  startDate?: string;
  endDate?: string;
  status: string;
}

interface ManpowerOverview {
  weekStart: string;
  weekEnd: string;
  totalRequirements: number;
  newRequirements: number;
  pendingApprovals: number;
  approvedRequirements: number;
  totalRequired: number;
  totalAllocated: number;
  totalJoined: number;
  totalEmployees: number;
  availableEmployees: number;
  deployedEmployees: number;
  manpowerShortage: number;
  partiallyFulfilled: number;
  fullyFulfilled: number;
  pendingJoining: number;
  allocationWeeks: string[];
  requirements: ManpowerRequirement[];
  assignments: RosterAssignment[];
}

interface AvailabilityAssignment {
  employeeId: string;
  requirementId: string;
  clientName: string;
  jobRole: string;
  startDate?: string;
  endDate?: string;
  status: string;
}

interface ManpowerResource {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  designation?: string;
  experienceYears?: number;
  location?: string;
  skills?: string;
  employmentStatus: string;
  registrationStatus: string;
  availabilityStatus: string;
  allocationCount: number;
  assignments: AvailabilityAssignment[];
}

interface AvailabilityPage {
  weekStart: string;
  rangeEnd: string;
  page: number;
  pageSize: number;
  totalCount: number;
  items: ManpowerResource[];
}

interface PublishRosterResponse {
  from: string;
  to: string;
  publishedAssignments: number;
}

function getManpowerErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof HttpErrorResponse)) return fallback;
  const body: unknown = error.error;
  if (typeof body === 'object' && body !== null) {
    const message = (body as Record<string, unknown>)['error'];
    if (typeof message === 'string' && message.trim()) return message;
  }
  return fallback;
}

@Component({
  selector: 'app-manpower-management',
  imports: [
    AppDateInputComponent,
    MatButtonModule,
    MatDialogModule,
    MatIconModule,
    ReactiveFormsModule,
    SearchableDropdownModule,
  ],
  templateUrl: './manpower-management.component.html',
  styleUrl: './manpower-management.component.scss',
})
export class ManpowerManagementComponent {
  @ViewChild('requirementDialog') private requirementDialog!: TemplateRef<unknown>;
  @ViewChild('requirementDetails') private requirementDetails!: TemplateRef<unknown>;

  readonly Math = Math;
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly clientsService = inject(AdminClientsService);
  private readonly permissions = inject(PermissionsService);
  private readonly notifications = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private requirementDialogRef: MatDialogRef<unknown> | null = null;
  private requirementDetailsRef: MatDialogRef<unknown> | null = null;

  readonly activeView = signal<ManpowerView>('roster');
  readonly weekStart = signal(this.toDateInput(this.startOfWeek(new Date())));
  readonly overview = signal<ManpowerOverview | null>(null);
  readonly availability = signal<AvailabilityPage | null>(null);
  readonly clients = signal<AdminClient[]>([]);
  readonly loading = signal(false);
  readonly publishing = signal(false);
  readonly editor = signal<'requirement' | 'assignment' | null>(null);
  readonly selectedRequirement = signal<ManpowerRequirement | null>(null);
  readonly viewedRequirement = signal<ManpowerRequirement | null>(null);
  readonly editingRequirementId = signal<string | null>(null);
  readonly savingRequirement = signal(false);
  readonly deletingRequirementId = signal<string | null>(null);
  readonly error = signal('');
  readonly searchText = signal('');
  readonly availabilityFilter = signal('All');
  readonly availabilityPage = signal(1);
  readonly recommendationRequirementId = signal('');

  readonly weekDays = computed(() => {
    const start = this.parseDate(this.weekStart());
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(start);
      date.setDate(date.getDate() + index);
      return {
        date: this.toDateInput(date),
        day: new Intl.DateTimeFormat('en', { weekday: 'short' }).format(date),
        label: new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(date),
        number: date.getDate(),
      };
    });
  });

  readonly weeklyAssignments = computed(() => {
    const overview = this.overview();
    if (!overview) return [];
    const start = overview.weekStart;
    const end = overview.weekEnd;
    return overview.assignments.filter(assignment =>
      this.overlaps(assignment.startDate, assignment.endDate, start, end),
    );
  });

  readonly rosterEmployees = computed(() => {
    const people = new Map<string, RosterAssignment>();
    this.weeklyAssignments().forEach(assignment => {
      if (!people.has(assignment.employeeId)) people.set(assignment.employeeId, assignment);
    });
    return [...people.values()];
  });

  readonly filteredAvailability = computed(() => {
    const items = this.availability()?.items ?? [];
    const filter = this.availabilityFilter();
    return filter === 'All' ? items : items.filter(item => item.availabilityStatus === filter);
  });

  readonly pageCount = computed(() => {
    const page = this.availability();
    return page ? Math.max(1, Math.ceil(page.totalCount / page.pageSize)) : 1;
  });

  readonly allocatableRequirements = computed(() =>
    (this.overview()?.requirements ?? []).filter(requirement =>
      ['Approved', 'In Progress', 'Partially Fulfilled'].includes(requirement.status),
    ),
  );

  readonly recommendationRequirement = computed(() =>
    this.allocatableRequirements().find(item => item.id === this.recommendationRequirementId()) ?? null,
  );

  readonly recommendations = computed(() => {
    const requirement = this.recommendationRequirement();
    if (!requirement) return [];
    return (this.availability()?.items ?? [])
      .filter(resource => resource.availabilityStatus === 'Available')
      .map(resource => ({ resource, score: this.fitScore(resource, requirement) }))
      .sort((left, right) => right.score - left.score)
      .slice(0, 5);
  });

  readonly requirementForm = this.fb.group({
    clientId: ['', Validators.required],
    jobRole: ['', [Validators.required, Validators.maxLength(160)]],
    requiredCount: this.fb.control(1, [Validators.required, Validators.min(1)]),
    requiredExperienceYears: this.fb.control(0, [Validators.min(0)]),
    workLocation: ['', [Validators.required, Validators.maxLength(200)]],
    joiningDate: [''],
    shiftDetails: ['General'],
    description: [''],
  });

  readonly requirementEditForm = this.fb.group({
    clientId: ['', Validators.required],
    jobRole: ['', [Validators.required, Validators.maxLength(160)]],
    requiredCount: this.fb.control(1, [Validators.required, Validators.min(1)]),
    requiredExperienceYears: this.fb.control(0, [Validators.min(0)]),
    workLocation: ['', [Validators.required, Validators.maxLength(200)]],
    joiningDate: [''],
    shiftDetails: [''],
    description: [''],
  });

  readonly assignmentForm = this.fb.group({
    employeeId: ['', Validators.required],
    startDate: [this.weekStart(), Validators.required],
    endDate: [''],
  });

  constructor() {
    this.permissions.load().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      error: () => this.error.set('Unable to load your permissions.'),
    });
    this.loadClients();
    this.loadWeekData();
  }

  can(permission: string): boolean {
    return this.permissions.loaded() && this.permissions.allows(permission);
  }

  setView(view: ManpowerView): void {
    this.activeView.set(view);
  }

  moveWeek(offset: number): void {
    const start = this.parseDate(this.weekStart());
    start.setDate(start.getDate() + offset * 7);
    this.weekStart.set(this.toDateInput(start));
    this.availabilityPage.set(1);
    this.loadWeekData();
  }

  goToCurrentWeek(): void {
    this.weekStart.set(this.toDateInput(this.startOfWeek(new Date())));
    this.availabilityPage.set(1);
    this.loadWeekData();
  }

  openRequirementForm(): void {
    this.error.set('');
    this.requirementForm.reset({
      clientId: '',
      jobRole: '',
      requiredCount: 1,
      requiredExperienceYears: 0,
      workLocation: '',
      joiningDate: '',
      shiftDetails: 'General',
      description: '',
    });
    this.editor.set('requirement');
    this.requirementDialogRef = this.dialog.open(this.requirementDialog, {
      ariaLabelledBy: 'manpower-requirement-dialog-title',
      width: 'min(960px, 94vw)',
      maxWidth: '94vw',
    });
    const dialogRef = this.requirementDialogRef;
    dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.requirementDialogRef === dialogRef) {
        this.requirementDialogRef = null;
        this.editor.set(null);
      }
    });
  }

  openAssignmentForm(requirement: ManpowerRequirement): void {
    this.error.set('');
    this.selectedRequirement.set(requirement);
    this.requirementDetailsRef?.close();
    this.assignmentForm.reset({
      employeeId: '',
      startDate: this.weekStart(),
      endDate: '',
    });
    this.editor.set('assignment');
    this.activeView.set('availability');
  }

  assignResource(resource: ManpowerResource): void {
    const requirement = this.recommendationRequirement() ?? this.allocatableRequirements()[0];
    if (!requirement) {
      this.error.set('Approve a manpower requirement before allocating employees.');
      return;
    }
    this.openAssignmentForm(requirement);
    this.assignmentForm.controls.employeeId.setValue(resource.employeeId);
  }

  closeEditor(): void {
    if (this.editor() === 'requirement') {
      this.requirementDialogRef?.close();
      return;
    }

    this.editor.set(null);
    this.selectedRequirement.set(null);
  }

  createRequirement(): void {
    if (this.requirementForm.invalid) {
      this.requirementForm.markAllAsTouched();
      return;
    }

    const value = this.requirementForm.getRawValue();
    this.error.set('');
    this.http.post('/api/v1/admin/manpower', {
      ...value,
      requiredExperienceYears: value.requiredExperienceYears || null,
      joiningDate: value.joiningDate || null,
      shiftDetails: value.shiftDetails || null,
      description: value.description || null,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.notifications.success('Manpower requirement submitted for approval.');
        this.closeEditor();
        this.loadWeekData();
      },
      error: () => this.error.set('Unable to create the manpower requirement.'),
    });
  }

  assignEmployee(): void {
    const requirement = this.selectedRequirement();
    if (!requirement || this.assignmentForm.invalid) {
      this.assignmentForm.markAllAsTouched();
      return;
    }

    const value = this.assignmentForm.getRawValue();
    this.error.set('');
    this.http.post(
      `/api/v1/admin/manpower/${requirement.id}/assign`,
      {
        employeeId: value.employeeId,
        startDate: value.startDate || null,
        endDate: value.endDate || null,
      },
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.notifications.success(`${requirement.jobRole} allocation created.`);
        this.closeEditor();
        this.loadWeekData();
      },
      error: () => this.error.set('Unable to assign this employee. Check availability and requirement capacity.'),
    });
  }

  reviewRequirement(requirement: ManpowerRequirement, status: 'Approved' | 'Rejected'): void {
    this.error.set('');
    this.http.put(`/api/v1/admin/manpower/${requirement.id}`, {
      jobRole: requirement.jobRole,
      description: requirement.description ?? null,
      requiredCount: requirement.requiredCount,
      requiredExperienceYears: requirement.requiredExperienceYears ?? null,
      workLocation: requirement.workLocation,
      joiningDate: requirement.joiningDate ?? null,
      shiftDetails: requirement.shiftDetails ?? null,
      status,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        if (this.viewedRequirement()?.id === requirement.id) {
          this.viewedRequirement.update(current => current ? { ...current, status } : current);
        }
        this.notifications.success(status === 'Approved' ? 'Requirement approved.' : 'Requirement rejected.');
        this.loadWeekData();
      },
      error: () => this.error.set(`Unable to ${status.toLowerCase()} this requirement.`),
    });
  }

  openRequirementDetails(requirement: ManpowerRequirement): void {
    this.error.set('');
    this.editingRequirementId.set(null);
    this.viewedRequirement.set(requirement);
    this.requirementDetailsRef = this.dialog.open(this.requirementDetails, {
      ariaLabelledBy: 'manpower-requirement-details-title',
      width: 'min(760px, calc(100vw - 32px))',
      maxWidth: '94vw',
      maxHeight: '90vh',
      panelClass: ['app-details-dialog-panel', 'manpower-requirement-details-dialog'],
    });
    const detailsRef = this.requirementDetailsRef;
    detailsRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.requirementDetailsRef === detailsRef) {
        this.requirementDetailsRef = null;
        this.viewedRequirement.set(null);
        this.editingRequirementId.set(null);
      }
    });
  }

  editRequirement(requirement: ManpowerRequirement): void {
    this.error.set('');
    this.editingRequirementId.set(requirement.id);
    this.requirementEditForm.reset({
      clientId: requirement.clientId,
      jobRole: requirement.jobRole,
      requiredCount: requirement.requiredCount,
      requiredExperienceYears: requirement.requiredExperienceYears ?? 0,
      workLocation: requirement.workLocation,
      joiningDate: requirement.joiningDate ?? '',
      shiftDetails: requirement.shiftDetails ?? '',
      description: requirement.description ?? '',
    });
    if ((requirement.assignmentCount ?? requirement.allocatedCount) > 0) this.requirementEditForm.controls.clientId.disable();
    else this.requirementEditForm.controls.clientId.enable();
  }

  cancelRequirementEdit(): void {
    this.editingRequirementId.set(null);
    this.error.set('');
  }

  saveRequirementEdit(requirement: ManpowerRequirement): void {
    if (this.requirementEditForm.invalid) {
      this.requirementEditForm.markAllAsTouched();
      return;
    }
    const value = this.requirementEditForm.getRawValue();
    if (value.requiredCount < requirement.allocatedCount) {
      this.notifications.error(`Required count cannot be less than the ${requirement.allocatedCount} employees already allocated.`);
      return;
    }

    this.error.set('');
    this.savingRequirement.set(true);
    this.http.put(`/api/v1/admin/manpower/${encodeURIComponent(requirement.id)}/details`, {
      clientId: value.clientId,
      jobRole: value.jobRole,
      description: value.description || null,
      requiredCount: value.requiredCount,
      requiredExperienceYears: value.requiredExperienceYears ?? null,
      workLocation: value.workLocation,
      joiningDate: value.joiningDate || null,
      shiftDetails: value.shiftDetails || null,
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.savingRequirement.set(false)),
    ).subscribe({
      next: () => {
        this.editingRequirementId.set(null);
        const selectedClient = this.clients().find(client => client.id === value.clientId);
        this.viewedRequirement.update(current => current?.id === requirement.id ? {
          ...current,
          clientId: value.clientId,
          clientName: selectedClient?.companyName ?? current.clientName,
          jobRole: value.jobRole,
          description: value.description || undefined,
          requiredCount: value.requiredCount,
          requiredExperienceYears: value.requiredExperienceYears ?? undefined,
          workLocation: value.workLocation,
          joiningDate: value.joiningDate || undefined,
          shiftDetails: value.shiftDetails || undefined,
        } : current);
        this.notifications.success('Manpower requirement updated.');
        this.loadWeekData();
      },
      error: error => {
        const message = getManpowerErrorMessage(error, 'Unable to update the manpower requirement.');
        this.error.set(message);
        this.notifications.error(message);
      },
    });
  }

  deleteRequirement(requirement: ManpowerRequirement): void {
    this.dialog.open(DeleteConfirmationDialogComponent, {
      width: 'min(440px, calc(100vw - 32px))',
      maxWidth: 'calc(100vw - 32px)',
      autoFocus: false,
      panelClass: 'app-delete-confirmation-panel',
      data: {
        title: 'Delete Manpower Requirement?',
        question: 'Are you sure you want to delete this manpower requirement?',
        recordName: requirement.jobRole,
        impact: 'will be removed from Manpower Requirement Details. Requirements with allocations or linked records cannot be deleted.',
      },
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      if (confirmed !== true) return;
      this.deletingRequirementId.set(requirement.id);
      this.http.delete<void>(`/api/v1/admin/manpower/${encodeURIComponent(requirement.id)}`).pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.deletingRequirementId.set(null)),
      ).subscribe({
        next: () => {
          this.notifications.success('Manpower requirement deleted.');
          if (this.viewedRequirement()?.id === requirement.id) {
            this.requirementDetailsRef?.close();
          }
          this.loadWeekData();
        },
        error: error => {
          const message = getManpowerErrorMessage(error, 'Unable to delete the manpower requirement.');
          this.error.set(message);
          this.notifications.error(message);
        },
      });
    });
  }

  publishRoster(): void {
    const overview = this.overview();
    if (!overview || this.publishing()) return;
    this.publishing.set(true);
    this.error.set('');
    this.http.post<PublishRosterResponse>('/api/v1/admin/manpower/roster/publish', {
      from: overview.weekStart,
      to: overview.weekEnd,
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.publishing.set(false)),
    ).subscribe({
      next: result => {
        this.notifications.success(`${result.publishedAssignments} assignment${result.publishedAssignments === 1 ? '' : 's'} published for this week.`);
        this.loadWeekData();
      },
      error: () => this.error.set('Unable to publish the roster.'),
    });
  }

  searchResources(): void {
    this.availabilityPage.set(1);
    this.loadAvailability();
  }

  setSearch(event: Event): void {
    this.searchText.set((event.target as HTMLInputElement).value);
  }

  setAvailabilityFilter(event: Event): void {
    this.availabilityFilter.set((event.target as HTMLSelectElement).value);
  }

  setRecommendationRequirement(event: Event): void {
    this.recommendationRequirementId.set((event.target as HTMLSelectElement).value);
  }

  changePage(offset: number): void {
    const next = this.availabilityPage() + offset;
    if (next < 1 || next > this.pageCount()) return;
    this.availabilityPage.set(next);
    this.loadAvailability();
  }

  assignmentsFor(employeeId: string, date: string): RosterAssignment[] {
    return this.weeklyAssignments().filter(assignment =>
      assignment.employeeId === employeeId &&
      this.overlaps(assignment.startDate, assignment.endDate, date, date),
    );
  }

  isAllocated(resource: ManpowerResource, weekStart: string): boolean {
    return this.allocationCountFor(resource, weekStart) > 0;
  }

  allocationCountFor(resource: ManpowerResource, weekStart: string): number {
    const weekEnd = this.addDays(weekStart, 6);
    return resource.assignments.filter(assignment =>
      this.overlaps(assignment.startDate, assignment.endDate, weekStart, weekEnd),
    ).length;
  }

  availabilityCellLabel(resource: ManpowerResource, weekStart: string): string {
    const allocations = this.allocationCountFor(resource, weekStart);
    if (allocations > 1) return 'Review';
    if (allocations === 1) return 'Assigned';
    if (resource.availabilityStatus === 'Available') return 'Open';

    const statusLabels: Record<string, string> = {
      'On Leave': 'Leave',
      'Awaiting joining': 'Joining',
      'Verification pending': 'Pending',
    };
    return statusLabels[resource.availabilityStatus] ?? resource.availabilityStatus;
  }

  availabilityCellTitle(resource: ManpowerResource, weekStart: string): string {
    const weekEnd = this.addDays(weekStart, 6);
    const assignment = resource.assignments.find(item =>
      this.overlaps(item.startDate, item.endDate, weekStart, weekEnd),
    );
    if (assignment) {
      return `${assignment.status}: ${assignment.clientName} · ${assignment.jobRole}`;
    }

    return resource.availabilityStatus === 'Available'
      ? 'Available for assignment'
      : resource.availabilityStatus;
  }

  initials(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  }

  weekRangeLabel(): string {
    const start = this.parseDate(this.weekStart());
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    const formatter = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });
    return `${formatter.format(start)} – ${formatter.format(end)}`;
  }

  displayDate(date: string): string {
    return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' })
      .format(this.parseDate(date));
  }

  private loadClients(): void {
    this.clientsService.search().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: clients => this.clients.set(
        clients.filter(client => client.registrationStatus === 'Approved' && client.isActive),
      ),
      error: () => this.error.set('Unable to load approved clients.'),
    });
  }

  private loadWeekData(): void {
    this.loading.set(true);
    this.error.set('');
    this.http.get<ManpowerOverview>('/api/v1/admin/manpower/overview', {
      params: { weekStart: this.weekStart() },
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loading.set(false)),
    ).subscribe({
      next: overview => {
        this.overview.set({
          ...overview,
          weekStart: overview?.weekStart || this.weekStart(),
          weekEnd: overview?.weekEnd || this.weekStart(),
          requirements: Array.isArray(overview?.requirements) ? overview.requirements : [],
          assignments: Array.isArray(overview?.assignments) ? overview.assignments : [],
        });
        if (!this.recommendationRequirementId() && this.allocatableRequirements().length) {
          this.recommendationRequirementId.set(this.allocatableRequirements()[0].id);
        }
      },
      error: () => this.error.set('Unable to load manpower requirements and roster.'),
    });
    this.loadAvailability();
  }

  private loadAvailability(): void {
    this.http.get<AvailabilityPage>('/api/v1/admin/manpower/availability', {
      params: {
        weekStart: this.weekStart(),
        search: this.searchText().trim(),
        page: String(this.availabilityPage()),
        pageSize: '50',
      },
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: page => this.availability.set({
        ...page,
        items: Array.isArray(page?.items) ? page.items : [],
        page: page?.page ?? 1,
        pageSize: page?.pageSize ?? 50,
        totalCount: page?.totalCount ?? 0,
      }),
      error: () => this.error.set('Unable to load employee availability.'),
    });
  }

  private fitScore(resource: ManpowerResource, requirement: ManpowerRequirement): number {
    const roleTerms = requirement.jobRole.toLowerCase().split(/[^a-z0-9]+/).filter(term => term.length > 2);
    const skills = (resource.skills ?? '').toLowerCase();
    const roleMatch = roleTerms.some(term => skills.includes(term) ||
      (resource.designation ?? '').toLowerCase().includes(term));
    const skillScore = roleMatch ? 40 : 0;
    const experienceScore = requirement.requiredExperienceYears == null
      ? 20
      : (resource.experienceYears ?? 0) >= requirement.requiredExperienceYears ? 30 : 0;
    const locationScore = resource.location?.trim().toLowerCase() === requirement.workLocation.trim().toLowerCase()
      ? 20
      : 0;
    return skillScore + experienceScore + locationScore + 10;
  }

  private overlaps(
    assignmentStart: string | undefined,
    assignmentEnd: string | undefined,
    rangeStart: string,
    rangeEnd: string,
  ): boolean {
    return (!assignmentStart || assignmentStart <= rangeEnd) &&
      (!assignmentEnd || assignmentEnd >= rangeStart);
  }

  private addDays(value: string, days: number): string {
    const date = this.parseDate(value);
    date.setDate(date.getDate() + days);
    return this.toDateInput(date);
  }

  private startOfWeek(date: Date): Date {
    const mondayOffset = (date.getDay() + 6) % 7;
    const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    monday.setDate(monday.getDate() - mondayOffset);
    return monday;
  }

  private parseDate(value: string): Date {
    const [year, month, day] = value.slice(0, 10).split('-').map(Number);
    return new Date(year, month - 1, day);
  }

  private toDateInput(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
