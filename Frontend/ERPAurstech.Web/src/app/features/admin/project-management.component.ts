import { Component, DestroyRef, computed, inject, signal, TemplateRef, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { AppDateInputComponent } from '../../core/app-date-input.component';
import { AppDatePipe } from '../../core/app-date.pipe';
import { DeleteConfirmationDialogComponent } from '../../core/delete-confirmation-dialog.component';
import { NotificationService } from '../../core/notification.service';
import { DecimalPipe } from '@angular/common';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';

interface ProjectClientOption {
  id: string;
  name: string;
}

interface ProjectEmployeeOption {
  id: string;
  employeeCode: string;
  name: string;
  departmentName: string | null;
  designationName: string | null;
}

interface ProjectRecord {
  id: string;
  projectCode: string;
  projectName: string;
  clientId: string;
  clientName: string;
  projectManagerId: string | null;
  projectManagerName: string | null;
  projectType: string | null;
  status: string;
  startDate: string | null;
  endDate: string | null;
  budget: number | null;
  billingType: string | null;
  billingCycle: string | null;
  description: string | null;
  teamCount: number;
}

function getProjectErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof HttpErrorResponse)) return fallback;
  const body: unknown = error.error;
  if (typeof body === 'object' && body !== null) {
    const message = (body as Record<string, unknown>)['error'];
    if (typeof message === 'string' && message.trim()) return message;
  }
  return fallback;
}

@Component({
  selector: 'app-project-management',
  standalone: true,
  imports: [
    ReactiveFormsModule, MatButtonModule, MatDialogModule, MatIconModule, MatFormFieldModule,
    MatInputModule, MatSelectModule, AppDateInputComponent, AppDatePipe, DecimalPipe,
    SearchableDropdownModule,
  ],
  templateUrl: './project-management.component.html',
  styleUrl: './project-management.component.scss',
})
export class ProjectManagementComponent {
  @ViewChild('projectEditor') private projectEditor!: TemplateRef<unknown>;
  @ViewChild('projectDetails') private projectDetails!: TemplateRef<unknown>;

  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly dialog = inject(MatDialog);
  private readonly notifications = inject(NotificationService);
  protected editorRef: MatDialogRef<unknown> | null = null;
  protected detailsRef: MatDialogRef<unknown> | null = null;

  protected readonly projects = signal<ProjectRecord[]>([]);
  protected readonly dashboard = signal<any>({});
  protected readonly options = signal<{ clients: ProjectClientOption[]; employees: ProjectEmployeeOption[] }>({ clients: [], employees: [] });
  protected readonly details = signal<any | null>(null);
  protected readonly activeDetailsTab = signal('Overview');
  protected readonly loading = signal(true);
  protected readonly search = signal('');
  protected readonly clientFilter = signal('');
  protected readonly statusFilter = signal('');
  protected readonly managerFilter = signal('');
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = signal(10);
  protected readonly editingId = signal<string | null>(null);
  private projectsRequestId = 0;

  protected readonly filteredProjects = computed(() => {
    const query = this.search().trim().toLowerCase();
    return this.projects().filter(project =>
      (!query || [project.projectName, project.projectCode, project.clientName, project.projectManagerName]
        .some(value => String(value ?? '').toLowerCase().includes(query))) &&
      (!this.clientFilter() || project.clientId === this.clientFilter()) &&
      (!this.statusFilter() || project.status === this.statusFilter()) &&
      (!this.managerFilter() || project.projectManagerId === this.managerFilter()),
    );
  });

  protected readonly visibleProjects = computed(() => {
    const start = this.pageIndex() * this.pageSize();
    return this.filteredProjects().slice(start, start + this.pageSize());
  });
  protected readonly projectPageCount = computed(() =>
    Math.max(1, Math.ceil(this.filteredProjects().length / this.pageSize())),
  );
  protected readonly projectRangeLabel = computed(() => {
    const totalCount = this.filteredProjects().length;
    if (totalCount === 0) return 'Showing 0 of 0 results';
    const firstItem = this.pageIndex() * this.pageSize() + 1;
    const lastItem = Math.min(firstItem + this.pageSize() - 1, totalCount);
    return `Showing ${firstItem}–${lastItem} of ${totalCount} results`;
  });

  protected readonly upcomingProjects = computed(() =>
    this.projects().filter(project =>
      !!project.startDate && project.status !== 'Completed' && project.status !== 'Cancelled'
      && project.startDate >= new Date().toISOString().slice(0, 10),
    ).length,
  );
  protected readonly totalProjectBudget = computed(() =>
    this.projects().reduce((sum, project) => sum + Number(project.budget || 0), 0),
  );
  protected readonly nearDeadlineProjects = computed(() => {
    const today = new Date();
    const horizon = new Date(today);
    horizon.setDate(horizon.getDate() + 30);
    const end = horizon.toISOString().slice(0, 10);
    const start = today.toISOString().slice(0, 10);
    return this.projects().filter(project =>
      !!project.endDate && project.status !== 'Completed' && project.status !== 'Cancelled'
      && project.endDate >= start && project.endDate <= end,
    ).length;
  });

