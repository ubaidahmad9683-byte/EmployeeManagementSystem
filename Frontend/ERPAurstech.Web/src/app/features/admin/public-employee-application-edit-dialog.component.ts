import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, EventEmitter, inject, Output, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';
import { AppDateInputComponent } from '../../core/app-date-input.component';
import { PublicEmployeeApplication } from '../../core/public-submissions.models';
import { PublicSubmissionsService } from '../../core/public-submissions.service';

@Component({
  selector: 'app-public-employee-application-edit-dialog',
  standalone: true,
  imports: [
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    SearchableDropdownModule,
    AppDateInputComponent,
    ReactiveFormsModule,
  ],
  templateUrl: './public-employee-application-edit-dialog.component.html',
  styleUrl: './public-employee-application-edit-dialog.component.scss',
})
export class PublicEmployeeApplicationEditDialogComponent {
  readonly data = inject<PublicEmployeeApplication>(MAT_DIALOG_DATA);
  private readonly formBuilder = inject(FormBuilder).nonNullable;
  private readonly destroyRef = inject(DestroyRef);
  private readonly service = inject(PublicSubmissionsService);

  @Output() readonly saved = new EventEmitter<PublicEmployeeApplication>();
  @Output() readonly cancelled = new EventEmitter<void>();

  readonly error = signal('');
  readonly saving = signal(false);
  readonly selectedResume = signal<File | null>(null);

  readonly genders = ['Male', 'Female', 'Other'];
  readonly interests = [
    'Office Administration', 'Accounts', 'HR', 'Operations', 'Sales', 'Marketing',
    'Customer Service', 'Security', 'Housekeeping', 'Technical', 'Healthcare', 'Other',
  ];
  readonly locations = [
    'Mumbai', 'Pune', 'Delhi', 'Bangalore', 'Chennai', 'Hyderabad', 'Ahmedabad', 'Kolkata', 'Any Location',
  ];
  readonly experienceTypes = ['Fresher', 'Experience'];
  private readonly allowMissingExperienceDuration =
    this.data.experienceType === 'Experience' &&
    this.data.experienceYears === null &&
    this.data.experienceMonths === null;

  readonly form = this.formBuilder.group({
    fullName: [this.data.fullName, [Validators.required, Validators.maxLength(160)]],
    dateOfBirth: [this.data.dateOfBirth, Validators.required],
    gender: [this.data.gender, [Validators.required, Validators.maxLength(30)]],
    contactNumber: [this.data.contactNumber, [Validators.required, Validators.pattern(/^[+0-9() .-]{7,32}$/)]],
    email: [this.data.email, [Validators.required, Validators.email, Validators.maxLength(256)]],
    address: [this.data.address, [Validators.required, Validators.maxLength(500)]],
    qualification: [this.data.qualification, [Validators.required, Validators.maxLength(200)]],
    interestedIn: [this.data.interestedIn, [Validators.required, Validators.minLength(1)]],
    experienceType: [this.data.experienceType, Validators.required],
    experienceYears: [this.data.experienceYears],
    experienceMonths: [this.data.experienceMonths],
    preferredLocations: [this.data.preferredLocations, [Validators.required, Validators.minLength(1)]],
    recentSalary: [this.data.recentSalary, Validators.min(0)],
    expectedSalary: [this.data.expectedSalary, Validators.min(0)],
    removeResume: this.formBuilder.control(false),
  }, {
    validators: control => experienceDurationValidator(control, this.allowMissingExperienceDuration),
  });

  constructor() {
    this.form.controls.experienceType.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(experienceType => this.setExperienceValidators(experienceType));
    this.setExperienceValidators(this.form.controls.experienceType.value);
  }

  selectResume(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.selectedResume.set(input.files?.[0] ?? null);
    if (this.selectedResume()) {
      this.form.controls.removeResume.setValue(false);
    }
  }

  onRemoveResumeChange(): void {
    if (this.form.controls.removeResume.value) {
      this.selectedResume.set(null);
    }
  }

  save(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }

    const values = this.form.getRawValue();
    const body = new FormData();
    body.append('FullName', values.fullName.trim());
    body.append('DateOfBirth', values.dateOfBirth);
    body.append('Gender', values.gender);
    body.append('ContactNumber', values.contactNumber.trim());
    body.append('Email', values.email.trim());
    body.append('Address', values.address.trim());
    body.append('Qualification', values.qualification.trim());
    values.interestedIn.forEach(value => body.append('InterestedIn', value));
    body.append('ExperienceType', values.experienceType);
    if (values.experienceType === 'Experience') {
      if (values.experienceYears !== null) body.append('ExperienceYears', String(values.experienceYears));
      if (values.experienceMonths !== null) body.append('ExperienceMonths', String(values.experienceMonths));
    }
    values.preferredLocations.forEach(value => body.append('PreferredLocations', value));
    if (values.recentSalary !== null) body.append('RecentSalary', String(values.recentSalary));
    if (values.expectedSalary !== null) body.append('ExpectedSalary', String(values.expectedSalary));
    body.append('RemoveResume', String(values.removeResume));
    const resume = this.selectedResume();
    if (resume) body.append('Resume', resume, resume.name);

    this.error.set('');
    this.saving.set(true);
    this.service.updateEmployeeApplication(this.data.id, body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: application => this.saved.emit(application),
        error: error => {
          this.error.set(this.getErrorMessage(error));
          this.saving.set(false);
        },
      });
  }

  private setExperienceValidators(experienceType: string): void {
    const years = this.form.controls.experienceYears;
    const months = this.form.controls.experienceMonths;
    if (experienceType === 'Experience') {
      const durationRequired = !(
        this.allowMissingExperienceDuration &&
        years.value === null &&
        months.value === null
      );
      years.setValidators([
        ...(durationRequired ? [Validators.required] : []),
        Validators.min(0),
        Validators.max(60),
        Validators.pattern(/^\d+$/),
      ]);
      months.setValidators([
        ...(durationRequired ? [Validators.required] : []),
        Validators.min(0),
        Validators.max(11),
        Validators.pattern(/^\d+$/),
      ]);
    } else {
      years.clearValidators();
      months.clearValidators();
      years.setValue(null);
      months.setValue(null);
    }
    years.updateValueAndValidity({ emitEvent: false });
    months.updateValueAndValidity({ emitEvent: false });
    this.form.updateValueAndValidity({ emitEvent: false });
  }

  private getErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const body = error.error as { detail?: unknown; title?: unknown; errors?: Record<string, unknown> } | null;
      if (typeof body?.detail === 'string') return body.detail;
      if (typeof body?.title === 'string') return body.title;
      if (body?.errors) {
        const messages = Object.values(body.errors).flatMap(value =>
          Array.isArray(value) ? value.filter((message): message is string => typeof message === 'string') : [],
        );
        if (messages.length) return messages.join(' ');
      }
    }
    return 'Could not save this application. Please try again.';
  }
}

function experienceDurationValidator(
  control: AbstractControl,
  allowMissingDuration: boolean,
): ValidationErrors | null {
  if (control.get('experienceType')?.value !== 'Experience') {
    return null;
  }

  const years = control.get('experienceYears')?.value;
  const months = control.get('experienceMonths')?.value;
  if (years === null && months === null && allowMissingDuration) {
    return null;
  }
  if (years === null || months === null) {
    return { experienceDurationIncomplete: true };
  }
  return years === 0 && months === 0 ? { experienceDurationZero: true } : null;
}
