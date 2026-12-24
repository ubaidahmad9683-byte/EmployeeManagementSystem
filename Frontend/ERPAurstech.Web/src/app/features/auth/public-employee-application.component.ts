import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { finalize } from 'rxjs';
import { PublicEmployeeApplicationService } from '../../core/public-employee-application.service';
import { PublicEmployeeApplicationSubmission } from '../../core/public-employee-application.models';
import { CustomSearchDropdownComponent } from '../../core/custom-search-dropdown.component';
import { AppDateInputComponent } from '../../core/app-date-input.component';
import { ResumeParserService } from '../../core/resume-parser.service';

@Component({
  selector: 'app-public-employee-application',
  imports: [
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    SearchableDropdownModule,
    MatAutocompleteModule,
    CustomSearchDropdownComponent,
    AppDateInputComponent,
    ReactiveFormsModule,
  ],
  templateUrl: './public-employee-application.component.html',
  styleUrl: './auth-form.scss',
})
export class PublicEmployeeApplicationComponent {
  private readonly formBuilder = inject(FormBuilder).nonNullable;
  private readonly service = inject(PublicEmployeeApplicationService);
  private readonly resumeParser = inject(ResumeParserService);

  readonly loading = signal(false);
  readonly error = signal('');
  readonly submission = signal<PublicEmployeeApplicationSubmission | null>(null);
  readonly resumeFile = signal<File | null>(null);
  readonly resumeReading = signal(false);
  readonly resumeNotice = signal('');
  readonly resumeUploadStatus = signal('');
  readonly aadhaarCardPhoto = signal<File | null>(null);
  readonly panCardPhoto = signal<File | null>(null);
  readonly aadhaarPhotoError = signal('');
  readonly panPhotoError = signal('');
  readonly aadhaarUploadStatus = signal('');
  readonly panUploadStatus = signal('');

  readonly genders = ['Male', 'Female', 'Other'];
  readonly interests = ['Office Administration', 'Accounts', 'HR', 'Operations', 'Sales', 'Marketing', 'Customer Service', 'Security', 'Housekeeping', 'Technical', 'Healthcare', 'Other'];
  readonly locations = ['Mumbai', 'Pune', 'Delhi', 'Bangalore', 'Chennai', 'Hyderabad', 'Ahmedabad', 'Kolkata', 'Any Location'];

