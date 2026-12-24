import { Component, inject, OnInit, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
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
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { finalize } from 'rxjs';
import { AppDateInputComponent } from '../../core/app-date-input.component';
import { AuthService } from '../../core/auth.service';
import {
  EmployeeRegistrationResponse,
  EmployeeWorkExperienceRegistration,
} from '../../core/auth.models';
import { EmployeeCatalogOption } from '../../core/employee-crm.models';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { NotificationService } from '../../core/notification.service';

function matchingPasswords(control: AbstractControl): ValidationErrors | null {
  return control.get('password')?.value === control.get('confirmPassword')?.value
    ? null
    : { passwordsDoNotMatch: true };
}

type WorkExperienceControls = {
  companyName: FormControl<string>;
  designation: FormControl<string>;
  employmentType: FormControl<string>;
  location: FormControl<string>;
  startDate: FormControl<string>;
  endDate: FormControl<string>;
  currentlyWorking: FormControl<boolean>;
  skills: FormControl<string>;
  responsibilities: FormControl<string>;
};

type WorkExperienceForm = FormGroup<WorkExperienceControls>;

function workExperienceDateRange(control: AbstractControl): ValidationErrors | null {
  const start = control.get('startDate')?.value;
  const end = control.get('endDate')?.value;
  const currentlyWorking = control.get('currentlyWorking')?.value;
  return typeof start === 'string' && typeof end === 'string' && start && end && currentlyWorking !== true && end < start
    ? { endBeforeStart: true }
    : null;
}

@Component({
  selector: 'app-employee-register',
  imports: [
    MatButtonModule,
    MatCardModule,
    MatCheckboxModule,
    AppDateInputComponent,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSnackBarModule,
    MatSelectModule,
    SearchableDropdownModule,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './employee-register.component.html',
  styleUrls: ['./auth-form.scss', './employee-register.component.scss'],
})
export class EmployeeRegisterComponent implements OnInit {
  private readonly formBuilder = inject(FormBuilder).nonNullable;
  private readonly auth = inject(AuthService);
  private readonly crm = inject(EmployeeCrmService);
  private readonly notifications = inject(NotificationService);

  readonly loading = signal(false);
  readonly companyCatalogLoading = signal(true);
  readonly companyCatalogError = signal('');
  readonly companyOptions = signal<EmployeeCatalogOption[]>([]);
  readonly error = signal('');
  readonly registration = signal<EmployeeRegistrationResponse | null>(null);
  readonly today = new Date();
  readonly employmentTypes = ['Full-Time', 'Part-Time', 'Contract', 'Internship'];
  readonly form = this.formBuilder.group(
    {
      fullName: ['', [Validators.required, Validators.maxLength(160)]],
      dateOfBirth: [''],
      gender: ['', Validators.maxLength(30)],
      mobileNumber: ['', [Validators.required, Validators.maxLength(32)]],
      email: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
      panNumber: ['', [Validators.required, Validators.pattern(/^[A-Za-z]{5}[0-9]{4}[A-Za-z]$/)]],
      aadhaarNumber: ['', [Validators.required, Validators.pattern(/^[0-9]{12}$/)]],
      password: ['', [
        Validators.required,
        Validators.minLength(12),
        Validators.pattern(/(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9])(?=.*[^a-zA-Z0-9])/),
      ]],
      confirmPassword: ['', Validators.required],
      permanentAddress: ['', Validators.maxLength(500)],
      currentAddress: ['', Validators.maxLength(500)],
      totalExperienceYears: [null as number | null, [Validators.min(0), Validators.max(999.99)]],
      workExperiences: new FormArray<WorkExperienceForm>([]),
    },
    { validators: matchingPasswords },
  );

  get workExperienceArray(): FormArray<WorkExperienceForm> {
    return this.form.controls.workExperiences;
  }

  ngOnInit(): void {
    this.crm.getEmployeeCatalog('companies')
      .pipe(finalize(() => this.companyCatalogLoading.set(false)))
      .subscribe({
        next: (companies) => this.companyOptions.set(companies),
        error: () => this.companyCatalogError.set('Company options could not be loaded. Work experience cannot be added right now.'),
      });
  }

  addExperience(): void {
    if (this.companyCatalogLoading() || this.companyCatalogError() || !this.companyOptions().length) {
      return;
    }

    this.workExperienceArray.push(this.createWorkExperienceForm());
  }

  removeExperience(index: number): void {
    this.workExperienceArray.removeAt(index);
  }

  setCurrentlyWorking(index: number, currentlyWorking: boolean): void {
    const endDate = this.workExperienceArray.at(index).controls.endDate;
    if (currentlyWorking) {
      endDate.reset('', { emitEvent: false });
      endDate.clearValidators();
      endDate.disable({ emitEvent: false });
    } else {
      endDate.enable({ emitEvent: false });
      endDate.setValidators(Validators.required);
    }
    endDate.updateValueAndValidity({ emitEvent: false });
  }

  submit(): void {
    this.error.set('');
    if (this.form.invalid || this.loading()) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();
    const { confirmPassword: _confirmPassword, workExperiences, ...request } = value;
    const registrationExperiences: EmployeeWorkExperienceRegistration[] = [];
    for (const experience of workExperiences) {
      if (!experience.startDate || (!experience.currentlyWorking && !experience.endDate)) {
        this.error.set('Please complete the dates for each work experience or mark it as current.');
        this.form.markAllAsTouched();
        return;
      }

      registrationExperiences.push({
        companyName: experience.companyName.trim(),
        designation: experience.designation.trim(),
        employmentType: experience.employmentType,
        location: experience.location.trim(),
        startDate: experience.startDate,
        endDate: experience.currentlyWorking || !experience.endDate
          ? null
          : experience.endDate,
        currentlyWorking: experience.currentlyWorking,
        skills: experience.skills.trim() || null,
        responsibilities: experience.responsibilities.trim() || null,
      });
    }

    this.loading.set(true);
    this.auth.registerEmployee({
      ...request,
      dateOfBirth: request.dateOfBirth || null,
      gender: request.gender.trim() || null,
      permanentAddress: request.permanentAddress.trim() || null,
      currentAddress: request.currentAddress.trim() || null,
      workExperiences: registrationExperiences,
    }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: (response) => {
        this.registration.set(response);
        this.notifications.success('Employee registration submitted.');
      },
      error: (error: HttpErrorResponse) => {
        this.error.set(error.status === 400
          ? 'Please review the highlighted fields and submit again.'
          : 'Employee registration could not be submitted. Check your connection and try again.');
      },
    });
  }

  private createWorkExperienceForm(): WorkExperienceForm {
    return new FormGroup<WorkExperienceControls>(
      {
        companyName: new FormControl('', {
          nonNullable: true,
          validators: [Validators.required, Validators.maxLength(200)],
        }),
        designation: new FormControl('', {
          nonNullable: true,
          validators: [Validators.required, Validators.maxLength(160)],
        }),
        employmentType: new FormControl('', {
          nonNullable: true,
          validators: Validators.required,
        }),
        location: new FormControl('', {
          nonNullable: true,
          validators: [Validators.required, Validators.maxLength(200)],
        }),
        startDate: new FormControl('', {
          nonNullable: true,
          validators: Validators.required,
        }),
        endDate: new FormControl('', {
          nonNullable: true,
          validators: Validators.required,
        }),
        currentlyWorking: new FormControl(false, { nonNullable: true }),
        skills: new FormControl('', {
          nonNullable: true,
          validators: Validators.maxLength(1000),
        }),
        responsibilities: new FormControl('', {
          nonNullable: true,
          validators: Validators.maxLength(2000),
        }),
      },
      { validators: workExperienceDateRange },
    );
  }
}