  protected readonly form = this.fb.group({
    projectName: ['', Validators.required],
    projectCode: ['', Validators.required],
    clientId: ['', Validators.required],
    projectManagerId: [''],
    projectType: [''],
    status: ['Draft', Validators.required],
    startDate: [''],
    endDate: [''],
    budget: [null as number | null],
    billingType: [''],
    billingCycle: [''],
    description: [''],
  });

  private projectCodeManuallyEdited = false;

  protected readonly teamForm = this.fb.group({
    employeeId: ['', Validators.required],
    projectRole: [''],
    allocationPercentage: [100, [Validators.required, Validators.min(1), Validators.max(100)]],
    startDate: [''],
    endDate: [''],
  });

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.http.get<any>('/api/v1/admin/projects/dashboard').pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: value => this.dashboard.set(value),
    });
    this.http.get<any>('/api/v1/admin/projects/options').pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: value => this.options.set(value),
    });
    this.loadProjects(this.clientFilter());
  }

  private loadProjects(clientId: string): void {
    const requestId = ++this.projectsRequestId;
    const params = clientId ? new HttpParams().set('clientId', clientId) : new HttpParams();
    this.loading.set(true);
    this.http.get<ProjectRecord[]>('/api/v1/admin/projects', { params }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: value => {
        if (requestId !== this.projectsRequestId) return;
        this.projects.set(value);
        this.loading.set(false);
      },
      error: () => {
        if (requestId !== this.projectsRequestId) return;
        this.loading.set(false);
        this.notifications.error('Projects could not be loaded.');
      },
    });
  }

  protected openCreate(): void {
    this.editingId.set(null);
    this.projectCodeManuallyEdited = false;
    this.form.reset({ status: 'Draft', budget: null });
    this.generateProjectCode();
    this.openEditorDialog();
  }

  protected projectCodeChanged(code: string): void {
    this.projectCodeManuallyEdited = String(code ?? '').trim().length > 0;
  }

  protected projectNameChanged(): void {
    if (!this.projectCodeManuallyEdited) this.generateProjectCode();
  }

  protected clientChanged(clientId: string): void {
    if (!this.projectCodeManuallyEdited) this.generateProjectCode();
  }

  private generateProjectCode(): void {
    if (this.editingId()) return;
    const projectName = String(this.form.controls.projectName.value ?? '').trim();
    const clientId = String(this.form.controls.clientId.value ?? '').trim();
    const client = this.options().clients.find(item => item.id === clientId);
    if (!projectName || !client) {
      this.form.controls.projectCode.setValue('');
      return;
    }
    const initials = (value: string) =>
      value.split(/[\s_-]+/).filter(Boolean).map(part => part[0]).join('').toUpperCase().slice(0, 4);
    const clientCode = initials(String(client.name || 'CL'));
    const projectCode = initials(projectName);
    const sequence = String(this.projects().length + 1).padStart(3, '0');
    this.form.controls.projectCode.setValue(`${clientCode}-${projectCode}-${sequence}`);
  }

  protected openEdit(project: ProjectRecord): void {
    this.editingId.set(project.id);
    this.projectCodeManuallyEdited = true;
    this.form.reset({
      projectName: project.projectName,
      projectCode: project.projectCode,
      clientId: project.clientId,
      projectManagerId: project.projectManagerId || '',
      projectType: project.projectType || '',
      status: project.status,
      startDate: project.startDate || '',
      endDate: project.endDate || '',
      budget: project.budget,
      billingType: project.billingType || '',
      billingCycle: project.billingCycle || '',
      description: project.description || '',
    });
  }

  protected cancelEdit(): void {
    this.editingId.set(null);
    this.form.reset({ status: 'Draft', budget: null });
  }

  private openEditorDialog(): void {
    this.editorRef = this.dialog.open(this.projectEditor, {
      ariaLabelledBy: 'project-editor-title',
      width: 'min(960px, 94vw)',
      maxWidth: '94vw',
      maxHeight: '92vh',
      panelClass: 'project-editor-dialog',
    });
  }

  protected save(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const body = this.form.getRawValue();
    const code = String(body.projectCode ?? '').trim();
    const duplicate = this.projects().some(project =>
      project.projectCode.trim().toLowerCase() === code.toLowerCase()
      && project.id !== this.editingId(),
    );
    if (duplicate) {
      this.notifications.error('Project code already exists.');
      return;
    }
    const id = this.editingId();
    const request = id
      ? this.http.put(`/api/v1/admin/projects/${encodeURIComponent(id)}`, body)
      : this.http.post('/api/v1/admin/projects', body);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.notifications.success(id ? 'Project updated.' : 'Project created.');
        if (id) {
          this.editingId.set(null);
          this.refreshProjectDetails(id);
        } else {
          this.editorRef?.close();
          this.load();
        }
      },
      error: error => this.notifications.error(getProjectErrorMessage(error, 'Project could not be saved.')),
    });
  }

  protected deleteProject(project: ProjectRecord): void {
    this.dialog.open(DeleteConfirmationDialogComponent, {
      width: 'min(440px, calc(100vw - 32px))',
      maxWidth: 'calc(100vw - 32px)',
      autoFocus: false,
      panelClass: 'app-delete-confirmation-panel',
      data: {
        title: 'Delete Project?',
        question: 'Are you sure you want to delete this project?',
        recordName: project.projectName,
        impact: 'will be removed with its project team assignments, tasks, documents, milestones, and activity history.',
      },
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      if (confirmed === true) this.performProjectDelete(project);
    });
  }

  private performProjectDelete(project: ProjectRecord): void {
    this.http.delete(`/api/v1/admin/projects/${encodeURIComponent(project.id)}`)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.notifications.success('Project deleted.');
          if (this.details()?.id === project.id) {
            this.detailsRef?.close();
          }
          this.load();
        },
        error: error => this.notifications.error(getProjectErrorMessage(error, 'Project could not be deleted.')),
      });
  }

  protected viewDetails(project: ProjectRecord): void {
    this.http.get<any>(`/api/v1/admin/projects/${encodeURIComponent(project.id)}`)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: value => {
          this.editingId.set(null);
          this.details.set(value);
          this.activeDetailsTab.set('Overview');
          this.teamForm.reset({ allocationPercentage: 100 });
          this.detailsRef = this.dialog.open(this.projectDetails, {
            ariaLabelledBy: 'project-details-title',
            width: 'min(1180px, 96vw)',
            maxWidth: '96vw',
            maxHeight: '92vh',
            panelClass: ['app-details-dialog-panel', 'project-details-dialog'],
          });
          const detailsRef = this.detailsRef;
          detailsRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
            if (this.detailsRef === detailsRef) {
              this.detailsRef = null;
              this.details.set(null);
              this.editingId.set(null);
            }
          });
        },
        error: error => this.notifications.error(getProjectErrorMessage(error, 'Project details could not be loaded.')),
      });
  }

  protected assignTeam(): void {
    const projectId = this.details()?.id;
    if (!projectId || this.teamForm.invalid) { this.teamForm.markAllAsTouched(); return; }
    this.http.post(`/api/v1/admin/projects/${encodeURIComponent(projectId)}/team`, this.teamForm.getRawValue())
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.teamForm.reset({ allocationPercentage: 100 });
          this.notifications.success('Employee assigned.');
          this.refreshProjectDetails(projectId);
        },
        error: error => this.notifications.error(getProjectErrorMessage(error, 'Employee could not be assigned.')),
      });
  }

  protected removeTeam(teamId: string): void {
    const projectId = this.details()?.id;
    if (!projectId) return;
    this.http.delete(`/api/v1/admin/projects/${encodeURIComponent(projectId)}/team/${encodeURIComponent(teamId)}`)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.notifications.success('Employee removed from the project.');
          this.refreshProjectDetails(projectId);
        },
        error: error => this.notifications.error(getProjectErrorMessage(error, 'Employee could not be removed from the project.')),
      });
  }

  private refreshProjectDetails(projectId: string): void {
    this.load();
    this.http.get<any>(`/api/v1/admin/projects/${encodeURIComponent(projectId)}`)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: value => this.details.set(value),
        error: error => this.notifications.error(getProjectErrorMessage(error, 'Project team could not be refreshed.')),
      });
  }

  protected setSearch(value: string): void { this.search.set(value); this.pageIndex.set(0); }
  protected setClientFilter(value: string): void {
    this.clientFilter.set(value);
    this.pageIndex.set(0);
    this.loadProjects(value);
  }
  protected setStatusFilter(value: string): void { this.statusFilter.set(value); this.pageIndex.set(0); }
  protected setManagerFilter(value: string): void { this.managerFilter.set(value); this.pageIndex.set(0); }
  protected changePageSize(event: Event): void {
    const pageSize = Number((event.target as HTMLSelectElement).value);
    if (![10, 25, 50].includes(pageSize)) return;
    this.pageSize.set(pageSize);
    this.pageIndex.set(0);
  }
  protected previousPage(): void {
    if (this.pageIndex() === 0) return;
    this.pageIndex.update(index => index - 1);
  }
  protected nextPage(): void {
    if (this.pageIndex() + 1 >= this.projectPageCount()) return;
    this.pageIndex.update(index => index + 1);
  }

  protected exportCsv(): void {
    const header = ['Project Code', 'Project Name', 'Client', 'Manager', 'Status', 'Start Date', 'End Date', 'Budget'];
    const rows = this.filteredProjects().map(project => [
      project.projectCode, project.projectName, project.clientName, project.projectManagerName || '',
      project.status, project.startDate || '', project.endDate || '', String(project.budget ?? ''),
    ]);
    const csv = [header, ...rows].map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'projects.csv';
    link.click();
    URL.revokeObjectURL(url);
  }
}
