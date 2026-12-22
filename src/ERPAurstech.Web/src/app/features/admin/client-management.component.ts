import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, TemplateRef, ViewChild, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AdminClient, AdminClientHistory } from '../../core/admin-clients.models';
import { AdminClientsService } from '../../core/admin-clients.service';
import { AppDatePipe } from '../../core/app-date.pipe';
import { NotificationService } from '../../core/notification.service';

const maxDocumentCount = 5;
const maxDocumentSize = 10 * 1024 * 1024;
const maxTotalDocumentSize = 25 * 1024 * 1024;
const allowedDocumentExtensions = new Set(['.pdf', '.png', '.jpg', '.jpeg']);

function getCreateErrorMessage(error: unknown): string {
  const fallback = 'Unable to create the client.';
  if (!(error instanceof HttpErrorResponse)) return fallback;
  if (error.status === 0) return 'Cannot reach the server. Check your connection and try again.';
  if (error.status === 401) return 'Your session has expired. Sign in again, then retry.';
  if (error.status === 403) return 'You do not have permission to create clients.';
  if (error.status >= 500) return fallback;

  const body: unknown = error.error;
  if (typeof body !== 'object' || body === null) return fallback;
  const problem = body as Record<string, unknown>;
  if (typeof problem['detail'] === 'string' && problem['detail'].trim()) {
    return problem['detail'];
  }

  const validationErrors = problem['errors'];
  if (typeof validationErrors === 'object' && validationErrors !== null) {
    const messages = Object.values(validationErrors as Record<string, unknown>)
      .flatMap(value => Array.isArray(value) ? value : [])
      .filter((value): value is string => typeof value === 'string' && value.trim().length > 0);
    if (messages.length) return messages.join(' ');
  }

  if (typeof problem['title'] === 'string' && problem['title'].trim()) {
    return problem['title'];
  }
  return fallback;
}