  readonly form = this.formBuilder.group({
    fullName: ['', [Validators.required, Validators.maxLength(160)]],
    dateOfBirth: ['', Validators.required],
    gender: ['', [Validators.required, Validators.maxLength(30)]],
    contactNumber: ['', [Validators.required, Validators.pattern(/^[+0-9() .-]{7,32}$/)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
    address: ['', [Validators.required, Validators.maxLength(500)]],
    qualification: ['', [Validators.required, Validators.maxLength(200)]],
    interestedIn: [[] as string[], [Validators.required, Validators.minLength(1)]],
    experienceType: ['', Validators.required],
    preferredLocations: [[] as string[], [Validators.required, Validators.minLength(1)]],
    recentSalary: [null as number | null, Validators.min(0)],
    expectedSalary: [null as number | null, Validators.min(0)],
    experienceYears: [null as number | null],
    experienceMonths: [null as number | null],
  }, { validators: experienceDurationValidator });

  constructor() {
    this.form.controls.experienceType.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((experienceType) => this.setExperienceValidators(experienceType));
  }

  selectResume(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.resumeFile.set(file);
    this.resumeNotice.set('');
    this.resumeUploadStatus.set(file ? `Resume uploaded successfully: ${file.name}` : '');
    if (!file) return;

    this.resumeReading.set(true);
    this.resumeParser.parse(file, message => this.resumeNotice.set(message)).then(details => {
      if (details.fullName) this.form.controls.fullName.setValue(details.fullName);
      if (details.dateOfBirth) this.form.controls.dateOfBirth.setValue(details.dateOfBirth);
      if (details.gender) this.form.controls.gender.setValue(details.gender);
      if (details.email) this.form.controls.email.setValue(details.email);
      if (details.contactNumber) this.form.controls.contactNumber.setValue(details.contactNumber);
      if (details.address) this.form.controls.address.setValue(details.address);
      if (details.qualification) this.form.controls.qualification.setValue(details.qualification);
      if (details.experienceType) this.form.controls.experienceType.setValue(details.experienceType);
      if (details.preferredLocation) {
        this.form.controls.preferredLocations.setValue([details.preferredLocation]);
      }
      if (details.interestedIn?.length) {
        this.form.controls.interestedIn.setValue(details.interestedIn);
      }
      if (details.recentSalary !== undefined) {
        this.form.controls.recentSalary.setValue(details.recentSalary);
      }
      if (details.expectedSalary !== undefined) {
        this.form.controls.expectedSalary.setValue(details.expectedSalary);
      }
      this.resumeNotice.set(details.manualEntryRequired
        ? details.notice ?? 'Please fill in the form manually.'
        : details.notice
        ? `Resume details filled. ${details.notice}`
        : 'Resume details filled into the application form.');
    }).catch(error => {
      this.resumeNotice.set(error instanceof Error ? error.message : 'Could not read the resume.');
    }).finally(() => this.resumeReading.set(false));
  }

  selectIdentityDocument(kind: 'aadhaar' | 'pan', event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    const extension = file?.name.split('.').pop()?.toLowerCase();
    const error = file && file.size === 0
      ? 'Choose a non-empty PDF, PNG, or JPEG file.'
      : file && file.size > 5 * 1024 * 1024
        ? 'The document must be no larger than 5 MB.'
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

    if (error) {
      input.value = '';
    }
  }

  submit(): void {
    if (this.form.invalid || this.loading()) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();
    const body = new FormData();
    body.append('FullName', value.fullName.trim());
    body.append('DateOfBirth', value.dateOfBirth);
    body.append('Gender', value.gender);
    body.append('ContactNumber', value.contactNumber.trim());
    body.append('Email', value.email.trim());
    body.append('Address', value.address.trim());
    body.append('Qualification', value.qualification.trim());
    value.interestedIn.forEach((item) => body.append('InterestedIn', item));
    body.append('ExperienceType', value.experienceType);
    if (value.experienceType === 'Experience') {
      if (value.experienceYears !== null) body.append('ExperienceYears', String(value.experienceYears));
      if (value.experienceMonths !== null) body.append('ExperienceMonths', String(value.experienceMonths));
    }
    value.preferredLocations.forEach((item) => body.append('PreferredLocations', item));
    if (value.recentSalary !== null) body.append('RecentSalary', String(value.recentSalary));
    if (value.expectedSalary !== null) body.append('ExpectedSalary', String(value.expectedSalary));
    const resume = this.resumeFile();
    if (resume) body.append('Resume', resume, resume.name);
    const aadhaarCardPhoto = this.aadhaarCardPhoto();
    if (aadhaarCardPhoto) {
      body.append('AadhaarCardPhoto', aadhaarCardPhoto, aadhaarCardPhoto.name);
    }
    const panCardPhoto = this.panCardPhoto();
    if (panCardPhoto) {
      body.append('PanCardPhoto', panCardPhoto, panCardPhoto.name);
    }
    this.loading.set(true);
    this.error.set('');
    this.service.submit(body).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: (result) => this.submission.set(result),
      error: (error: HttpErrorResponse) => this.error.set(
        error.status === 429
          ? 'Too many submissions. Please wait before trying again.'
          : error.status === 409
            ? 'Duplicate employee application: an application with this email or contact number already exists.'
            : error.status === 503
              ? (typeof error.error?.detail === 'string'
                ? error.error.detail
                : 'Malware scanning is unavailable. Please retry after the scanning service is restored.')
            : 'Could not submit the application. Please check the form and try again.',
      ),
    });
  }

  resetForm(): void {
    this.submission.set(null);
    this.resumeFile.set(null);
    this.resumeNotice.set('');
    this.resumeUploadStatus.set('');
    this.aadhaarCardPhoto.set(null);
    this.panCardPhoto.set(null);
    this.aadhaarPhotoError.set('');
    this.panPhotoError.set('');
    this.aadhaarUploadStatus.set('');
    this.panUploadStatus.set('');
    this.form.reset({
      fullName: '',
      dateOfBirth: '',
      gender: '',
      contactNumber: '',
      email: '',
      address: '',
      qualification: '',
      interestedIn: [],
      experienceType: '',
      experienceYears: null,
      experienceMonths: null,
      preferredLocations: [],
      recentSalary: null,
      expectedSalary: null,
    });
  }

  private setExperienceValidators(experienceType: string): void {
    const years = this.form.controls.experienceYears;
    const months = this.form.controls.experienceMonths;
    if (experienceType === 'Experience') {
      years.setValidators([Validators.required, Validators.min(0), Validators.max(60), Validators.pattern(/^\d+$/)]);
      months.setValidators([Validators.required, Validators.min(0), Validators.max(11), Validators.pattern(/^\d+$/)]);
    } else {
      years.clearValidators();
      months.clearValidators();
      years.setValue(null, { emitEvent: false });
      months.setValue(null, { emitEvent: false });
    }
    years.updateValueAndValidity({ emitEvent: false });
    months.updateValueAndValidity({ emitEvent: false });
    this.form.updateValueAndValidity({ emitEvent: false });
  }
}

function experienceDurationValidator(control: AbstractControl): ValidationErrors | null {
  if (control.get('experienceType')?.value !== 'Experience') return null;
  return control.get('experienceYears')?.value === 0 && control.get('experienceMonths')?.value === 0
    ? { experienceDurationZero: true }
    : null;
}
