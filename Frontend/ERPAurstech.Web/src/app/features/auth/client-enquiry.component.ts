import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import {
  FormArray,
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { CustomSearchDropdownComponent } from '../../core/custom-search-dropdown.component';
import { finalize } from 'rxjs';
import { ClientEnquiryService } from '../../core/client-enquiry.service';
import { ClientEnquirySubmission } from '../../core/client-enquiry.models';

@Component({
  selector: 'app-client-enquiry',
  imports: [
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    SearchableDropdownModule,
    MatButtonToggleModule,
    CustomSearchDropdownComponent,
    ReactiveFormsModule,
  ],
  templateUrl: './client-enquiry.component.html',
  styleUrl: './auth-form.scss',
})
export class ClientEnquiryComponent {
  private readonly formBuilder = inject(FormBuilder).nonNullable;
  private readonly service = inject(ClientEnquiryService);

  readonly loading = signal(false);
  readonly error = signal('');
  readonly submission = signal<ClientEnquirySubmission | null>(null);
  readonly excelImportStatus = signal('');
  readonly aadhaarCardPhoto = signal<File | null>(null);
  readonly panCardPhoto = signal<File | null>(null);
  readonly aadhaarPhotoError = signal('');
  readonly panPhotoError = signal('');
  readonly aadhaarUploadStatus = signal('');
  readonly panUploadStatus = signal('');

  readonly companyTypes = ['Hospital', 'Clinic', 'Nursing Home', 'Diagnostic Centre', 'Other'];
  readonly requirementCategories = ['Skilled', 'Semi-Skilled', 'Unskilled', 'Technical', 'Non-Technical', 'Supervisor', 'Helper', 'Security', 'Housekeeping', 'Other'];
  readonly workingShifts = ['Day', 'General', 'Second', 'Night'];
  readonly workingHours = [8, 9, 10, 12];
  readonly workingHoursLabels = this.workingHours.map(hours => String(hours));
  readonly salaryRanges = ['10K - 12K', '12K - 15K', '15K - 20K', '20K+'];
  readonly experienceOptions = ['Fresher', '0 - 1 years', '1 - 3 years', '3 - 5 years', '5 - 10 years', '10+ years'];

  readonly form = this.formBuilder.group({
    companyType: ['', Validators.required],
    otherCompanyType: [''],
    companyName: ['', [Validators.required, Validators.maxLength(200)]],
    location: ['', [Validators.required, Validators.maxLength(200)]],
    contactPersonName: ['', [Validators.required, Validators.maxLength(160)]],
    contactPersonPosition: ['', [Validators.required, Validators.maxLength(120)]],
    contactNumber: ['', [Validators.required, Validators.pattern(/^[+0-9() .-]{7,32}$/)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
    requirementAvailable: [true, Validators.required],
    requirements: this.formBuilder.array([this.createRequirement()]),
  });

  get requirements(): FormArray {
    return this.form.controls.requirements;
  }

  addRequirement(): void {
    this.requirements.push(this.createRequirement());
  }

  removeRequirement(index: number): void {
    this.requirements.removeAt(index);
  }

  isOtherRequirementCategory(index: number): boolean {
    return this.requirements.at(index).get('category')?.value === 'Other';
  }

  setRequirementAvailable(value: boolean): void {
    this.form.controls.requirementAvailable.setValue(value);
  }

  selectIdentityDocument(kind: 'aadhaar' | 'pan', event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    const extension = file?.name.split('.').pop()?.toLowerCase();
    const error = file && file.size === 0
      ? 'Choose a non-empty PDF, PNG, or JPEG file.'
      : file && file.size > 10 * 1024 * 1024
        ? 'The document must be no larger than 10 MB.'
        : file && !['pdf', 'png', 'jpg', 'jpeg'].includes(extension ?? '')
          ? 'Choose a PDF, PNG, or JPEG file.'
          : '';

    if (kind === 'aadhaar') {
      this.aadhaarCardPhoto.set(error ? null : file);
      this.aadhaarPhotoError.set(error);
      this.aadhaarUploadStatus.set(error || !file ? '' : `Aadhaar card uploaded successfully: ${file.name}`);
    } else {
      this.panCardPhoto.set(error ? null : file);
      this.panPhotoError.set(error);
      this.panUploadStatus.set(error || !file ? '' : `PAN card uploaded successfully: ${file.name}`);
    }
    if (error) input.value = '';
  }

  async downloadExcelTemplate(): Promise<void> {
    const headers = [
      'Company Type',
      'Company Name',
      'Location',
      'Contact Person',
      'Position',
      'Contact Number',
      'Email',
      'Category',
      'Quantity',
      'Working Shift',
      'Working Hours',
      'Salary Range',
      'Experience',
    ];
    const sample = ['Hospital', '', '', '', '', '', '', 'Skilled', '1', 'Day', '8', '10K - 12K', 'Fresher'];
    const csv = [headers, sample]
      .map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join('\t'))
      .join('\r\n');
    const blob = new Blob([csv], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'manpower-requirements-template.xls';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async importExcel(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (!file) return;
    if (!/\.(xlsx|xls)$/i.test(file.name)) {
      this.excelImportStatus.set('Choose an Excel .xlsx or .xls file.');
      return;
    }

    try {
      const XLSX = await import('xlsx');
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!firstSheet) {
        this.excelImportStatus.set('The Excel file does not contain a worksheet.');
        return;
      }
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });
      if (rows.length === 0) {
        this.excelImportStatus.set('No rows found in the Excel worksheet.');
        return;
      }

      const normalized = rows.map((row) => this.normalizeExcelRow(row)).filter(row =>
        row.companyName || row.category,
      );
      if (normalized.length === 0) {
        this.excelImportStatus.set('No valid manpower requirement rows were found.');
        return;
      }

      const clients = new Set(normalized.map(row =>
        `${row.companyName}|${row.location}|${row.email}`.toLowerCase(),
      ));
      if (clients.size > 1) {
        this.excelImportStatus.set('Excel import supports one company and location per form. Split multiple companies into separate files.');
        return;
      }

      const first = normalized[0];
      this.form.patchValue({
        companyType: this.matchOption(first.companyType, this.companyTypes) ?? 'Other',
        otherCompanyType: first.companyType && !this.matchOption(first.companyType, this.companyTypes)
          ? first.companyType
          : '',
        companyName: first.companyName,
        location: first.location,
        contactPersonName: first.contactPerson,
        contactPersonPosition: first.position,
        contactNumber: first.contactNumber,
        email: first.email,
        requirementAvailable: true,
      });

      const seen = new Set<string>();
      const requirements: typeof normalized = [];
      for (const row of normalized) {
        const key = [
          row.category,
          row.quantity,
          row.workingShift,
          row.workingHours,
          row.salaryRange,
          row.experience,
        ].map(value => String(value).trim().toLowerCase()).join('|');
        if (!seen.has(key)) {
          seen.add(key);
          requirements.push(row);
        }
      }

      this.requirements.clear();
      for (const row of requirements) {
        this.requirements.push(this.formBuilder.group({
          category: [this.matchOption(row.category, this.requirementCategories) ?? 'Other', Validators.required],
          otherCategory: [this.matchOption(row.category, this.requirementCategories) ? '' : row.category],
          quantity: [row.quantity || 1, [Validators.required, Validators.min(1), Validators.max(100000)]],
          workingShift: [this.matchOption(row.workingShift, this.workingShifts) ?? 'Day', Validators.required],
          workingHours: [this.matchNumber(row.workingHours, this.workingHours) ?? 8, Validators.required],
          salaryRange: [this.matchOption(row.salaryRange, this.salaryRanges) ?? '', Validators.required],
          experienceRequirement: [this.matchOption(row.experience, this.experienceOptions) ?? 'Fresher', Validators.required],
        }));
      }

      const duplicateCount = normalized.length - requirements.length;
      this.excelImportStatus.set(
        `${requirements.length} requirement row(s) imported${duplicateCount > 0 ? `; ${duplicateCount} duplicate row(s) skipped` : ''}. Review and submit.`,
      );
    } catch {
      this.excelImportStatus.set('Could not read the Excel file. Check the column names and try again.');
    }
  }

  private normalizeExcelRow(row: Record<string, unknown>) {
    const get = (...names: string[]) => {
      const entry = Object.entries(row).find(([key]) =>
        names.some(name => key.trim().toLowerCase() === name.trim().toLowerCase()),
      );
      return entry ? String(entry[1] ?? '').trim() : '';
    };
    return {
      companyType: get('Company Type', 'CompanyType'),
      companyName: get('Company Name', 'CompanyName'),
      location: get('Location'),
      contactPerson: get('Contact Person', 'ContactPerson'),
      position: get('Position', 'Contact Person Position'),
      contactNumber: get('Contact Number', 'ContactNumber'),
      email: get('Email'),
      category: get('Category', 'Type of requirement'),
      quantity: Number(get('Quantity', 'Number of requirements') || 1),
      workingShift: get('Working Shift', 'WorkingShift'),
      workingHours: Number(get('Working Hours', 'WorkingHours') || 8),
      salaryRange: get('Salary Range', 'Salary'),
      experience: get('Experience', 'Experience / fresher'),
    };
  }

  private matchOption(value: string, options: readonly string[]): string | null {
    const normalized = value.trim().toLowerCase();
    return options.find(option => option.toLowerCase() === normalized) ?? null;
  }

  private matchNumber(value: number, options: readonly number[]): number | null {
    return options.find(option => option === value) ?? null;
  }

  submit(): void {
    if (this.form.invalid || this.loading() || !this.aadhaarCardPhoto() || !this.panCardPhoto()) {
      this.form.markAllAsTouched();
      if (!this.aadhaarCardPhoto()) this.aadhaarPhotoError.set('Aadhaar Card Photo is mandatory.');
      if (!this.panCardPhoto()) this.panPhotoError.set('PAN Card Photo is mandatory.');
      return;
    }

    const value = this.form.getRawValue();
    if (!value.requirementAvailable) {
      value.requirements = [];
    }

    const body = new FormData();
    body.append('CompanyType', value.companyType);
    if (value.otherCompanyType.trim()) body.append('OtherCompanyType', value.otherCompanyType.trim());
    body.append('CompanyName', value.companyName.trim());
    body.append('Location', value.location.trim());
    body.append('ContactPersonName', value.contactPersonName.trim());
    body.append('ContactPersonPosition', value.contactPersonPosition.trim());
    body.append('ContactNumber', value.contactNumber.trim());
    body.append('Email', value.email.trim());
    body.append('RequirementAvailable', String(value.requirementAvailable));
    body.append('RequirementsJson', JSON.stringify(value.requirements.map((requirement) => ({
        category: requirement.category,
        otherCategory: requirement.otherCategory.trim() || null,
        quantity: Number(requirement.quantity),
        workingShift: requirement.workingShift,
        workingHours: Number(requirement.workingHours),
        salaryRange: requirement.salaryRange,
        experienceRequirement: requirement.experienceRequirement,
      }))));
    body.append('AadhaarCardPhoto', this.aadhaarCardPhoto()!, this.aadhaarCardPhoto()!.name);
    body.append('PanCardPhoto', this.panCardPhoto()!, this.panCardPhoto()!.name);

    this.loading.set(true);
    this.error.set('');
    this.service.submit(body).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: (result) => this.submission.set(result),
      error: (error: HttpErrorResponse) => this.error.set(
        error.status === 429
          ? 'Too many submissions. Please wait before trying again.'
          : error.status === 409
            ? 'Duplicate manpower requirement: this requirement has already been submitted.'
            : 'Could not submit the requirement. Please check the form and try again.',
      ),
    });
  }

  resetForm(): void {
    this.submission.set(null);
    this.aadhaarCardPhoto.set(null);
    this.panCardPhoto.set(null);
    this.aadhaarPhotoError.set('');
    this.panPhotoError.set('');
    this.aadhaarUploadStatus.set('');
    this.panUploadStatus.set('');
    this.form.reset({
      companyType: '',
      otherCompanyType: '',
      companyName: '',
      location: '',
      contactPersonName: '',
      contactPersonPosition: '',
      contactNumber: '',
      email: '',
      requirementAvailable: true,
    });
    this.requirements.clear();
    this.requirements.push(this.createRequirement());
  }

  private createRequirement() {
    return this.formBuilder.group({
      category: ['', Validators.required],
      otherCategory: [''],
      quantity: [1, [Validators.required, Validators.min(1), Validators.max(100000)]],
      workingShift: ['', Validators.required],
      workingHours: [8, Validators.required],
      salaryRange: ['', Validators.required],
      experienceRequirement: ['', Validators.required],
    });
  }
}