@Component({
  selector: 'app-client-management',
  imports: [
    AppDatePipe,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatTableModule,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './client-management.component.html',
  styleUrl: './client-management.component.scss',
})
export class ClientManagementComponent {
  @ViewChild('clientEditorDialog') private clientEditorDialog!: TemplateRef<unknown>;
  @ViewChild('clientHistoryDialog') private clientHistoryDialog!: TemplateRef<unknown>;

  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly service = inject(AdminClientsService);
  private readonly notifications = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly createOnly = this.route.snapshot.routeConfig?.path === 'new';
  private clientEditorDialogRef: MatDialogRef<unknown> | null = null;
  protected readonly clients = signal<AdminClient[]>([]);
  protected readonly view = signal<'overview' | 'onboarding' | 'portfolio'>('overview');
  protected readonly search = signal('');
  protected readonly editingId = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly message = signal('');
  protected readonly error = signal('');
  protected readonly historyClient = signal<AdminClient | null>(null);
  protected readonly history = signal<AdminClientHistory[]>([]);
  protected readonly historyLoading = signal(false);
  protected readonly historyError = signal('');
  protected readonly files = signal<File[]>([]);
  protected readonly uploadError = signal('');
  protected readonly maxDocumentCount = maxDocumentCount;
  protected readonly columns = ['company', 'contact', 'email', 'status', 'actions'];
  protected readonly onboardingStages = [
    { title: 'New client request', description: 'Capture the request and verify submitted details.', icon: 'inbox', statuses: ['Draft', 'Submitted'] },
    { title: 'Classifications', description: 'Review the client profile and registration information.', icon: 'fact_check', statuses: ['Under Review'] },
    { title: 'Verify & activate', description: 'Approved clients are ready for downstream services.', icon: 'verified', statuses: ['Approved'] },
  ];
  protected readonly pipelineStages = [
    { title: 'New request', caption: 'Draft or submitted', statuses: ['Draft', 'Submitted'], tone: 'blue-fill' },
    { title: 'In review', caption: 'Under review', statuses: ['Under Review'], tone: 'amber-fill' },
    { title: 'Approved', caption: 'Registration complete', statuses: ['Approved'], tone: 'green-fill' },
    { title: 'Follow-up', caption: 'Rejected or inactive', statuses: ['Rejected', 'Inactive'], tone: 'red-fill' },
  ];
  readonly form = this.fb.group({
    companyName: ['', [Validators.required, Validators.maxLength(200)]],
    contactPersonName: ['', [Validators.required, Validators.maxLength(160)]],
    mobileNumber: ['', [Validators.required, Validators.maxLength(32)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
    companyAddress: ['', [Validators.required, Validators.maxLength(500)]],
    gstNumber: [''],
    businessCategory: ['', Validators.required],
  });

  protected readonly filteredClients = computed(() => {
    const term = this.search().trim().toLowerCase();
    if (!term) return this.clients();
    return this.clients().filter(client =>
      [client.companyName, client.clientCode, client.contactPersonName, client.mobileNumber, client.email]
        .some(value => value?.toLowerCase().includes(term)),
    );
  });

  protected readonly filteredFollowUpClients = computed(() => {
    const term = this.search().trim().toLowerCase();
    const clients = this.clients().filter(client =>
        ['Rejected', 'Inactive'].includes(client.registrationStatus),
    );
    if (!term) return clients;
    return clients.filter(client =>
        [client.companyName, client.clientCode, client.contactPersonName, client.mobileNumber, client.email]
          .some(value => value?.toLowerCase().includes(term)),
    );
  });
  protected readonly activeClients = computed(() =>
    this.clients().filter(client => client.isActive),
  );
  protected readonly approvedClients = computed(() =>
    this.clients().filter(client => client.registrationStatus === 'Approved'),
  );
  protected readonly inProgressClients = computed(() =>
    this.clients().filter(client =>
      ['Draft', 'Submitted', 'Under Review'].includes(client.registrationStatus),
    ),
  );
  protected readonly statusBreakdown = computed(() => {
    const statuses = ['Draft', 'Submitted', 'Under Review', 'Approved', 'Rejected', 'Inactive'];
    return statuses.map(status => ({
      status,
      count: this.clients().filter(client => client.registrationStatus === status).length,
    }));
  });
  constructor() {
    if (this.createOnly) {
      afterNextRender(() => this.openCreate());
    } else {
      this.load();
    }
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    this.service.search(this.search()).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: clients => this.clients.set(clients),
      error: () => this.error.set('Unable to load clients.'),
    });
  }

  updateSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
  }

  clientsForStatuses(statuses: readonly string[]): AdminClient[] {
    return this.filteredClients().filter(client => statuses.includes(client.registrationStatus));
  }

  chartWidth(count: number): number {
    const maximum = Math.max(...this.statusBreakdown().map(item => item.count), 1);
    return count === 0 ? 0 : Math.min(100, Math.max(8, (count / maximum) * 100));
  }

  statusClass(status: string): string {
    switch (status) {
      case 'Approved': return 'status approved';
      case 'Under Review': return 'status reviewing';
      case 'Rejected':
      case 'Inactive': return 'status attention';
      case 'Draft': return 'status draft';
      default: return 'status submitted';
    }
  }

  companyInitials(companyName: string): string {
    return companyName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(word => word[0].toUpperCase())
      .join('');
  }

  openCreate(): void {
    this.error.set('');
    this.editingId.set(null);
    this.form.reset({
      companyName: '',
      contactPersonName: '',
      mobileNumber: '',
      email: '',
      companyAddress: '',
      gstNumber: '',
      businessCategory: '',
    });
    this.files.set([]);
    this.uploadError.set('');
    this.openEditorDialog();
  }

  openEdit(client: AdminClient): void {
    this.error.set('');
    this.files.set([]);
    this.uploadError.set('');
    this.editingId.set(client.id);
    this.form.reset({
      companyName: client.companyName,
      contactPersonName: client.contactPersonName,
      mobileNumber: client.mobileNumber,
      email: client.email,
      companyAddress: client.companyAddress,
      gstNumber: client.gstNumber ?? '',
      businessCategory: client.businessCategory ?? '',
    });
    this.openEditorDialog();
  }

  closeEditor(): void {
    this.clientEditorDialogRef?.close();
  }

  private openEditorDialog(): void {
    this.clientEditorDialogRef = this.dialog.open(this.clientEditorDialog, {
      ariaLabelledBy: 'client-editor-title',
      width: 'min(900px, calc(100vw - 32px))',
      maxWidth: '94vw',
      maxHeight: '90vh',
      panelClass: 'client-editor-dialog',
    });
    const dialogRef = this.clientEditorDialogRef;
    dialogRef.afterClosed().subscribe(() => {
      if (this.clientEditorDialogRef === dialogRef) {
        this.clientEditorDialogRef = null;
        this.editingId.set(null);
        this.files.set([]);
        this.uploadError.set('');
        this.form.reset({
          companyName: '',
          contactPersonName: '',
          mobileNumber: '',
          email: '',
          companyAddress: '',
          gstNumber: '',
          businessCategory: '',
        });
        this.error.set('');
      }
      if (this.createOnly) {
        void this.router.navigate(['/registrations']);
      }
    });
  }

  setFiles(event: Event): void {
    const input = event.target as HTMLInputElement;
    const selected = Array.from(input.files ?? []);
    input.value = '';
    if (selected.length === 0) return;

    const combined = [...this.files(), ...selected];
    const unsupported = selected.find(file => {
      const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
      return !allowedDocumentExtensions.has(extension);
    });
    if (unsupported) {
      this.uploadError.set(`${unsupported.name} is not supported. Choose a PDF, PNG, or JPEG file.`);
      return;
    }

    const invalidSize = selected.find(file => file.size === 0 || file.size > maxDocumentSize);
    if (invalidSize) {
      this.uploadError.set(`${invalidSize.name} must be between 1 byte and 10 MB.`);
      return;
    }

    if (combined.length > maxDocumentCount) {
      this.uploadError.set('You can upload up to five company documents.');
      return;
    }
    if (combined.reduce((total, file) => total + file.size, 0) > maxTotalDocumentSize) {
      this.uploadError.set('The combined document size cannot exceed 25 MB.');
      return;
    }

    this.files.set(combined);
    this.uploadError.set('');
  }

  removeFile(index: number): void {
    this.files.update(files => files.filter((_, fileIndex) => fileIndex !== index));
    this.uploadError.set('');
  }

  formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} bytes`;
    if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  save(): void {
    if (this.form.invalid || this.uploadError()) return;
    this.loading.set(true);
    const value = this.form.getRawValue();
    if (this.editingId()) {
      this.service.update(this.editingId()!, value).pipe(finalize(() => this.loading.set(false))).subscribe({
        next: () => {
          this.notifications.success('Client details updated.');
          this.clientEditorDialogRef?.close();
          this.load();
        },
        error: () => this.error.set('Unable to update the client.'),
      });
    } else {
      this.service.create(value, this.files()).pipe(finalize(() => this.loading.set(false))).subscribe({
        next: result => {
          this.message.set(`Client created and submitted for Admin approval. Temporary password: ${result.temporaryPassword}`);
          this.notifications.success('Client created. Copy the temporary password shown on screen.');
          this.clientEditorDialogRef?.close();
          if (!this.createOnly) this.load();
        },
        error: error => this.error.set(getCreateErrorMessage(error)),
      });
    }
  }

  toggleActive(client: AdminClient): void {
    const operation = client.isActive
      ? this.service.deactivate(client.id)
      : this.service.activate(client.id);
    operation.subscribe({
      next: () => {
        this.notifications.success(`Client ${client.isActive ? 'deactivated' : 'activated'}.`);
        this.load();
      },
      error: () => this.error.set('Unable to change client status.'),
    });
  }

  viewHistory(client: AdminClient): void {
    this.historyClient.set(client);
    this.history.set([]);
    this.historyLoading.set(true);
    this.historyError.set('');
    this.dialog.open(this.clientHistoryDialog, {
      ariaLabelledBy: 'client-history-title',
      width: 'min(780px, calc(100vw - 32px))',
      maxWidth: '94vw',
      maxHeight: '90vh',
      panelClass: 'client-history-dialog',
    });
    this.service.getHistory(client.id).pipe(finalize(() => this.historyLoading.set(false))).subscribe({
      next: history => this.history.set(history),
      error: () => this.historyError.set('Unable to load client history. Please try again.'),
    });
  }
}
