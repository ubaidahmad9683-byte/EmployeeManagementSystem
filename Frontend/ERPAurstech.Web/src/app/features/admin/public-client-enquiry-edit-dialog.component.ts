import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';
import { ClientEnquiryRequest, ClientEnquiryRequirementRequest } from '../../core/client-enquiry.models';
import { PublicClientEnquiry, PublicClientEnquiryRequirement } from '../../core/public-submissions.models';
import { PublicSubmissionsService } from '../../core/public-submissions.service';

interface ClientEnquiryRequirementControls {
  category: FormControl<string>;
  otherCategory: FormControl<string>;
  quantity: FormControl<number>;
  workingShift: FormControl<string>;
  workingHours: FormControl<number>;
  salaryRange: FormControl<string>;
  experienceRequirement: FormControl<string>;
}

@Component({
  selector: 'app-public-client-enquiry-edit-dialog',
  standalone: true,
  imports: [
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    SearchableDropdownModule,
    ReactiveFormsModule,
  ],
  templateUrl: './public-client-enquiry-edit-dialog.component.html',
  styleUrl: './public-client-enquiry-edit-dialog.component.scss',
})
export class PublicClientEnquiryEditDialogComponent {
  readonly data = inject<PublicClientEnquiry>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<PublicClientEnquiryEditDialogComponent, PublicClientEnquiry>);
  private readonly formBuilder = inject(FormBuilder).nonNullable;
  private readonly destroyRef = inject(DestroyRef);
  private readonly service = inject(PublicSubmissionsService);

  readonly error = signal('');
  readonly saving = signal(false);

  readonly companyTypes = ['Hospital', 'Clinic', 'Nursing Home', 'Diagnostic Centre', 'Other'];
  readonly requirementCategories = [
    'Skilled', 'Semi-Skilled', 'Unskilled', 'Technical', 'Non-Technical',
    'Supervisor', 'Helper', 'Security', 'Housekeeping', 'Other',
  ];
  readonly workingShifts = ['Day', 'General', 'Second', 'Night'];
  readonly workingHours = [8, 9, 10, 12];
  readonly salaryRanges = ['10K - 12K', '12K - 15K', '15K - 20K', '20K+'];
  readonly experienceOptions = ['Fresher', '0 - 1 years', '1 - 3 years', '3 - 5 years', '5 - 10 years', '10+ years'];

  readonly form = this.formBuilder.group({
    companyType: [this.data.companyType, Validators.required],
    otherCompanyType: [this.data.otherCompanyType ?? '', Validators.maxLength(100)],
    companyName: [this.data.companyName, [Validators.required, Validators.maxLength(200)]],
    location: [this.data.location, [Validators.required, Validators.maxLength(200)]],
    contactPersonName: [this.data.contactPersonName, [Validators.required, Validators.maxLength(160)]],
    contactPersonPosition: [this.data.contactPersonPosition, [Validators.required, Validators.maxLength(120)]],
    contactNumber: [this.data.contactNumber, [Validators.required, Validators.pattern(/^[+0-9() .-]{7,32}$/)]],
    email: [this.data.email, [Validators.required, Validators.email, Validators.maxLength(256)]],
    requirementAvailable: [this.data.requirementAvailable, Validators.required],
    requirements: this.formBuilder.array(
      this.data.requirements.map(requirement => this.createRequirement(requirement)),
    ),
  }, { validators: clientEnquiryValidator });

  constructor() {
    this.form.controls.requirementAvailable.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(available => this.setRequirementsEnabled(available));
    this.setRequirementsEnabled(this.form.controls.requirementAvailable.value);
  }

  get requirements(): FormArray<FormGroup<ClientEnquiryRequirementControls>> {
    return this.form.controls.requirements;
  }

  addRequirement(): void {
    this.requirements.push(this.createRequirement());
    this.form.updateValueAndValidity();
  }

  removeRequirement(index: number): void {
    this.requirements.removeAt(index);
    this.form.updateValueAndValidity();
  }

  save(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }

    const values = this.form.getRawValue();
    const request: ClientEnquiryRequest = {
      companyType: values.companyType,
      otherCompanyType: values.companyType === 'Other' ? values.otherCompanyType.trim() : null,
      companyName: values.companyName.trim(),
      location: values.location.trim(),
      contactPersonName: values.contactPersonName.trim(),
      contactPersonPosition: values.contactPersonPosition.trim(),
      contactNumber: values.contactNumber.trim(),
      email: values.email.trim(),
      requirementAvailable: values.requirementAvailable,
      requirements: values.requirementAvailable
        ? values.requirements.map(requirement => ({
          category: requirement.category,
          otherCategory: requirement.category === 'Other' ? requirement.otherCategory.trim() || null : null,
          quantity: Number(requirement.quantity),
          workingShift: requirement.workingShift,
          workingHours: Number(requirement.workingHours),
          salaryRange: requirement.salaryRange,
          experienceRequirement: requirement.experienceRequirement,
        }))
        : [],
    };

    this.error.set('');
    this.saving.set(true);
    this.service.updateClientEnquiry(this.data.id, request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: enquiry => this.dialogRef.close(enquiry),
        error: error => {
          this.error.set(this.getErrorMessage(error));
          this.saving.set(false);
        },
      });
  }

  private createRequirement(
    requirement?: PublicClientEnquiryRequirement | ClientEnquiryRequirementRequest,
  ): FormGroup<ClientEnquiryRequirementControls> {
    return this.formBuilder.group({
      category: [requirement?.category ?? '', Validators.required],
      otherCategory: [requirement?.otherCategory ?? '', Validators.maxLength(100)],
      quantity: [
        requirement?.quantity ?? 1,
        [Validators.required, Validators.min(1), Validators.max(100000), Validators.pattern(/^\d+$/)],
      ],
      workingShift: [requirement?.workingShift ?? '', Validators.required],
      workingHours: [requirement?.workingHours ?? 8, Validators.required],
      salaryRange: [requirement?.salaryRange ?? '', [Validators.required, Validators.maxLength(40)]],
      experienceRequirement: [requirement?.experienceRequirement ?? '', [Validators.required, Validators.maxLength(40)]],
    }, { validators: otherCategoryValidator });
  }

  private setRequirementsEnabled(available: boolean): void {
    if (available) {
      this.requirements.enable({ emitEvent: false });
    } else {
      this.requirements.disable({ emitEvent: false });
    }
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
    return 'Could not save this manpower requirement. Please try again.';
  }
}

function clientEnquiryValidator(control: AbstractControl): ValidationErrors | null {
  const companyType = control.get('companyType')?.value;
  const otherCompanyType = control.get('otherCompanyType')?.value;
  if (companyType === 'Other' && !String(otherCompanyType ?? '').trim()) {
    return { otherCompanyTypeRequired: true };
  }

  const requirementAvailable = control.get('requirementAvailable')?.value === true;
  const requirements = control.get('requirements');
  if (requirementAvailable && requirements instanceof FormArray && requirements.length === 0) {
    return { requirementsRequired: true };
  }
  return null;
}

function otherCategoryValidator(control: AbstractControl): ValidationErrors | null {
  const category = control.get('category')?.value;
  const otherCategory = control.get('otherCategory')?.value;
  return category === 'Other' && !String(otherCategory ?? '').trim()
    ? { otherCategoryRequired: true }
    : null;
}
