import { Component, inject, signal, TemplateRef, ViewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import type { PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';
import { MatTabsModule } from '@angular/material/tabs';
import { RouterLink } from '@angular/router';
import { AppDatePipe } from '../../core/app-date.pipe';
import { PublicSubmissionsService } from '../../core/public-submissions.service';
import { DeleteConfirmationDialogComponent } from '../../core/delete-confirmation-dialog.component';
import { NotificationService } from '../../core/notification.service';
import { PublicClientEnquiry, PublicEmployeeApplication } from '../../core/public-submissions.models';
import { PublicClientEnquiryEditDialogComponent } from './public-client-enquiry-edit-dialog.component';
import { PublicEmployeeApplicationEditDialogComponent } from './public-employee-application-edit-dialog.component';
import { firstValueFrom, forkJoin, Subscription } from 'rxjs';
import { ClientEnquiryService } from '../../core/client-enquiry.service';
import { PublicEmployeeApplicationService } from '../../core/public-employee-application.service';
import { ClientEnquiryRequest } from '../../core/client-enquiry.models';

type SubmissionSummaryKind = 'total' | 'available' | 'under-process' | 'closed';

@Component({
  selector: 'app-public-submissions',
  imports: [
    AppDatePipe,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    SearchableDropdownModule,
    MatTabsModule,
    RouterLink,
    PublicClientEnquiryEditDialogComponent,
    PublicEmployeeApplicationEditDialogComponent,
  ],
  templateUrl: './public-submissions.component.html',
  styleUrl: './public-submissions.component.scss',
})
export class PublicSubmissionsComponent {
  private readonly service = inject(PublicSubmissionsService);
  private readonly dialog = inject(MatDialog);
  private readonly notifications = inject(NotificationService);
  private readonly clientEnquiryService = inject(ClientEnquiryService);
  private readonly employeeApplicationService = inject(PublicEmployeeApplicationService);

  @ViewChild('clientEnquiryDetails') clientEnquiryDetails?: TemplateRef<unknown>;
  @ViewChild('employeeApplicationDetails') employeeApplicationDetails?: TemplateRef<unknown>;
  @ViewChild('summaryDetails') summaryDetails?: TemplateRef<unknown>;
  private clientEnquiryDetailsRef: MatDialogRef<unknown> | null = null;
  private employeeApplicationDetailsRef: MatDialogRef<unknown> | null = null;
  private summaryDetailsRef: MatDialogRef<unknown> | null = null;
  private summaryDetailRequest: Subscription | null = null;

  readonly clientEnquiries = signal<PublicClientEnquiry[]>([]);
  readonly employeeApplications = signal<PublicEmployeeApplication[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly locationError = signal('');
  readonly selectedClientEnquiry = signal<PublicClientEnquiry | null>(null);
  readonly selectedEmployeeApplication = signal<PublicEmployeeApplication | null>(null);
  readonly editingClientEnquiryId = signal<string | null>(null);
  readonly editingEmployeeApplicationId = signal<string | null>(null);
  readonly pendingClientEnquiryDeleteId = signal<string | null>(null);
  readonly deletingClientEnquiryId = signal<string | null>(null);
  readonly clientEnquiryActionError = signal('');
  readonly pendingDeleteId = signal<string | null>(null);
  readonly deletingApplicationId = signal<string | null>(null);
  readonly applicationActionError = signal('');
  readonly clientLocations = signal<string[]>([]);
  readonly clientSearch = signal('');
  readonly employeeSearch = signal('');
  readonly locationFilter = signal('');
  readonly requirementFilter = signal<boolean | null>(null);
  readonly experienceFilter = signal('');
  readonly clientPageIndex = signal(0);
  readonly employeePageIndex = signal(0);
  readonly clientPageSize = signal(10);
  readonly employeePageSize = signal(10);
  readonly clientTotalCount = signal(0);
  readonly employeeTotalCount = signal(0);
  readonly summaryTotalCount = signal<number | null>(null);
  readonly summaryRequirementsCount = signal<number | null>(null);
  readonly summaryLoading = signal(true);
  readonly summaryError = signal('');
  readonly summaryDetailKind = signal<SubmissionSummaryKind>('total');
  readonly summaryDetailItems = signal<PublicClientEnquiry[]>([]);
  readonly summaryDetailLoading = signal(false);
  readonly summaryDetailError = signal('');
  readonly summaryDetailPageIndex = signal(0);
  readonly summaryDetailPageSize = 10;
  readonly summaryDetailTotalCount = signal(0);
  readonly experienceTypes = ['Fresher', 'Experience'];
  readonly exportingRequirements = signal(false);
  readonly exportingCandidates = signal(false);
  readonly importingRequirements = signal(false);
  readonly importingCandidates = signal(false);
  private selectedTabIndex = 0;
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  title = signal('Public submissions');

  constructor() {
    this.loadClientLocations();
    this.loadSummary();
    this.load();
  }

  openSummaryDetails(kind: SubmissionSummaryKind): void {
    this.summaryDetailRequest?.unsubscribe();
    this.summaryDetailRequest = null;
    this.summaryDetailsRef?.close();
    this.summaryDetailKind.set(kind);
    this.summaryDetailItems.set([]);
    this.summaryDetailError.set('');
    this.summaryDetailPageIndex.set(0);
    this.summaryDetailTotalCount.set(0);
    this.summaryDetailsRef = this.summaryDetails
      ? this.dialog.open(this.summaryDetails, {
        width: '600px',
        maxWidth: '95vw',
        panelClass: 'app-details-dialog-panel',
        ariaLabel: `${this.summaryDetailTitle()} submissions`,
      })
      : null;

    if (kind === 'under-process' || kind === 'closed') return;
    this.loadSummaryDetails();
  }

  summaryDetailTitle(): string {
    switch (this.summaryDetailKind()) {
      case 'total':
        return 'Total Submissions';
      case 'available':
        return 'Requirements Available';
      case 'under-process':
        return 'Under Process';
      case 'closed':
        return 'Closed';
    }
  }

  summaryDetailPageCount(): number {
    return Math.max(1, Math.ceil(this.summaryDetailTotalCount() / this.summaryDetailPageSize));
  }

  previousSummaryDetailPage(): void {
    if (this.summaryDetailPageIndex() === 0) return;
    this.summaryDetailPageIndex.update(index => index - 1);
    this.loadSummaryDetails();
  }

  nextSummaryDetailPage(): void {
    if (this.summaryDetailPageIndex() + 1 >= this.summaryDetailPageCount()) return;
    this.summaryDetailPageIndex.update(index => index + 1);
    this.loadSummaryDetails();
  }

  private loadSummaryDetails(): void {
    const kind = this.summaryDetailKind();
    if (kind === 'under-process' || kind === 'closed') return;

    this.summaryDetailLoading.set(true);
    this.summaryDetailError.set('');
    this.summaryDetailRequest?.unsubscribe();
    this.summaryDetailRequest = this.service.getClientEnquiries(
      this.summaryDetailPageIndex() + 1,
      this.summaryDetailPageSize,
      '',
      kind === 'available' ? true : null,
    ).subscribe({
      next: result => {
        this.summaryDetailItems.set((Array.isArray(result?.items) ? result.items : []).map(item => ({
          ...item,
          requirements: Array.isArray(item.requirements) ? item.requirements : [],
        })));
        this.summaryDetailTotalCount.set(result.totalCount);
        this.summaryDetailLoading.set(false);
      },
      error: () => {
        this.summaryDetailError.set('Could not load matching submissions. Please try again.');
        this.summaryDetailLoading.set(false);
      },
    });
  }

  viewClientEnquiry(item: PublicClientEnquiry): void {
    this.selectedClientEnquiry.set(item);
    this.editingClientEnquiryId.set(null);
    if (this.clientEnquiryDetails) {
      this.clientEnquiryDetailsRef = this.dialog.open(this.clientEnquiryDetails, {
        width: '520px',
        maxWidth: '95vw',
        maxHeight: 'calc(100vh - 48px)',
        panelClass: 'app-details-dialog-panel',
        ariaLabel: 'Manpower Requirement Details',
        data: item,
      });
    }
  }

  editClientEnquiry(item: PublicClientEnquiry): void {
    this.editingClientEnquiryId.set(item.id);
  }

  clientEnquirySaved(updated: PublicClientEnquiry): void {
    this.clientEnquiries.update(items =>
      items.map(enquiry => enquiry.id === updated.id ? updated : enquiry),
    );
    this.selectedClientEnquiry.set(updated);
    this.editingClientEnquiryId.set(null);
    this.loadSummary();
    this.load();
    this.notifications.success('Manpower requirement updated.');
  }

  confirmDeleteClientEnquiry(item: PublicClientEnquiry): void {
    this.clientEnquiryActionError.set('');
    this.dialog.open(DeleteConfirmationDialogComponent, {
      width: 'min(440px, calc(100vw - 32px))',
      maxWidth: 'calc(100vw - 32px)',
      autoFocus: false,
      panelClass: 'app-delete-confirmation-panel',
      data: {
        title: 'Delete Manpower Requirement?',
        question: 'Are you sure you want to delete this manpower requirement?',
        recordName: item.companyName,
        impact: 'will be permanently removed from Public Submissions',
      },
    }).afterClosed().subscribe(confirmed => {
      if (confirmed !== true) return;
      this.pendingClientEnquiryDeleteId.set(item.id);
      this.deleteClientEnquiry(item);
    });
  }

  deleteClientEnquiry(item: PublicClientEnquiry): void {
    if (this.pendingClientEnquiryDeleteId() !== item.id || this.deletingClientEnquiryId()) return;
    this.deletingClientEnquiryId.set(item.id);
    this.clientEnquiryActionError.set('');
    this.error.set('');
    this.service.deleteClientEnquiry(item.id).subscribe({
      next: () => {
        this.pendingClientEnquiryDeleteId.set(null);
        this.deletingClientEnquiryId.set(null);
        if (this.selectedClientEnquiry()?.id === item.id) {
          this.selectedClientEnquiry.set(null);
          this.clientEnquiryDetailsRef?.close();
        }
        if (this.clientEnquiries().length === 1 && this.clientPageIndex() > 0) {
          this.clientPageIndex.update(index => index - 1);
        }
        this.loadSummary();
        this.load();
        this.notifications.success('Manpower requirement deleted.');
      },
      error: () => {
        this.pendingClientEnquiryDeleteId.set(null);
        this.deletingClientEnquiryId.set(null);
        const message = 'Could not delete this manpower requirement. Please try again.';
        this.error.set(message);
        this.clientEnquiryActionError.set(message);
        this.notifications.error(message);
      },
    });
  }

  viewEmployeeApplication(item: PublicEmployeeApplication): void {
    this.selectedEmployeeApplication.set(item);
    this.editingEmployeeApplicationId.set(null);
    if (this.employeeApplicationDetails) {
      this.employeeApplicationDetailsRef = this.dialog.open(this.employeeApplicationDetails, {
        width: '760px',
        maxWidth: '95vw',
        maxHeight: 'calc(100vh - 48px)',
        panelClass: 'app-details-dialog-panel',
        ariaLabel: 'Candidate Application Details',
        data: item,
      });
    }
  }

  editEmployeeApplication(item: PublicEmployeeApplication): void {
    this.editingEmployeeApplicationId.set(item.id);
  }

  employeeApplicationSaved(updated: PublicEmployeeApplication): void {
    this.employeeApplications.update(items =>
      items.map(application => application.id === updated.id ? updated : application),
    );
    this.selectedEmployeeApplication.set(updated);
    this.editingEmployeeApplicationId.set(null);
    this.load();
    this.notifications.success('Employee application updated.');
  }

  confirmDeleteEmployeeApplication(item: PublicEmployeeApplication): void {
    this.applicationActionError.set('');
    this.dialog.open(DeleteConfirmationDialogComponent, {
      width: 'min(440px, calc(100vw - 32px))',
      maxWidth: 'calc(100vw - 32px)',
      autoFocus: false,
      panelClass: 'app-delete-confirmation-panel',
      data: {
        title: 'Delete Employee Application?',
        question: 'Are you sure you want to delete this employee application?',
        recordName: item.fullName,
        impact: 'will be permanently removed from Public Submissions. This action cannot be undone.',
      },
    }).afterClosed().subscribe(confirmed => {
      if (confirmed !== true) return;
      this.pendingDeleteId.set(item.id);
      this.deleteEmployeeApplication(item);
    });
  }

  deleteEmployeeApplication(item: PublicEmployeeApplication): void {
    if (this.pendingDeleteId() !== item.id || this.deletingApplicationId()) return;
    this.deletingApplicationId.set(item.id);
    this.applicationActionError.set('');
    this.error.set('');
    this.service.deleteEmployeeApplication(item.id).subscribe({
      next: () => {
        this.pendingDeleteId.set(null);
        this.deletingApplicationId.set(null);
        if (this.selectedEmployeeApplication()?.id === item.id) {
          this.selectedEmployeeApplication.set(null);
          this.employeeApplicationDetailsRef?.close();
        }
        if (this.employeeApplications().length === 1 && this.employeePageIndex() > 0) {
          this.employeePageIndex.update(index => index - 1);
        }
        this.load();
        this.notifications.success('Employee application deleted.');
      },
      error: () => {
        this.pendingDeleteId.set(null);
        this.deletingApplicationId.set(null);
        const message = 'Could not delete this application. Please try again.';
        this.error.set(message);
        this.applicationActionError.set(message);
        this.notifications.error(message);
      },
    });
  }

  downloadClientEnquiryIdentityDocument(
    item: PublicClientEnquiry,
    documentType: 'aadhaar-card-photo' | 'pan-card-photo',
  ): void {
    this.clientEnquiryActionError.set('');
    this.service.downloadClientEnquiryIdentityDocument(item.id, documentType).subscribe({
      next: file => this.saveDownloadedFile(file, `${documentType}.${this.fileExtension(file.type)}`),
      error: () => this.clientEnquiryActionError.set('Could not download this manpower requirement document. Please try again.'),
    });
  }

  viewClientEnquiryIdentityDocument(
    item: PublicClientEnquiry,
    documentType: 'aadhaar-card-photo' | 'pan-card-photo',
  ): void {
    this.clientEnquiryActionError.set('');
    this.service.downloadClientEnquiryIdentityDocument(item.id, documentType).subscribe({
      next: file => this.openDownloadedFile(file),
      error: () => this.clientEnquiryActionError.set('Could not open this manpower requirement document. Please try downloading it instead.'),
    });
  }

  private fileExtension(mediaType: string): string {
    return mediaType === 'application/pdf'
      ? 'pdf'
      : mediaType === 'image/png'
        ? 'png'
        : mediaType === 'image/jpeg'
          ? 'jpg'
          : 'bin';
  }

  downloadEmployeeResume(item: PublicEmployeeApplication): void {
    this.service.downloadEmployeeApplicationResume(item.id).subscribe({
      next: file => this.saveDownloadedFile(file, item.resumeFileName || 'resume'),
      error: () => this.error.set('Could not download this resume. Please try again.'),
    });
  }

  viewEmployeeResume(item: PublicEmployeeApplication): void {
    this.service.downloadEmployeeApplicationResume(item.id).subscribe({
      next: file => this.openDownloadedFile(file),
      error: () => this.applicationActionError.set('Could not open this resume. Please try downloading it instead.'),
    });
  }

  downloadEmployeeIdentityCardPhoto(
    item: PublicEmployeeApplication,
    documentType: 'aadhaar-card-photo' | 'pan-card-photo',
  ): void {
    this.applicationActionError.set('');
    this.service.downloadEmployeeApplicationIdentityCardPhoto(item.id, documentType).subscribe({
      next: file => {
        const extension = file.type === 'application/pdf'
          ? 'pdf'
          : file.type === 'image/png'
            ? 'png'
            : file.type === 'image/jpeg'
              ? 'jpg'
              : null;
        if (!extension) {
          this.applicationActionError.set('The downloaded candidate document has an unsupported file type.');
          return;
        }

        this.saveDownloadedFile(file, `${documentType}.${extension}`);
      },
      error: () => this.applicationActionError.set('Could not download this candidate document. Please try again.'),
    });
  }

  viewEmployeeIdentityCardPhoto(
    item: PublicEmployeeApplication,
    documentType: 'aadhaar-card-photo' | 'pan-card-photo',
  ): void {
    this.applicationActionError.set('');
    this.service.downloadEmployeeApplicationIdentityCardPhoto(item.id, documentType).subscribe({
      next: file => this.openDownloadedFile(file),
      error: () => this.applicationActionError.set('Could not open this candidate document. Please try downloading it instead.'),
    });
  }

  private openDownloadedFile(file: Blob): void {
    const url = URL.createObjectURL(file);
    const viewWindow = window.open(url, '_blank');
    if (!viewWindow) {
      this.applicationActionError.set('The browser blocked the document preview. Please allow pop-ups and try again.');
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    viewWindow.opener = null;
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  async downloadRequirementsExcel(): Promise<void> {
    if (this.exportingRequirements()) return;
    this.exportingRequirements.set(true);
    this.error.set('');

    try {
      const rows: PublicClientEnquiry[] = [];
      const pageSize = 100;
      let page = 1;

      while (true) {
        const result = await firstValueFrom(this.service.getClientEnquiries(
          page,
          pageSize,
          this.clientSearch(),
          this.requirementFilter(),
          this.locationFilter(),
        ));
        rows.push(...result.items);
        if (page * result.pageSize >= result.totalCount) break;
        page++;
      }

      const excelRows: Record<string, unknown>[] = [];
      rows.forEach(item => {
        const common = {
          'Company Type': item.otherCompanyType || item.companyType,
          'Company Name': item.companyName,
          'Location': item.location,
          'Contact Person': item.contactPersonName,
          'Position': item.contactPersonPosition,
          'Contact Number': item.contactNumber,
          'Email': item.email,
          'Status': item.requirementAvailable ? 'Requirements available' : 'No requirements',
          'Submitted At': item.submittedAt,
        };

        if (!item.requirements.length) {
          excelRows.push({
            ...common,
            'Requirement Type': '',
            'Quantity': '',
            'Working Shift': '',
            'Working Hours': '',
            'Salary Range': '',
            'Experience': '',
          });
          return;
        }

        item.requirements.forEach(requirement => {
          excelRows.push({
            ...common,
            'Requirement Type': requirement.otherCategory || requirement.category,
            'Quantity': requirement.quantity,
            'Working Shift': requirement.workingShift,
            'Working Hours': requirement.workingHours,
            'Salary Range': requirement.salaryRange,
            'Experience': requirement.experienceRequirement,
          });
        });
      });

      await this.writeExcel(excelRows, 'Manpower Requirements', 'manpower-requirements.xlsx');
    } catch {
      this.error.set('Could not download the manpower requirements Excel file.');
    } finally {
      this.exportingRequirements.set(false);
    }
  }

  async downloadCandidatesExcel(): Promise<void> {
    if (this.exportingCandidates()) return;
    this.exportingCandidates.set(true);
    this.error.set('');

    try {
      const rows: PublicEmployeeApplication[] = [];
      const pageSize = 100;
      let page = 1;

      while (true) {
        const result = await firstValueFrom(this.service.getEmployeeApplications(
          page,
          pageSize,
          this.employeeSearch(),
          this.experienceFilter(),
        ));
        rows.push(...result.items);
        if (page * result.pageSize >= result.totalCount) break;
        page++;
      }

      const excelRows = rows.map(item => ({
        'Name': item.fullName,
        'Date of Birth': item.dateOfBirth,
        'Gender': item.gender,
        'Contact Number': item.contactNumber,
        'Email': item.email,
        'Address': item.address,
        'Qualification': item.qualification,
        'Experience Type': item.experienceType,
        'Experience Years': item.experienceYears ?? '',
        'Experience Months': item.experienceMonths ?? '',
        'Recent Salary': item.recentSalary ?? '',
        'Expected Salary': item.expectedSalary ?? '',
        'Interested In': item.interestedIn.join(', '),
        'Preferred Locations': item.preferredLocations.join(', '),
        'Submitted At': item.submittedAt,
        'Resume Uploaded': item.resumeFileName ? 'Yes' : 'No',
        'Aadhaar Card Photo': item.hasAadhaarCardPhoto ? 'Uploaded' : 'Not uploaded',
        'PAN Card Photo': item.hasPanCardPhoto ? 'Uploaded' : 'Not uploaded',
      }));

      await this.writeExcel(excelRows, 'Candidate Information', 'candidate-information.xlsx');
    } catch {
      this.error.set('Could not download the candidate information Excel file.');
    } finally {
      this.exportingCandidates.set(false);
    }
  }

  async uploadRequirementsExcel(event: Event): Promise<void> {
    if (this.importingRequirements()) return;
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (!file) return;
    if (!/\.(xlsx|xls)$/i.test(file.name)) {
      this.error.set('Choose an Excel .xlsx or .xls file.');
      return;
    }

    this.importingRequirements.set(true);
    this.error.set('');
    try {
      const XLSX = await import('xlsx');
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const worksheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!worksheet) throw new Error('Worksheet missing');
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' });
      if (!rows.length) throw new Error('No rows');

      const groups = new Map<string, ClientEnquiryRequest>();
      const requirementCategories = ['Skilled', 'Semi-Skilled', 'Unskilled', 'Technical', 'Non-Technical', 'Supervisor', 'Helper', 'Security', 'Housekeeping', 'Other'];
      const workingShifts = ['Day', 'General', 'Second', 'Night'];
      const workingHours = [8, 9, 10, 12];

      rows.forEach(row => {
        const get = (...names: string[]) => {
          const key = Object.keys(row).find(candidate =>
            names.some(name => candidate.trim().toLowerCase() === name.toLowerCase()),
          );
          return key ? String(row[key] ?? '').trim() : '';
        };
        const companyName = get('Company Name');
        const location = get('Location');
        const email = get('Email');
        if (!companyName || !location || !email) return;

        const key = [companyName, location, email].join('|').toLowerCase();
        if (!groups.has(key)) {
          const companyType = get('Company Type');
          const knownCompanyTypes = ['Hospital', 'Clinic', 'Nursing Home', 'Diagnostic Centre', 'Other'];
          const isKnownCompany = knownCompanyTypes.includes(companyType);
          const status = get('Status').toLowerCase();
          groups.set(key, {
            companyType: isKnownCompany ? companyType : (companyType ? 'Other' : 'Hospital'),
            otherCompanyType: isKnownCompany ? null : (companyType || null),
            companyName,
            location,
            contactPersonName: get('Contact Person'),
            contactPersonPosition: get('Position'),
            contactNumber: get('Contact Number'),
            email,
            requirementAvailable: status !== 'no requirements',
            requirements: [],
          });
        }

        const requirementType = get('Requirement Type', 'Category');
        const quantity = Number(get('Quantity'));
        if (!requirementType || !Number.isFinite(quantity) || quantity < 1) return;

        const shift = get('Working Shift');
        const hours = Number(get('Working Hours'));
        const category = requirementCategories.includes(requirementType) ? requirementType : 'Other';
        const request = groups.get(key)!;
        request.requirements.push({
          category,
          otherCategory: category === 'Other' ? requirementType : null,
          quantity,
          workingShift: workingShifts.includes(shift) ? shift : 'General',
          workingHours: workingHours.includes(hours) ? hours : 8,
          salaryRange: get('Salary Range') || '10K - 12K',
          experienceRequirement: get('Experience') || 'Fresher',
        });
      });

      if (!groups.size) throw new Error('No valid rows');

      let imported = 0;
      let skipped = 0;
      for (const request of groups.values()) {
        try {
          await firstValueFrom(this.clientEnquiryService.submit(request));
          imported++;
        } catch {
          skipped++;
        }
      }

      this.error.set('');
      this.loadSummary();
      this.load();
      this.loadClientLocations();
      if (skipped) {
        this.error.set(`${imported} manpower requirement submission(s) imported; ${skipped} duplicate or invalid submission(s) skipped.`);
      }
    } catch {
      this.error.set('Could not import the manpower requirements Excel file.');
    } finally {
      this.importingRequirements.set(false);
    }
  }

  async uploadCandidatesExcel(event: Event): Promise<void> {
    if (this.importingCandidates()) return;
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (!file) return;
    if (!/\.(xlsx|xls)$/i.test(file.name)) {
      this.error.set('Choose an Excel .xlsx or .xls file.');
      return;
    }

    this.importingCandidates.set(true);
    this.error.set('');
    try {
      const XLSX = await import('xlsx');
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
      const worksheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!worksheet) throw new Error('Worksheet missing');
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' });
      if (!rows.length) throw new Error('No rows');

      let imported = 0;
      let skipped = 0;
      for (const row of rows) {
        const get = (...names: string[]) => {
          const key = Object.keys(row).find(candidate =>
            names.some(name => candidate.trim().toLowerCase() === name.toLowerCase()),
          );
          return key ? String(row[key] ?? '').trim() : '';
        };

        const fullName = get('Name', 'Full Name');
        const email = get('Email');
        const contactNumber = get('Contact Number');
        if (!fullName || !email || !contactNumber) {
          skipped++;
          continue;
        }

        const dateValue = row['Date of Birth'];
        const dateOfBirth = dateValue instanceof Date
          ? this.toDateInput(dateValue)
          : get('Date of Birth');
        const experienceTypeValue = get('Experience Type');
        const experienceType = experienceTypeValue === 'Experience' ? 'Experience' : 'Fresher';
        const experienceYears = Number(get('Experience Years')) || null;
        const experienceMonths = Number(get('Experience Months')) || null;
        const recentSalary = Number(get('Recent Salary')) || null;
        const expectedSalary = Number(get('Expected Salary')) || null;
        const splitValues = (value: string) => value
          .split(/[,;]/)
          .map(item => item.trim())
          .filter(Boolean);

        const body = new FormData();
        body.append('FullName', fullName);
        body.append('DateOfBirth', dateOfBirth);
        body.append('Gender', get('Gender') || 'Other');
        body.append('ContactNumber', contactNumber);
        body.append('Email', email);
        body.append('Address', get('Address'));
        body.append('Qualification', get('Qualification'));
        splitValues(get('Interested In')).forEach(value => body.append('InterestedIn', value));
        body.append('ExperienceType', experienceType);
        if (experienceType === 'Experience') {
          if (experienceYears !== null) body.append('ExperienceYears', String(experienceYears));
          if (experienceMonths !== null) body.append('ExperienceMonths', String(experienceMonths));
        }
        splitValues(get('Preferred Locations')).forEach(value => body.append('PreferredLocations', value));
        if (recentSalary !== null) body.append('RecentSalary', String(recentSalary));
        if (expectedSalary !== null) body.append('ExpectedSalary', String(expectedSalary));

        try {
          await firstValueFrom(this.employeeApplicationService.submit(body));
          imported++;
        } catch {
          skipped++;
        }
      }

      this.load();
      if (skipped) {
        this.error.set(`${imported} candidate(s) imported; ${skipped} invalid or duplicate row(s) skipped.`);
      }
    } catch {
      this.error.set('Could not import the candidate Excel file.');
    } finally {
      this.importingCandidates.set(false);
    }
  }

  private async writeExcel(
    rows: Record<string, unknown>[],
    sheetName: string,
    fileName: string,
  ): Promise<void> {
    const XLSX = await import('xlsx');
    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
    XLSX.writeFile(workbook, fileName, { compression: true });
  }

  private saveDownloadedFile(file: Blob, fileName: string): void {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    if (this.selectedTabIndex === 0) {
      this.service.getClientEnquiries(
        this.clientPageIndex() + 1,
        this.clientPageSize(),
        this.clientSearch(),
        this.requirementFilter(),
        this.locationFilter(),
      ).subscribe({
        next: (result) => {
          const items = (Array.isArray(result?.items) ? result.items : []).map(item => ({
            ...item,
            requirements: Array.isArray(item.requirements) ? item.requirements : [],
          }));
          this.clientEnquiries.set(items);
          this.clientTotalCount.set(result.totalCount);
          this.loading.set(false);
        },
        error: () => {
          this.error.set('Could not load public submissions.');
          this.loading.set(false);
        },
      });
      return;
    }

    this.service.getEmployeeApplications(
      this.employeePageIndex() + 1,
      this.employeePageSize(),
      this.employeeSearch(),
      this.experienceFilter(),
    ).subscribe({
      next: (result) => {
        this.employeeApplications.set(result.items);
        this.employeeTotalCount.set(result.totalCount);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Could not load public submissions.');
        this.loading.set(false);
      },
    });
  }

  private loadSummary(): void {
    this.summaryLoading.set(true);
    this.summaryError.set('');
    forkJoin({
      total: this.service.getClientEnquiries(1, 1),
      requirements: this.service.getClientEnquiries(1, 1, '', true),
    }).subscribe({
      next: ({ total, requirements }) => {
        this.summaryTotalCount.set(total.totalCount);
        this.summaryRequirementsCount.set(requirements.totalCount);
        this.summaryLoading.set(false);
      },
      error: () => {
        this.summaryError.set('Could not load Public Submissions summary.');
        this.summaryLoading.set(false);
      },
    });
  }

  onTabChange(index: number): void {
    this.selectedTabIndex = index;
    this.load();
  }

  onClientSearch(event: Event): void {
    this.clientSearch.set((event.target as HTMLInputElement).value);
    this.scheduleSearch(() => {
      this.clientPageIndex.set(0);
      this.load();
    });
  }

  onEmployeeSearch(event: Event): void {
    this.employeeSearch.set((event.target as HTMLInputElement).value);
    this.scheduleSearch(() => {
      this.employeePageIndex.set(0);
      this.load();
    });
  }

  onRequirementFilterChange(value: boolean | null): void {
    this.requirementFilter.set(value);
    this.clientPageIndex.set(0);
    this.load();
  }

  onLocationFilterChange(value: string): void {
    this.locationFilter.set(value);
    this.clientPageIndex.set(0);
    this.load();
  }

  onExperienceFilterChange(value: string): void {
    this.experienceFilter.set(value);
    this.employeePageIndex.set(0);
    this.load();
  }

  onClientPage(event: PageEvent): void {
    this.clientPageIndex.set(event.pageIndex);
    this.clientPageSize.set(event.pageSize);
    this.load();
  }

  onEmployeePage(event: PageEvent): void {
    this.employeePageIndex.set(event.pageIndex);
    this.employeePageSize.set(event.pageSize);
    this.load();
  }

  clientPageCount(): number {
    return Math.max(1, Math.ceil(this.clientTotalCount() / this.clientPageSize()));
  }

  employeePageCount(): number {
    return Math.max(1, Math.ceil(this.employeeTotalCount() / this.employeePageSize()));
  }

  clientRangeLabel(): string {
    return this.pageRangeLabel(this.clientPageIndex(), this.clientPageSize(), this.clientTotalCount());
  }

  employeeRangeLabel(): string {
    return this.pageRangeLabel(this.employeePageIndex(), this.employeePageSize(), this.employeeTotalCount());
  }

  onClientPageSizeChange(event: Event): void {
    this.clientPageSize.set(Number((event.target as HTMLSelectElement).value));
    this.clientPageIndex.set(0);
    this.load();
  }

  onEmployeePageSizeChange(event: Event): void {
    this.employeePageSize.set(Number((event.target as HTMLSelectElement).value));
    this.employeePageIndex.set(0);
    this.load();
  }

  previousClientPage(): void {
    if (this.clientPageIndex() === 0) return;
    this.onClientPage({
      pageIndex: this.clientPageIndex() - 1,
      pageSize: this.clientPageSize(),
      length: this.clientTotalCount(),
    });
  }

  nextClientPage(): void {
    if (this.clientPageIndex() + 1 >= this.clientPageCount()) return;
    this.onClientPage({
      pageIndex: this.clientPageIndex() + 1,
      pageSize: this.clientPageSize(),
      length: this.clientTotalCount(),
    });
  }

  previousEmployeePage(): void {
    if (this.employeePageIndex() === 0) return;
    this.onEmployeePage({
      pageIndex: this.employeePageIndex() - 1,
      pageSize: this.employeePageSize(),
      length: this.employeeTotalCount(),
    });
  }

  nextEmployeePage(): void {
    if (this.employeePageIndex() + 1 >= this.employeePageCount()) return;
    this.onEmployeePage({
      pageIndex: this.employeePageIndex() + 1,
      pageSize: this.employeePageSize(),
      length: this.employeeTotalCount(),
    });
  }

  private pageRangeLabel(pageIndex: number, pageSize: number, totalCount: number): string {
    if (totalCount === 0) return 'Showing 0 of 0 results';
    const firstItem = pageIndex * pageSize + 1;
    const lastItem = Math.min(firstItem + pageSize - 1, totalCount);
    return `Showing ${firstItem}–${lastItem} of ${totalCount} results`;
  }

  private scheduleSearch(load: () => void): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(load, 300);
  }

  private toDateInput(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private loadClientLocations(): void {
    this.service.getClientEnquiryLocations().subscribe({
      next: (locations) => {
        this.clientLocations.set(locations);
        this.locationError.set('');
      },
      error: () => this.locationError.set('Could not load submission locations.'),
    });
  }
}
