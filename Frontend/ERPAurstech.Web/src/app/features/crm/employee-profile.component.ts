import { DecimalPipe, JsonPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormBuilder,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { CustomSearchDropdownComponent } from '../../core/custom-search-dropdown.component';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import {
  catchError,
  distinctUntilChanged,
  EMPTY,
  finalize,
  forkJoin,
  map,
  of,
  switchMap,
  timer,
} from 'rxjs';
import { AppDateInputComponent } from '../../core/app-date-input.component';
import {
  CountryOption,
  DistrictOption,
  EmployeeAddressDetails,
  EmployeeCatalogOption,
  EmployeeProfile,
  EmployeeDuplicateCheckRequest,
  EmployeeDuplicateCheckResponse,
  StateOption,
  UpdateEmployeeProfileRequest,
} from '../../core/employee-crm.models';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { employeeNameLengthValidator } from '../../core/employee-name.validator';
import { NotificationService } from '../../core/notification.service';
import { EMPLOYEE_SOURCE_OPTIONS } from '../../core/employee-source-options';
import { EmployeeWorkExperienceComponent } from './employee-work-experience.component';
import { AppDatePipe } from '../../core/app-date.pipe';

type AddressFormControls = {
  addressLine1: FormControl<string>;
  addressLine2: FormControl<string>;
  countryId: FormControl<string>;
  stateId: FormControl<string>;
  city: FormControl<string>;
  districtId: FormControl<string>;
  pinCode: FormControl<string>;
  landmark: FormControl<string>;
};

type AddressForm = FormGroup<AddressFormControls>;
type AddressType = 'permanent' | 'present';
type EmployeeProfileFormSection = 'personal' | 'address' | 'identity' | 'workExperience';

type AddressFormValue = {
  addressLine1: string;
  addressLine2: string;
  countryId: string;
  stateId: string;
  city: string;
  districtId: string;
  pinCode: string;
  landmark: string;
};

const EMPTY_DUPLICATE_CHECK: EmployeeDuplicateCheckResponse = {
  email: false,
  mobileNumber: false,
  panNumber: false,
  aadhaarNumber: false,
};

const EMPTY_DUPLICATE_REQUEST: EmployeeDuplicateCheckRequest = {
  email: null,
  mobileNumber: null,
  panNumber: null,
  aadhaarNumber: null,
};

@Component({
  selector: 'app-employee-profile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppDatePipe,
    DecimalPipe,
    JsonPipe,
    MatButtonModule,
    MatCardModule,
    MatCheckboxModule,
    AppDateInputComponent,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    SearchableDropdownModule,
    CustomSearchDropdownComponent,
    MatSnackBarModule,
    ReactiveFormsModule,
    RouterLink,
    EmployeeWorkExperienceComponent,
  ],
  templateUrl: './employee-profile.component.html',
  styleUrl: './employee-crm.scss',
})
export class EmployeeProfileComponent implements OnInit {
  private readonly crm = inject(EmployeeCrmService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly formBuilder = inject(FormBuilder).nonNullable;
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly workExperienceDraft = viewChild(EmployeeWorkExperienceComponent);
  readonly profile = signal<EmployeeProfile | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly accountCreating = signal(false);
  readonly duplicateChecking = signal(false);
  readonly duplicateCheckError = signal('');
  readonly duplicateFields = signal<EmployeeDuplicateCheckResponse>(EMPTY_DUPLICATE_CHECK);
  readonly activeSection = signal<EmployeeProfileFormSection>('personal');
  readonly formSections = [
    { id: 'personal', label: 'Personal Details' },
    { id: 'address', label: 'Address Details' },
    { id: 'identity', label: 'Identity Details' },
    { id: 'workExperience', label: 'Work Experience' },
  ] as const;
  readonly saved = signal(false);
  readonly error = signal('');
  readonly requiresSignIn = signal(false);
  readonly catalogError = signal('');
  readonly catalogsLoading = signal(true);
  readonly countryOptions = signal<CountryOption[]>([]);
  readonly designationOptions = signal<EmployeeCatalogOption[]>([]);
  readonly positionOptions = signal<EmployeeCatalogOption[]>([]);
  readonly departmentOptions = signal<EmployeeCatalogOption[]>([]);
  readonly qualificationOptions = signal<EmployeeCatalogOption[]>([]);
  readonly skillOptions = signal<EmployeeCatalogOption[]>([]);
  readonly permanentStateOptions = signal<StateOption[]>([]);
  readonly permanentDistrictOptions = signal<DistrictOption[]>([]);
  readonly presentStateOptions = signal<StateOption[]>([]);
  readonly presentDistrictOptions = signal<DistrictOption[]>([]);
  readonly employmentStatuses = ['Pending', 'Active', 'On Leave', 'Inactive', 'Terminated'];
  readonly registrationStatuses = ['Draft', 'Submitted', 'Under Review', 'Approved', 'Rejected'];
  readonly employeeSourceOptions = EMPLOYEE_SOURCE_OPTIONS;
  readonly legacyEmployeeSource = signal<string | null>(null);
  private readonly stateLoadSequence: Record<AddressType, number> = {
    permanent: 0,
    present: 0,
  };
  private readonly districtLoadSequence: Record<AddressType, number> = {
    permanent: 0,
    present: 0,
  };
  private lastDuplicateCheckRequest = EMPTY_DUPLICATE_REQUEST;

  readonly form = this.formBuilder.group({
    firstName: ['', [Validators.required, Validators.maxLength(160)]],
    lastName: ['', Validators.maxLength(160)],
    dateOfBirth: '',
    gender: ['', Validators.maxLength(30)],
    panNumber: ['', [Validators.required, Validators.pattern(/^[A-Za-z]{5}[0-9]{4}[A-Za-z]$/)]],
    aadhaarNumber: ['', [Validators.required, Validators.pattern(/^[0-9]{12}$/)]],
    passportNumber: [''],
    passportType: [''],
    passportIssueDate: [''],
    passportExpiryDate: [''],
    passportPlaceOfIssue: [''],
    passportIssuingCountry: [''],
    passportNationality: [''],
    mobileNumber: ['', [Validators.required, Validators.maxLength(32)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
    permanentAddressDetails: this.createAddressFormGroup(),
    presentAddressDetails: this.createAddressFormGroup(),
    isPresentAddressSameAsPermanent: false,
    totalExperienceYears: this.formBuilder.control<number | null>(null, Validators.min(0)),
    qualificationId: '',
    skillIds: this.formBuilder.control<string[]>([]),
    positionId: ['', Validators.required],
    designationId: '',
    departmentId: '',
    employeeSource: ['', Validators.maxLength(100)],
    employmentStatus: ['', Validators.required],
    registrationStatus: ['', Validators.required],
    joiningDate: '',
  }, { validators: [employeeNameLengthValidator] });

  ngOnInit(): void {
    this.monitorDuplicateFields();
    const employeeId = this.route.snapshot.paramMap.get('employeeId');
    if (!employeeId) {
      this.error.set('Employee ID is missing from this page address.');
      this.loading.set(false);
      return;
    }

    this.requiresSignIn.set(false);
    this.loadCatalogs();
    this.crm
      .getEmployee(employeeId)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (employee) => {
          this.profile.set(employee);
          this.legacyEmployeeSource.set(
            employee.employeeSource && !this.employeeSourceOptions.includes(employee.employeeSource)
              ? employee.employeeSource
              : null,
          );
          this.form.patchValue({
            firstName: employee.firstName,
            lastName: employee.lastName,
            dateOfBirth: employee.dateOfBirth ?? '',
            gender: employee.gender ?? '',
            mobileNumber: employee.mobileNumber,
            email: employee.email,
            permanentAddressDetails: this.addressFormValue(employee.permanentAddressDetails),
            presentAddressDetails: this.addressFormValue(employee.presentAddressDetails),
            isPresentAddressSameAsPermanent: employee.isPresentAddressSameAsPermanent,
            totalExperienceYears: employee.totalExperienceYears,
            qualificationId: employee.qualificationId ?? '',
            skillIds: employee.skillIds ?? [],
            positionId: employee.positionId ?? '',
            designationId: employee.designationId ?? '',
            departmentId: employee.departmentId ?? '',
            employeeSource: employee.employeeSource ?? '',
            employmentStatus: employee.employmentStatus,
            registrationStatus: employee.registrationStatus,
            joiningDate: employee.joiningDate ?? '',
          });
          this.loadAddressLocationOptions(
            'permanent',
            employee.permanentAddressDetails?.countryId ?? '',
            employee.permanentAddressDetails?.stateId ?? '',
          );
          if (employee.isPresentAddressSameAsPermanent) {
            this.setPresentAddressSameAsPermanent(true);
          } else {
            this.loadAddressLocationOptions(
              'present',
              employee.presentAddressDetails?.countryId ?? '',
              employee.presentAddressDetails?.stateId ?? '',
            );
          }
        },
        error: (error: HttpErrorResponse) => {
          this.requiresSignIn.set(error.status === 401);
          this.error.set(error.status === 401
            ? 'Your session expired. Sign in again to view this employee profile.'
            : error.status === 403
              ? 'You do not have permission to view this employee profile.'
              : error.status === 404
                ? 'This employee profile could not be found.'
                : error.status === 0
                  ? 'Cannot connect to the service. Check your connection and try again.'
                  : 'Employee profile could not be loaded. Please try again later.');
        },
      });
  }

  private monitorDuplicateFields(): void {
    this.form.valueChanges
      .pipe(
        map(() => this.duplicateCheckRequest()),
        distinctUntilChanged((previous, current) =>
          previous.email === current.email &&
          previous.mobileNumber === current.mobileNumber &&
          previous.panNumber === current.panNumber &&
          previous.aadhaarNumber === current.aadhaarNumber),
        switchMap(request => {
          this.duplicateCheckError.set('');
          this.clearChangedDuplicateFlags(request);
          if (!Object.values(request).some(value => value !== null)) {
            return of(EMPTY_DUPLICATE_CHECK);
          }

          const employeeId = this.profile()?.id;
          if (!employeeId) {
            return of(EMPTY_DUPLICATE_CHECK);
          }

          this.duplicateChecking.set(true);
          return timer(350).pipe(
            switchMap(() => this.crm.checkEmployeeDuplicates(request, employeeId)),
            catchError(() => {
              this.duplicateCheckError.set(
                'Duplicate checking is unavailable. Try again before saving.',
              );
              return EMPTY;
            }),
            finalize(() => this.duplicateChecking.set(false)),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(result => this.applyDuplicateCheck(result));
  }

  private duplicateCheckRequest(): EmployeeDuplicateCheckRequest {
    const email = this.form.controls.email;
    const mobileNumber = this.form.controls.mobileNumber;
    const panNumber = this.form.controls.panNumber;
    const aadhaarNumber = this.form.controls.aadhaarNumber;
    const mobileDigits = mobileNumber.value.replace(/[^0-9]/g, '');

    return {
      email: email.valid && email.value.trim() ? email.value.trim() : null,
      mobileNumber:
        mobileNumber.valid && mobileDigits.length >= 7
          ? mobileNumber.value.trim()
          : null,
      panNumber: panNumber.valid ? panNumber.value.trim().toUpperCase() : null,
      aadhaarNumber: aadhaarNumber.valid ? aadhaarNumber.value.trim() : null,
    };
  }

  private clearChangedDuplicateFlags(request: EmployeeDuplicateCheckRequest): void {
    const previous = this.lastDuplicateCheckRequest;
    this.duplicateFields.update(fields => ({
      email: request.email === previous.email ? fields.email : false,
      mobileNumber:
        request.mobileNumber === previous.mobileNumber ? fields.mobileNumber : false,
      panNumber: request.panNumber === previous.panNumber ? fields.panNumber : false,
      aadhaarNumber:
        request.aadhaarNumber === previous.aadhaarNumber ? fields.aadhaarNumber : false,
    }));
    this.lastDuplicateCheckRequest = request;
  }

  private applyDuplicateCheck(result: EmployeeDuplicateCheckResponse): void {
    const previous = this.duplicateFieldLabels(this.duplicateFields());
    this.duplicateFields.set(result);
    const newlyDetectedFields = this.duplicateFieldLabels(result).filter(field =>
      !previous.includes(field),
    );
    if (newlyDetectedFields.length > 0) {
      this.notifications.error(
        newlyDetectedFields.map(field => `${field} already exists in the system.`).join(' '),
      );
    }
  }

  private duplicateFieldLabels(fields: EmployeeDuplicateCheckResponse): string[] {
    return [
      fields.email ? 'Email address' : null,
      fields.mobileNumber ? 'Mobile number' : null,
      fields.panNumber ? 'PAN card number' : null,
      fields.aadhaarNumber ? 'Aadhaar card number' : null,
    ].filter((field): field is string => field !== null);
  }

  selectSection(section: EmployeeProfileFormSection): void {
    this.error.set('');
    this.activeSection.set(section);
  }

  previousSection(): void {
    this.moveSection(-1);
  }

  nextSection(): void {
    this.moveSection(1);
  }

  sectionStatus(section: EmployeeProfileFormSection): 'Pending' | 'Completed' {
    return this.isSectionComplete(section) ? 'Completed' : 'Pending';
  }

  isSectionComplete(section: EmployeeProfileFormSection): boolean {
    switch (section) {
      case 'personal':
        return [
          this.form.controls.firstName,
          this.form.controls.lastName,
          this.form.controls.dateOfBirth,
          this.form.controls.gender,
          this.form.controls.mobileNumber,
          this.form.controls.email,
          this.form.controls.totalExperienceYears,
          this.form.controls.qualificationId,
          this.form.controls.skillIds,
          this.form.controls.positionId,
          this.form.controls.designationId,
          this.form.controls.departmentId,
          this.form.controls.employeeSource,
          this.form.controls.employmentStatus,
          this.form.controls.registrationStatus,
          this.form.controls.joiningDate,
        ].every(control => control.valid) &&
          !this.form.hasError('employeeNameTooLong') &&
          !this.duplicateFields().email &&
          !this.duplicateFields().mobileNumber;
      case 'address':
        return this.form.controls.permanentAddressDetails.valid &&
          (this.form.controls.isPresentAddressSameAsPermanent.value ||
            this.form.controls.presentAddressDetails.valid);
      case 'identity':
        return this.form.controls.panNumber.valid &&
          this.form.controls.aadhaarNumber.valid &&
          !this.duplicateFields().panNumber &&
          !this.duplicateFields().aadhaarNumber;
      case 'workExperience':
        return this.workExperienceDraft()?.isDraftReadyAndValid() ?? false;
    }
  }

  private moveSection(offset: -1 | 1): void {
    const currentIndex = this.formSections.findIndex(
      section => section.id === this.activeSection(),
    );
    const nextIndex = currentIndex + offset;
    if (nextIndex >= 0 && nextIndex < this.formSections.length) {
      const nextSection = this.formSections[nextIndex];
      if (nextSection) {
        this.selectSection(nextSection.id);
      }
    }
  }

  skillOptionId(option: EmployeeCatalogOption): string {
    return option.id;
  }

  private createAddressFormGroup(): AddressForm {
    return this.formBuilder.group({
      addressLine1: ['', [Validators.required, Validators.maxLength(500)]],
      addressLine2: ['', Validators.maxLength(500)],
      countryId: ['', Validators.required],
      stateId: ['', Validators.required],
      city: ['', [Validators.required, Validators.maxLength(160)]],
      districtId: '',
      pinCode: ['', [Validators.required, Validators.maxLength(20)]],
      landmark: ['', Validators.maxLength(200)],
    });
  }

  private addressForm(type: AddressType): AddressForm {
    return type === 'permanent'
      ? this.form.controls.permanentAddressDetails
      : this.form.controls.presentAddressDetails;
  }

  onAddressCountryChange(type: AddressType, countryId: string): void {
    const address = this.addressForm(type);
    address.controls.stateId.setValue('');
    address.controls.districtId.setValue('');
    this.stateOptionsFor(type).set([]);
    this.districtOptionsFor(type).set([]);
    const sequence = ++this.stateLoadSequence[type];
    this.districtLoadSequence[type]++;
    if (!countryId) {
      return;
    }

    this.crm.getStates(countryId).subscribe({
      next: (states) => {
        if (sequence === this.stateLoadSequence[type]) {
          this.stateOptionsFor(type).set(states);
        }
      },
      error: () => this.catalogError.set('States could not be loaded for the selected country.'),
    });
  }

  onAddressStateChange(type: AddressType, stateId: string): void {
    this.addressForm(type).controls.districtId.setValue('');
    this.districtOptionsFor(type).set([]);
    const sequence = ++this.districtLoadSequence[type];
    if (!stateId) {
      return;
    }

    this.crm.getDistricts(stateId).subscribe({
      next: (districts) => {
        if (sequence === this.districtLoadSequence[type]) {
          this.districtOptionsFor(type).set(districts);
        }
      },
      error: () => this.catalogError.set('Districts could not be loaded for the selected state.'),
    });
  }

  setPresentAddressSameAsPermanent(isSame: boolean): void {
    const presentAddress = this.form.controls.presentAddressDetails;
    if (isSame) {
      const permanentAddress = this.form.controls.permanentAddressDetails.getRawValue();
      presentAddress.patchValue(permanentAddress);
      presentAddress.disable();
      this.loadAddressLocationOptions(
        'present',
        permanentAddress.countryId,
        permanentAddress.stateId,
      );
      return;
    }

    presentAddress.enable();
    const values = presentAddress.getRawValue();
    this.loadAddressLocationOptions('present', values.countryId, values.stateId);
  }

  private loadAddressLocationOptions(
    type: AddressType,
    countryId: string,
    stateId: string,
  ): void {
    const stateSequence = ++this.stateLoadSequence[type];
    if (!countryId) {
      return;
    }

    this.crm.getStates(countryId).subscribe({
      next: (states) => {
        if (stateSequence !== this.stateLoadSequence[type]) {
          return;
        }
        this.stateOptionsFor(type).set(states);
        if (!stateId) {
          return;
        }

        const districtSequence = ++this.districtLoadSequence[type];
        this.crm.getDistricts(stateId).subscribe({
          next: (districts) => {
            if (districtSequence === this.districtLoadSequence[type]) {
              this.districtOptionsFor(type).set(districts);
            }
          },
          error: () => this.catalogError.set('Districts could not be loaded for the selected state.'),
        });
      },
      error: () => this.catalogError.set('States could not be loaded for the selected country.'),
    });
  }

  private stateOptionsFor(type: AddressType) {
    return type === 'permanent' ? this.permanentStateOptions : this.presentStateOptions;
  }

  private districtOptionsFor(type: AddressType) {
    return type === 'permanent' ? this.permanentDistrictOptions : this.presentDistrictOptions;
  }

  private addressFormValue(address: EmployeeAddressDetails | null): AddressFormValue {
    return {
      addressLine1: address?.addressLine1 ?? '',
      addressLine2: address?.addressLine2 ?? '',
      countryId: address?.countryId ?? '',
      stateId: address?.stateId ?? '',
      city: address?.city ?? '',
      districtId: address?.districtId ?? '',
      pinCode: address?.pinCode ?? '',
      landmark: address?.landmark ?? '',
    };
  }

  private toAddressDetails(value: AddressFormValue): EmployeeAddressDetails {
    return {
      addressLine1: value.addressLine1.trim(),
      addressLine2: value.addressLine2.trim() || null,
      countryId: value.countryId,
      stateId: value.stateId,
      city: value.city.trim(),
      districtId: value.districtId || null,
      pinCode: value.pinCode.trim(),
      landmark: value.landmark.trim() || null,
    };
  }

  private formatAddress(address: EmployeeAddressDetails): string {
    return [
      address.addressLine1,
      address.addressLine2,
      address.city,
      address.pinCode,
      address.landmark,
    ]
      .filter((value): value is string => !!value)
      .join(', ');
  }

  private loadCatalogs(): void {
    forkJoin({
      countries: this.crm.getCountries(),
      positions: this.crm.getPositions(),
      designations: this.crm.getEmployeeCatalog('designations'),
      departments: this.crm.getEmployeeCatalog('departments'),
      qualifications: this.crm.getEmployeeCatalog('qualifications'),
      skills: this.crm.getEmployeeCatalog('skills'),
    })
      .pipe(finalize(() => this.catalogsLoading.set(false)))
      .subscribe({
        next: (catalogs) => {
          this.countryOptions.set(catalogs.countries);
          this.positionOptions.set(catalogs.positions);
          this.designationOptions.set(catalogs.designations);
          this.departmentOptions.set(catalogs.departments);
          this.qualificationOptions.set(catalogs.qualifications);
          this.skillOptions.set(catalogs.skills);
        },
        error: () => {
          this.catalogError.set('Employee dropdown options could not be loaded. Refresh and try again.');
        },
      });
  }

  createEmployeeLogin(employee: EmployeeProfile): void {
    if (this.accountCreating() || employee.hasLinkedAccount) return;

    this.accountCreating.set(true);
    this.error.set('');
    this.crm.inviteEmployeeAccount(employee.id).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.accountCreating.set(false)),
    ).subscribe({
      next: result => {
        const temporaryPassword = result.temporaryPassword;
        this.profile.update(profile => profile ? { ...profile, hasLinkedAccount: true } : profile);
        if (temporaryPassword) {
          this.notifications.success(
            `Employee login created. Email: ${employee.email} | Temporary password: ${temporaryPassword}`,
            20000,
          );
        } else {
          this.notifications.success('Employee login created successfully.', 5000);
        }
      },
      error: (error: HttpErrorResponse) => {
        const detail = (error.error as { detail?: string; title?: string } | null);
        this.error.set(detail?.detail || detail?.title ||
          'The employee login could not be created.');
      },
    });
  }

  save(employee: EmployeeProfile): void {
    if (this.activeSection() !== 'workExperience' || this.saving()) {
      return;
    }

    this.saved.set(false);
    this.error.set('');
    const duplicateFields = this.duplicateFieldLabels(this.duplicateFields());
    if (duplicateFields.length > 0) {
      this.activeSection.set(
        this.duplicateFields().email || this.duplicateFields().mobileNumber
          ? 'personal'
          : 'identity',
      );
      this.error.set(duplicateFields.map(field => `${field} already exists in the system.`).join(' '));
      return;
    }
    const workExperienceDraft = this.workExperienceDraft();
    const workExperiences = workExperienceDraft?.getDraft();
    if (!workExperiences) {
      this.activeSection.set('workExperience');
      this.error.set(workExperienceDraft?.loaded()
        ? 'Complete the work-experience fields before saving.'
        : 'Work experience must finish loading before you can save.');
      return;
    }

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      const firstIncomplete = this.formSections.find(
        section => section.id !== 'workExperience' && !this.isSectionComplete(section.id),
      );
      if (firstIncomplete) {
        this.activeSection.set(firstIncomplete.id);
      }
      this.error.set(this.form.hasError('employeeNameTooLong')
        ? 'First and last name must be 160 characters or fewer.'
        : 'Complete the required fields in each section before saving.');
      return;
    }

    const values = this.form.getRawValue();
    const permanentAddressDetails = this.toAddressDetails(values.permanentAddressDetails);
    const presentAddressDetails = values.isPresentAddressSameAsPermanent
      ? null
      : this.toAddressDetails(values.presentAddressDetails);
    const presentAddressForLegacy = presentAddressDetails ?? permanentAddressDetails;
    const request: UpdateEmployeeProfileRequest = {
      ...values,
      dateOfBirth: values.dateOfBirth || null,
      gender: values.gender.trim() || null,
      panNumber: values.panNumber.trim().toUpperCase(),
      aadhaarNumber: values.aadhaarNumber.trim(),
      workExperiences,
      permanentAddress: this.formatAddress(permanentAddressDetails),
      currentAddress: this.formatAddress(presentAddressForLegacy),
      permanentAddressDetails,
      presentAddressDetails,
      isPresentAddressSameAsPermanent: values.isPresentAddressSameAsPermanent,
      cityLocation: presentAddressForLegacy.city,
      qualificationId: values.qualificationId || null,
      skillIds: values.skillIds,
      positionId: values.positionId,
      designationId: values.designationId || null,
      departmentId: values.departmentId || null,
      employeeSource: values.employeeSource.trim() || null,
      joiningDate: values.joiningDate || null,
      version: employee.version,
    };

    this.saving.set(true);
    this.crm
      .updateEmployee(employee.id, request)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (updated) => {
          this.profile.set(updated);
          this.saved.set(true);
          this.notifications.success('Employee profile updated.');
          void this.router.navigate(['/crm/employees']);
        },
        error: (error: HttpErrorResponse) => {
          const problem = error.error as { code?: unknown; detail?: unknown } | null;
          this.error.set(
            error.status === 409 && problem?.code === 'duplicate_employee_record' &&
              typeof problem.detail === 'string'
              ? problem.detail
              : error.status === 409
                ? 'This profile was changed by another staff member. Reload the page before saving.'
                : this.validationMessage(error),
          );
        },
      });
  }

  private validationMessage(error: HttpErrorResponse): string {
    const body = error.error as { errors?: Record<string, unknown> } | null;
    const messages = Object.values(body?.errors ?? {}).flatMap((value) =>
      Array.isArray(value)
        ? value.filter((message): message is string => typeof message === 'string')
        : [],
    );
    return messages.length
      ? messages.join(' ')
      : 'The profile could not be saved. Check the form and try again.';
  }

}
