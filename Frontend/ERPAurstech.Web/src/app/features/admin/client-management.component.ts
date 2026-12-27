import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, TemplateRef, ViewChild, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';
import { MatTableModule } from '@angular/material/table';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import {
  AdminClient,
  AdminClientDocumentUploads,
  AdminClientHistory,
  AdminClientRequest,
} from '../../core/admin-clients.models';
import { AdminClientsService } from '../../core/admin-clients.service';
import { AppDatePipe } from '../../core/app-date.pipe';
import { DeleteConfirmationDialogComponent } from '../../core/delete-confirmation-dialog.component';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { CountryOption, DistrictOption, StateOption } from '../../core/employee-crm.models';
import { NotificationService } from '../../core/notification.service';

const maxDocumentCount = 5;
const identityDocumentMaxSize = 2 * 1024 * 1024;
const otherDocumentMaxSize = 5 * 1024 * 1024;
const maxTotalDocumentSize = 25 * 1024 * 1024;
const allowedDocumentExtensions = new Set(['.pdf', '.png', '.jpg', '.jpeg']);

function getClientOperationErrorMessage(
  error: unknown,
  operation: 'create' | 'update' | 'delete',
): string {
  const fallback = `Unable to ${operation} the client.`;
  if (!(error instanceof HttpErrorResponse)) return fallback;
  if (error.status === 0) return 'Cannot reach the server. Check your connection and try again.';
  if (error.status === 401) return 'Your session has expired. Sign in again, then retry.';
  if (error.status === 403) return `You do not have permission to ${operation} clients.`;
  if (error.status >= 500) return fallback;

  const body: unknown = error.error;
  if (typeof body !== 'object' || body === null) return fallback;
  const problem = body as Record<string, unknown>;
  if (typeof problem['detail'] === 'string' && problem['detail'].trim()) {
    return problem['detail'];
  }
  if (typeof problem['error'] === 'string' && problem['error'].trim()) {
    return problem['error'];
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
    SearchableDropdownModule,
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
  @ViewChild('clientDetailsDialog') private clientDetailsDialog!: TemplateRef<unknown>;

  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly service = inject(AdminClientsService);
  private readonly employeeCrm = inject(EmployeeCrmService);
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
  protected readonly selectedClient = signal<AdminClient | null>(null);
  protected readonly deletingClientId = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly message = signal('');
  protected readonly error = signal('');
  protected readonly historyClient = signal<AdminClient | null>(null);
  protected readonly history = signal<AdminClientHistory[]>([]);
  protected readonly historyLoading = signal(false);
  protected readonly historyError = signal('');
  protected readonly countries = signal<CountryOption[]>([]);
  protected readonly states = signal<StateOption[]>([]);
  protected readonly districts = signal<DistrictOption[]>([]);
  protected readonly locationError = signal('');
  protected readonly panCardFile = signal<File | null>(null);
  protected readonly aadhaarCardFile = signal<File | null>(null);
  protected readonly otherDocuments = signal<File[]>([]);
  protected readonly uploadError = signal('');
  protected readonly columns = ['company', 'contact', 'email', 'status', 'actions'];
  protected readonly isClientEditRow = (_index: number, client: AdminClient): boolean =>
    this.editingId() === client.id;
  protected readonly isClientDataRow = (_index: number, client: AdminClient): boolean =>
    this.editingId() !== client.id;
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
    countryId: ['', Validators.required],
    stateId: ['', Validators.required],
    districtId: ['', Validators.required],
    presentAddress: ['', [Validators.required, Validators.maxLength(500)]],
    clientId: ['Assigned after saving'],
    clientCode: ['Assigned after saving'],
    registrationStatus: ['Submitted'],
    registeredAt: ['Set when submitted'],
    updatedAt: ['—'],
    assignedReviewerName: ['Not assigned'],
    assignedReviewerUserId: ['Not assigned'],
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
    this.form.controls.stateId.disable();
    this.form.controls.districtId.disable();
    this.loadCountries();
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
    this.locationError.set('');
    this.form.reset({
      companyName: '',
      contactPersonName: '',
      mobileNumber: '',
      email: '',
      companyAddress: '',
      gstNumber: '',
      businessCategory: '',
      countryId: this.defaultCountryId(),
      stateId: '',
      districtId: '',
      presentAddress: '',
      ...this.systemManagedValues(),
    });
    this.form.controls.stateId.disable();
    this.form.controls.districtId.disable();
    this.clearDocuments();
    this.uploadError.set('');
    if (this.form.controls.countryId.value) {
      this.onCountryChange(this.form.controls.countryId.value);
    }
    this.openEditorDialog();
  }

  openEdit(client: AdminClient): void {
    this.error.set('');
    this.view.set('portfolio');
    this.locationError.set('');
    this.clearDocuments();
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
      countryId: client.countryId ?? '',
      stateId: client.stateId ?? '',
      districtId: client.districtId ?? '',
      presentAddress: client.presentAddress ?? '',
      ...this.systemManagedValues(client),
    });
    this.form.controls.stateId.disable();
    this.form.controls.districtId.disable();
    if (client.countryId) {
      this.loadStates(client.countryId, client.stateId ?? '', client.districtId ?? '');
    }
  }

  cancelInlineEdit(): void {
    this.editingId.set(null);
    this.error.set('');
    this.clearDocuments();
  }

  private loadCountries(): void {
    this.employeeCrm.getCountries().subscribe({
      next: countries => {
        this.countries.set(countries);
        if (!this.form.controls.countryId.value) {
          const defaultCountryId = this.defaultCountryId();
          if (defaultCountryId) this.onCountryChange(defaultCountryId);
        }
      },
      error: () => this.locationError.set('Unable to load countries. Try again before saving.'),
    });
  }

  private defaultCountryId(): string {
    return this.countries().find(country => country.name.toLowerCase() === 'india')?.id ?? '';
  }

  onCountryChange(countryId: string): void {
    this.locationError.set('');
    this.states.set([]);
    this.districts.set([]);
    this.form.patchValue({ countryId, stateId: '', districtId: '' });
    this.form.controls.stateId.disable();
    this.form.controls.districtId.disable();
    if (countryId) this.loadStates(countryId);
  }

  private loadStates(countryId: string, selectedStateId = '', selectedDistrictId = ''): void {
    this.employeeCrm.getStates(countryId).subscribe({
      next: states => {
        if (this.form.controls.countryId.value !== countryId) return;
        this.states.set(states);
        if (states.length) this.form.controls.stateId.enable();
        if (selectedStateId) this.loadDistricts(selectedStateId, selectedDistrictId);
      },
      error: () => this.locationError.set('Unable to load states for the selected country.'),
    });
  }

  onStateChange(stateId: string): void {
    this.locationError.set('');
    this.districts.set([]);
    this.form.patchValue({ stateId, districtId: '' });
    this.form.controls.districtId.disable();
    if (stateId) this.loadDistricts(stateId);
  }

  private loadDistricts(stateId: string, selectedDistrictId = ''): void {
    this.employeeCrm.getDistricts(stateId).subscribe({
      next: districts => {
        if (this.form.controls.stateId.value !== stateId) return;
        this.districts.set(districts);
        if (districts.length) this.form.controls.districtId.enable();
        if (selectedDistrictId) this.form.controls.districtId.setValue(selectedDistrictId);
      },
      error: () => this.locationError.set('Unable to load districts for the selected state.'),
    });
  }

  private systemManagedValues(client?: AdminClient) {
    return {
      clientId: client?.id ?? 'Assigned after saving',
      clientCode: client?.clientCode ?? 'Assigned after saving',
      registrationStatus: client?.registrationStatus ?? 'Submitted',
      registeredAt: client?.createdAt ?? 'Set when submitted',
      updatedAt: client?.updatedAt ?? '—',
      assignedReviewerName: client?.assignedReviewerName ?? 'Not assigned',
      assignedReviewerUserId: client?.assignedReviewerUserId ?? 'Not assigned',
    };
  }

  closeEditor(): void {
    this.clientEditorDialogRef?.close();
  }

  private openEditorDialog(): void {
    this.clientEditorDialogRef = this.dialog.open(this.clientEditorDialog, {
      ariaLabelledBy: 'client-editor-title',
      width: 'min(1100px, calc(100vw - 32px))',
      maxWidth: '94vw',
      maxHeight: '90vh',
      panelClass: 'client-editor-dialog',
    });
    const dialogRef = this.clientEditorDialogRef;
    dialogRef.afterClosed().subscribe(() => {
      if (this.clientEditorDialogRef === dialogRef) {
        this.clientEditorDialogRef = null;
        this.editingId.set(null);
        this.clearDocuments();
        this.uploadError.set('');
        this.form.reset({
          companyName: '',
          contactPersonName: '',
          mobileNumber: '',
          email: '',
          companyAddress: '',
          gstNumber: '',
          businessCategory: '',
          countryId: this.defaultCountryId(),
          stateId: '',
          districtId: '',
          presentAddress: '',
          ...this.systemManagedValues(),
        });
        this.form.controls.stateId.disable();
        this.form.controls.districtId.disable();
        this.error.set('');
      }
      if (this.createOnly) {
        void this.router.navigate(['/registrations']);
      }
    });
  }

  private clearDocuments(): void {
    this.panCardFile.set(null);
    this.aadhaarCardFile.set(null);
    this.otherDocuments.set([]);
  }

  private selectedDocuments(): AdminClientDocumentUploads {
    return {
      panCard: this.panCardFile(),
      aadhaarCard: this.aadhaarCardFile(),
      otherDocuments: this.otherDocuments(),
    };
  }

  setDocument(event: Event, type: 'panCard' | 'aadhaarCard' | 'otherDocuments'): void {
    const input = event.target as HTMLInputElement;
    const selected = Array.from(input.files ?? []);
    input.value = '';
    if (selected.length === 0) return;

    const unsupported = selected.find(file => {
      const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
      return !allowedDocumentExtensions.has(extension);
    });
    if (unsupported) {
      this.uploadError.set(`${unsupported.name} is not supported. Choose a PDF, PNG, or JPEG file.`);
      return;
    }

    const maxSize = type === 'otherDocuments' ? otherDocumentMaxSize : identityDocumentMaxSize;
    const invalidSize = selected.find(file => file.size === 0 || file.size > maxSize);
    if (invalidSize) {
      this.uploadError.set(
        `${invalidSize.name} must be between 1 byte and ${Math.floor(maxSize / 1024 / 1024)} MB.`,
      );
      return;
    }

    const panCard = type === 'panCard' ? selected[0] : this.panCardFile();
    const aadhaarCard = type === 'aadhaarCard' ? selected[0] : this.aadhaarCardFile();
    const otherDocuments = type === 'otherDocuments' ? [...this.otherDocuments(), ...selected] : this.otherDocuments();
    const totalCount = (panCard ? 1 : 0) + (aadhaarCard ? 1 : 0) + otherDocuments.length;
    if (totalCount > maxDocumentCount || otherDocuments.length > 3) {
      this.uploadError.set('You can upload one PAN card, one Aadhaar card, and up to three other documents.');
      return;
    }
    const totalSize = [panCard, aadhaarCard, ...otherDocuments]
      .filter((file): file is File => file !== null)
      .reduce((total, file) => total + file.size, 0);
    if (totalSize > maxTotalDocumentSize) {
      this.uploadError.set('The combined document size cannot exceed 25 MB.');
      return;
    }

    if (type === 'panCard') this.panCardFile.set(selected[0]);
    else if (type === 'aadhaarCard') this.aadhaarCardFile.set(selected[0]);
    else this.otherDocuments.set(otherDocuments);
    this.uploadError.set('');
  }

  removeOtherDocument(index: number): void {
    this.otherDocuments.update(files => files.filter((_, fileIndex) => fileIndex !== index));
    this.uploadError.set('');
  }

  formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} bytes`;
    if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  save(): void {
    const values = this.form.getRawValue();
    if (
      this.form.invalid ||
      !values.countryId ||
      !values.stateId ||
      !values.districtId ||
      this.uploadError()
    ) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    const request: AdminClientRequest = {
      companyName: values.companyName,
      contactPersonName: values.contactPersonName,
      mobileNumber: values.mobileNumber,
      email: values.email,
      companyAddress: values.companyAddress,
      presentAddress: values.presentAddress,
      countryId: values.countryId,
      stateId: values.stateId,
      districtId: values.districtId,
      gstNumber: values.gstNumber,
      businessCategory: values.businessCategory,
    };
    if (this.editingId()) {
      const clientId = this.editingId()!;
      this.service.update(clientId, request).pipe(finalize(() => this.loading.set(false))).subscribe({
        next: updatedClient => {
          this.notifications.success('Client details updated.');
          this.clients.update(clients => clients.map(client =>
            client.id === clientId ? updatedClient : client,
          ));
          this.editingId.set(null);
          this.error.set('');
        },
        error: error => {
          const message = getClientOperationErrorMessage(error, 'update');
          this.error.set(message);
          this.notifications.error(message);
        },
      });
    } else {
      this.service.create(request, this.selectedDocuments()).pipe(finalize(() => this.loading.set(false))).subscribe({
        next: result => {
          this.message.set(`Client created and submitted for Admin approval. Client code: ${result.client.clientCode}`);
          this.notifications.success('Client created and submitted for Admin approval.');
          this.clientEditorDialogRef?.close();
          if (!this.createOnly) this.load();
        },
        error: error => this.error.set(getClientOperationErrorMessage(error, 'create')),
      });
    }
  }

  viewClientDetails(client: AdminClient): void {
    this.selectedClient.set(client);
    this.dialog.open(this.clientDetailsDialog, {
      ariaLabelledBy: 'client-details-title',
      width: 'min(900px, calc(100vw - 32px))',
      maxWidth: '94vw',
      maxHeight: '90vh',
      panelClass: ['app-details-dialog-panel', 'client-details-dialog'],
    });
  }

  deleteClient(client: AdminClient): void {
    this.dialog.open(DeleteConfirmationDialogComponent, {
      width: 'min(440px, calc(100vw - 32px))',
      maxWidth: 'calc(100vw - 32px)',
      autoFocus: false,
      panelClass: 'app-delete-confirmation-panel',
      data: {
        title: 'Delete Client?',
        question: 'Are you sure you want to delete this client?',
        recordName: client.companyName,
        impact: 'will be removed from Client Management. Deletion is blocked when an account or linked records exist.',
      },
    }).afterClosed().subscribe(confirmed => {
      if (confirmed !== true) return;
      this.deletingClientId.set(client.id);
      this.service.delete(client.id).pipe(finalize(() => this.deletingClientId.set(null))).subscribe({
        next: () => {
          this.notifications.success('Client deleted.');
          this.load();
        },
        error: error => this.notifications.error(getClientOperationErrorMessage(error, 'delete')),
      });
    });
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
      panelClass: ['app-details-dialog-panel', 'client-history-dialog'],
    });
    this.service.getHistory(client.id).pipe(finalize(() => this.historyLoading.set(false))).subscribe({
      next: history => this.history.set(history),
      error: () => this.historyError.set('Unable to load client history. Please try again.'),
    });
  }
}
