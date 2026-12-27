import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { MatSelectModule } from '@angular/material/select';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { CustomSearchDropdownComponent } from '../../core/custom-search-dropdown.component';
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
  EmployeeExperienceLetterExtractor,
  ExtractedExperienceDetails,
} from '../../core/employee-experience-letter-extractor.service';
import {
  CountryOption,
  CreateEmployeeRecordRequest,
  DistrictOption,
  EmployeeDuplicateCheckRequest,
  EmployeeDuplicateCheckResponse,
  EmployeeCatalogOption,
  EmployeeAddressDetails,
  EmployeeDocument,
  EmployeePassport,
  EmployeeProfile,
  StateOption,
} from '../../core/employee-crm.models';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { DeleteConfirmationDialogComponent } from '../../core/delete-confirmation-dialog.component';
import { employeeNameLengthValidator } from '../../core/employee-name.validator';
import { EMPLOYEE_SOURCE_OPTIONS } from '../../core/employee-source-options';
import { NotificationService } from '../../core/notification.service';

type ExperienceCertificateType = 'Experience Letter' | 'Relieving Letter';

type WorkExperienceControls = {
  companyName: FormControl<string>;
  designation: FormControl<string>;
  employmentType: FormControl<string>;
  location: FormControl<string>;
  workMode: FormControl<string>;
  startDate: FormControl<string>;
  endDate: FormControl<string>;
  currentlyWorking: FormControl<boolean>;
  skills: FormControl<string>;
  responsibilities: FormControl<string>;
  experienceCertificateType: FormControl<ExperienceCertificateType>;
  experienceCertificate: FormControl<File | null>;
};

type WorkExperienceForm = FormGroup<WorkExperienceControls>;

type AddressFormControls = {
  addressLine1: FormControl<string>;
  countryId: FormControl<string>;
  stateId: FormControl<string>;
  city: FormControl<string>;
  districtId: FormControl<string>;
  pinCode: FormControl<string>;
  landmark: FormControl<string>;
};

type AddressForm = FormGroup<AddressFormControls>;
type AddressType = 'permanent' | 'present';

type AddressFormValue = {
  addressLine1: string;
  countryId: string;
  stateId: string;
  city: string;
  districtId: string;
  pinCode: string;
  landmark: string;
};

type EmployeeFormSection = 'personal' | 'address' | 'identity' | 'workExperience';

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

function validateWorkExperienceDates(control: AbstractControl): ValidationErrors | null {
  const startDateValue = control.get('startDate')?.value;
  const endDateValue = control.get('endDate')?.value;
  const startDate = typeof startDateValue === 'string' ? startDateValue : '';
  const endDate = typeof endDateValue === 'string' ? endDateValue : '';
  const currentlyWorking = control.get('currentlyWorking')?.value === true;
  const today = new Date().toISOString().slice(0, 10);

  if (startDate && startDate > today) {
    return { startDateInFuture: true };
  }
  if (currentlyWorking && endDate) {
    return { currentExperienceEndDate: true };
  }
  if (!currentlyWorking && !endDate) {
    return { endDateRequired: true };
  }
  if (endDate && (endDate < startDate || endDate > today)) {
    return { endDateInvalid: true };
  }
  return null;
}

@Component({
  selector: 'app-employee-create',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButtonModule,
    MatCardModule,
    MatCheckboxModule,
    AppDateInputComponent,
    MatFormFieldModule,
    MatDialogModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    SearchableDropdownModule,
    CustomSearchDropdownComponent,
    MatSnackBarModule,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './employee-create.component.html',
  styleUrl: './employee-create.scss',
})
export class EmployeeCreateComponent implements OnInit {
  private readonly crm = inject(EmployeeCrmService);
  private readonly letterExtractor = inject(EmployeeExperienceLetterExtractor);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly notifications = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly formBuilder = inject(FormBuilder).nonNullable;
  private readonly destroyRef = inject(DestroyRef);
  readonly saving = signal(false);
  readonly isEdit = signal(false);
  readonly employeeId = signal<string | null>(null);
  private existingProfile: EmployeeProfile | null = null;
  readonly duplicateChecking = signal(false);
  readonly duplicateCheckError = signal('');
  readonly duplicateFields = signal<EmployeeDuplicateCheckResponse>(EMPTY_DUPLICATE_CHECK);
  readonly activeSection = signal<EmployeeFormSection>('personal');
  readonly formSections = [
    { id: 'personal', label: 'Personal Details' },
    { id: 'address', label: 'Address Details' },
    { id: 'identity', label: 'Identity Details' },
    { id: 'workExperience', label: 'Work Experience' },
  ] as const;
  readonly error = signal('');
  readonly catalogError = signal('');
  readonly passportLoadWarning = signal(false);
  readonly catalogsLoading = signal(true);
  readonly countryOptions = signal<CountryOption[]>([]);
  readonly designationOptions = signal<EmployeeCatalogOption[]>([]);
  readonly positionOptions = signal<EmployeeCatalogOption[]>([]);
  readonly departmentOptions = signal<EmployeeCatalogOption[]>([]);
  readonly qualificationOptions = signal<EmployeeCatalogOption[]>([]);
  readonly companyOptions = signal<EmployeeCatalogOption[]>([]);
  readonly skillOptions = signal<EmployeeCatalogOption[]>([]);
  readonly permanentStateOptions = signal<StateOption[]>([]);
  readonly permanentDistrictOptions = signal<DistrictOption[]>([]);
  readonly presentStateOptions = signal<StateOption[]>([]);
  readonly presentDistrictOptions = signal<DistrictOption[]>([]);
  readonly resumeFile = signal<File | null>(null);
  readonly profilePhotograph = signal<File | null>(null);
  readonly aadhaarCardPhoto = signal<File | null>(null);
  readonly panCardPhoto = signal<File | null>(null);
  readonly passportDocument = signal<File | null>(null);
  readonly existingDocuments = signal<EmployeeDocument[]>([]);
  readonly existingPassport = signal<EmployeePassport | null>(null);
  readonly readingLetter = signal(false);
  readonly letterExtractionStatuses = signal(new Map<WorkExperienceForm, string>());
  readonly employeeSourceOptions = EMPLOYEE_SOURCE_OPTIONS;
  readonly employmentTypes = ['Full-Time', 'Part-Time', 'Contract', 'Internship'];
  readonly workModes = ['Office', 'Remote', 'Hybrid'];
  readonly form = this.formBuilder.group({
    firstName: ['', [Validators.required, Validators.maxLength(160)]],
    lastName: ['', Validators.maxLength(160)],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
    mobileNumber: ['', [Validators.required, Validators.maxLength(32)]],
    panNumber: ['', [Validators.required, Validators.pattern(/^[A-Za-z]{5}\d{4}[A-Za-z]$/)]],
    aadhaarNumber: ['', [Validators.required, Validators.pattern(/^\d{12}$/)]],
    passportNumber: [''],
    passportType: [''],
    passportIssueDate: [''],
    passportExpiryDate: [''],
    passportPlaceOfIssue: [''],
    passportIssuingCountry: [''],
    passportNationality: [''],
    dateOfBirth: '',
    gender: ['', Validators.maxLength(30)],
    permanentAddressDetails: this.createAddressFormGroup(),
    presentAddressDetails: this.createAddressFormGroup(),
    isPresentAddressSameAsPermanent: false,
    qualificationId: '',
    totalExperienceYears: this.formBuilder.control<number | null>(null, [
      Validators.min(0),
      Validators.max(999.99),
    ]),
    skillIds: this.formBuilder.control<string[]>([]),
    positionId: ['', Validators.required],
    designationId: '',
    departmentId: '',
    employeeSource: ['', Validators.maxLength(100)],
    workExperiences: this.formBuilder.array<WorkExperienceForm>([]),
  }, { validators: [employeeNameLengthValidator] });
  private readonly stateLoadSequence: Record<AddressType, number> = {
    permanent: 0,
    present: 0,
  };
  private readonly districtLoadSequence: Record<AddressType, number> = {
    permanent: 0,
    present: 0,
  };
  private lastDuplicateCheckRequest = EMPTY_DUPLICATE_REQUEST;
  private editDuplicateCheckComplete = false;
  private editDuplicateCheckInProgress = false;
  private editProfileLoaded = false;

  get workExperienceArray(): FormArray<WorkExperienceForm> {
    return this.form.controls.workExperiences;
  }

  selectSection(section: EmployeeFormSection): void {
    this.error.set('');
    this.activeSection.set(section);
  }

  previousSection(): void {
    this.moveSection(-1);
  }

  nextSection(): void {
    this.moveSection(1);
  }

  sectionStatus(section: EmployeeFormSection): 'Pending' | 'Completed' {
    return this.isSectionComplete(section) ? 'Completed' : 'Pending';
  }

  isSectionComplete(section: EmployeeFormSection): boolean {
    switch (section) {
      case 'personal':
        return this.form.controls.firstName.valid &&
          this.form.controls.lastName.valid &&
          !this.form.hasError('employeeNameTooLong') &&
          this.form.controls.email.valid &&
          this.form.controls.mobileNumber.valid &&
          this.form.controls.positionId.valid &&
          !this.duplicateFields().email &&
          !this.duplicateFields().mobileNumber;
      case 'address':
        return this.form.controls.permanentAddressDetails.valid &&
          (this.form.controls.isPresentAddressSameAsPermanent.value ||
            this.form.controls.presentAddressDetails.valid);
      case 'identity':
        return (this.isEdit() || (
          this.form.controls.panNumber.valid &&
          this.form.controls.aadhaarNumber.valid &&
          !this.duplicateFields().panNumber &&
          !this.duplicateFields().aadhaarNumber
        )) && this.passportSectionValid();
      case 'workExperience':
        return this.form.controls.workExperiences.valid;
    }
  }

  private passportSectionValid(): boolean {
    const values = this.form.getRawValue();
    const hasData = [
      values.passportNumber,
      values.passportType,
      values.passportIssueDate,
      values.passportExpiryDate,
      values.passportPlaceOfIssue,
      values.passportIssuingCountry,
      values.passportNationality,
    ].some(value => Boolean(value?.trim()));

    if (!hasData && !this.passportDocument()) {
      return true;
    }

    return Boolean(
      values.passportNumber.trim() &&
      values.passportType &&
      values.passportIssueDate &&
      values.passportExpiryDate &&
      values.passportPlaceOfIssue.trim() &&
      values.passportIssuingCountry.trim() &&
      values.passportNationality.trim() &&
      values.passportExpiryDate > values.passportIssueDate,
    );
  }

  private hasPassportInput(): boolean {
    const values = this.form.getRawValue();
    return Boolean(
      values.passportNumber ||
      values.passportType ||
      values.passportIssueDate ||
      values.passportExpiryDate ||
      values.passportPlaceOfIssue ||
      values.passportIssuingCountry ||
      values.passportNationality ||
      this.passportDocument(),
    );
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

  private createAddressFormGroup(): AddressForm {
    return this.formBuilder.group({
      addressLine1: ['', [Validators.required, Validators.maxLength(500)]],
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
      presentAddress.patchValue(this.form.controls.permanentAddressDetails.getRawValue());
      presentAddress.disable();
      this.presentStateOptions.set(this.permanentStateOptions());
      this.presentDistrictOptions.set(this.permanentDistrictOptions());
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

  skillOptionId(option: EmployeeCatalogOption): string {
    return option.id;
  }

  private toAddressDetails(value: AddressFormValue): EmployeeAddressDetails {
    return {
      addressLine1: value.addressLine1.trim(),
      addressLine2: null,
      countryId: value.countryId,
      stateId: value.stateId,
      city: value.city.trim(),
      districtId: value.districtId || null,
      pinCode: value.pinCode.trim(),
      landmark: value.landmark.trim() || null,
    };
  }

  ngOnInit(): void {
    this.monitorDuplicateFields();
    const employeeId = this.route.snapshot.paramMap.get('employeeId');
    if (employeeId) {
      this.isEdit.set(true);
      this.employeeId.set(employeeId);
      this.form.controls.panNumber.disable({ emitEvent: false });
      this.form.controls.aadhaarNumber.disable({ emitEvent: false });
    }
    forkJoin({
      countries: this.crm.getCountries(),
      positions: this.crm.getPositions(),
      designations: this.crm.getEmployeeCatalog('designations'),
      departments: this.crm.getEmployeeCatalog('departments'),
      qualifications: this.crm.getEmployeeCatalog('qualifications'),
      companies: this.crm.getEmployeeCatalog('companies'),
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
          this.companyOptions.set(catalogs.companies);
          this.skillOptions.set(catalogs.skills);
          if (this.employeeId()) {
            this.loadEmployeeForEdit(this.employeeId()!);
          }
        },
        error: () => {
          this.catalogError.set('Employee dropdown options could not be loaded. Refresh and try again.');
        },
      });
  }

  private loadEmployeeForEdit(employeeId: string): void {
    this.passportLoadWarning.set(false);
    forkJoin({
      profile: this.crm.getEmployee(employeeId),
      experiences: this.crm.getWorkExperiences(employeeId),
      passport: this.crm.getPassport(employeeId).pipe(catchError((error: unknown) => {
        if (!(error instanceof HttpErrorResponse && error.status === 404)) {
          this.passportLoadWarning.set(true);
        }
        return of(null);
      })),
    }).subscribe({
      next: ({ profile, experiences, passport }) => {
        this.editProfileLoaded = false;
        this.existingProfile = profile;
        this.existingDocuments.set(profile.documents ?? []);
        this.form.patchValue({
          firstName: profile.firstName,
          lastName: profile.lastName,
          email: profile.email,
          mobileNumber: profile.mobileNumber,
          panNumber: profile.panLastFour ? `•••• ${profile.panLastFour}` : '',
          aadhaarNumber: profile.aadhaarLastFour ? `•••• ${profile.aadhaarLastFour}` : '',
          dateOfBirth: profile.dateOfBirth ?? '',
          gender: profile.gender ?? '',
          permanentAddressDetails: {
            addressLine1: profile.permanentAddressDetails?.addressLine1 ?? '',
            countryId: profile.permanentAddressDetails?.countryId ?? profile.countryId ?? '',
            stateId: profile.permanentAddressDetails?.stateId ?? profile.stateId ?? '',
            districtId: profile.permanentAddressDetails?.districtId ?? profile.districtId ?? '',
            city: profile.permanentAddressDetails?.city ?? '',
            pinCode: profile.permanentAddressDetails?.pinCode ?? '',
            landmark: profile.permanentAddressDetails?.landmark ?? '',
          },
          presentAddressDetails: {
            addressLine1: profile.presentAddressDetails?.addressLine1 ?? '',
            countryId: profile.presentAddressDetails?.countryId ?? '',
            stateId: profile.presentAddressDetails?.stateId ?? '',
            districtId: profile.presentAddressDetails?.districtId ?? '',
            city: profile.presentAddressDetails?.city ?? '',
            pinCode: profile.presentAddressDetails?.pinCode ?? '',
            landmark: profile.presentAddressDetails?.landmark ?? '',
          },
          isPresentAddressSameAsPermanent: profile.isPresentAddressSameAsPermanent,
          qualificationId: profile.qualificationId ?? '',
          totalExperienceYears: profile.totalExperienceYears,
          skillIds: profile.skillIds ?? [],
          positionId: profile.positionId ?? '',
          designationId: profile.designationId ?? '',
          departmentId: profile.departmentId ?? '',
          employeeSource: profile.employeeSource ?? '',
          passportNumber: passport?.passportNumber ?? '',
          passportType: passport?.passportType ?? '',
          passportIssueDate: passport?.issueDate ?? '',
          passportExpiryDate: passport?.expiryDate ?? '',
          passportPlaceOfIssue: passport?.placeOfIssue ?? '',
          passportIssuingCountry: passport?.issuingCountry ?? '',
          passportNationality: passport?.nationality ?? '',
        });
        this.existingPassport.set(passport);
        this.duplicateFields.set(EMPTY_DUPLICATE_CHECK);
        this.editProfileLoaded = true;
        this.editDuplicateCheckComplete = false;

        this.workExperienceArray.clear();
        experiences.forEach(experience => {
          const form = this.createWorkExperienceForm();
          form.patchValue({
            companyName: experience.companyName,
            designation: experience.jobTitle,
            employmentType: experience.employmentType ?? 'Full-Time',
            location: experience.workLocation ?? '',
            workMode: experience.workMode ?? 'Office',
            startDate: experience.startDate ?? '',
            endDate: experience.endDate ?? '',
            currentlyWorking: experience.currentlyWorkingHere,
            skills: experience.skillsAndTechnologies?.join(', ') ?? '',
            responsibilities: experience.jobResponsibilities ?? '',
          });
          this.workExperienceArray.push(form);
        });

        const permanent = profile.permanentAddressDetails;
        if (permanent?.countryId) {
          this.onAddressCountryChange('permanent', permanent.countryId);
          this.form.controls.permanentAddressDetails.controls.stateId.setValue(permanent.stateId ?? '');
        }
        const present = profile.presentAddressDetails;
        if (present?.countryId) {
          this.onAddressCountryChange('present', present.countryId);
          this.form.controls.presentAddressDetails.controls.stateId.setValue(present.stateId ?? '');
        }
      },
      error: () => this.error.set('Employee details could not be loaded.'),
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
          this.editDuplicateCheckComplete = false;
          this.duplicateCheckError.set('');
          this.clearChangedDuplicateFlags(request);
          if (this.isEdit() && !this.editProfileLoaded) {
            this.duplicateFields.set(EMPTY_DUPLICATE_CHECK);
            return of(EMPTY_DUPLICATE_CHECK);
          }
          if (!Object.values(request).some(value => value !== null)) {
            return of(EMPTY_DUPLICATE_CHECK);
          }

          this.duplicateChecking.set(true);
          return timer(350).pipe(
            switchMap(() => this.crm.checkEmployeeDuplicates(
              request,
              this.isEdit() ? this.employeeId() ?? undefined : undefined,
            )),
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
    const mobileDigits = String(mobileNumber.value ?? '').replace(/[^0-9]/g, '');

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
    const previous = this.duplicateFields();
    this.duplicateFields.set(result);
    if (this.isEdit() && !this.editProfileLoaded) {
      return;
    }
    const newlyDetectedFields = this.duplicateFieldLabels(result).filter(field =>
      !this.duplicateFieldLabels(previous).includes(field),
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

  selectFile(event: Event, field: 'resume' | 'profilePhotograph' | 'aadhaarCardPhoto' | 'panCardPhoto' | 'passportDocument'): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    if (field === 'resume') {
      this.resumeFile.set(file);
    } else if (field === 'profilePhotograph') {
      this.profilePhotograph.set(file);
    } else if (field === 'aadhaarCardPhoto') {
      this.aadhaarCardPhoto.set(file);
    } else if (field === 'passportDocument') {
      const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
      if (file && (!allowed.includes(file.type) || file.size > 5 * 1024 * 1024)) {
        this.passportDocument.set(null);
        this.error.set('Passport document must be PDF, JPG or PNG and no larger than 5 MB.');
        input.value = '';
        return;
      }
      this.error.set('');
      this.passportDocument.set(file);
    } else {
      this.panCardPhoto.set(file);
    }
  }

  addWorkExperience(): void {
    this.workExperienceArray.push(this.createWorkExperienceForm());
  }

  async addWorkExperienceFromLetter(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }

    const experience = this.createWorkExperienceForm();
    experience.controls.experienceCertificate.setValue(file);
    this.workExperienceArray.push(experience);
    input.value = '';
    await this.extractLetterDetails(file, experience);
  }

  removeWorkExperience(index: number): void {
    const experience = this.workExperienceArray.at(index);
    this.workExperienceArray.removeAt(index);
    const statuses = new Map(this.letterExtractionStatuses());
    statuses.delete(experience);
    this.letterExtractionStatuses.set(statuses);
  }

  setCurrentlyWorking(index: number, event: Event): void {
    const currentlyWorking = (event.target as HTMLInputElement).checked;
    const experience = this.workExperienceArray.at(index);
    if (currentlyWorking) {
      experience.controls.endDate.setValue('');
    }
    experience.updateValueAndValidity();
  }

  async selectExperienceCertificate(event: Event, index: number): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    const experience = this.workExperienceArray.at(index);
    experience.controls.experienceCertificate.setValue(file);
    if (file) {
      await this.extractLetterDetails(file, experience);
    }
  }

  letterStatusFor(experience: WorkExperienceForm): string {
    return this.letterExtractionStatuses().get(experience) ?? '';
  }

  saveAllSections(): void {
    this.activeSection.set('workExperience');
    this.create();
  }

  create(): void {
    if (this.activeSection() !== 'workExperience' || this.saving()) {
      return;
    }
    if (this.isEdit() && !this.editDuplicateCheckComplete && !this.editDuplicateCheckInProgress) {
      const request = this.duplicateCheckRequest();
      this.editDuplicateCheckInProgress = true;
      this.crm.checkEmployeeDuplicates(
        request,
        this.employeeId() ?? undefined,
      ).subscribe({
        next: result => {
          this.editDuplicateCheckInProgress = false;
          this.duplicateFields.set(result);
          const labels = this.duplicateFieldLabels(result);
          if (labels.length > 0) {
            this.activeSection.set('identity');
            this.error.set(labels.map(field => `${field} already exists in the system.`).join(' '));
            return;
          }
          this.editDuplicateCheckComplete = true;
          this.create();
        },
        error: () => {
          this.editDuplicateCheckInProgress = false;
          this.error.set('Duplicate checking is unavailable. Try again before saving.');
        },
      });
      return;
    }
    this.error.set('');
    const duplicateFields = this.isEdit()
      ? []
      : this.duplicateFieldLabels(this.duplicateFields());
    if (duplicateFields.length > 0) {
      this.activeSection.set(
        this.duplicateFields().email || this.duplicateFields().mobileNumber
          ? 'personal'
          : 'identity',
      );
      this.error.set(duplicateFields.map(field => `${field} already exists in the system.`).join(' '));
      return;
    }
    if (this.readingLetter()) {
      this.error.set('Wait for the letter to finish reading before creating the employee.');
      return;
    }
    if (!this.passportSectionValid()) {
      this.activeSection.set('identity');
      this.error.set('Complete all Passport Details fields or leave the section empty.');
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      const firstIncomplete = this.formSections.find(
        section => !this.isSectionComplete(section.id),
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
    if (this.isEdit() && this.existingProfile && this.employeeId()) {
      const workExperiences = this.workExperienceArray.getRawValue().map(experience => ({
        id: null,
        companyName: experience.companyName.trim(),
        jobTitle: experience.designation.trim(),
        employmentType: experience.employmentType,
        workLocation: experience.location.trim(),
        workMode: experience.workMode,
        startDate: experience.startDate,
        endDate: experience.currentlyWorking ? null : experience.endDate || null,
        currentlyWorkingHere: experience.currentlyWorking,
        skillsAndTechnologies: experience.skills.split(',').map(value => value.trim()).filter(Boolean),
        jobResponsibilities: experience.responsibilities.trim(),
        projectDescription: null,
        noticePeriod: '',
        reasonForLeaving: null,
      }));
      this.saving.set(true);
      this.crm.updateEmployee(this.employeeId()!, {
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        dateOfBirth: values.dateOfBirth || null,
        gender: values.gender.trim() || null,
        panNumber: values.panNumber.trim().toUpperCase(),
        aadhaarNumber: values.aadhaarNumber.trim(),
        workExperiences,
        mobileNumber: values.mobileNumber.trim(),
        email: values.email.trim(),
        permanentAddress: null,
        currentAddress: null,
        permanentAddressDetails,
        presentAddressDetails,
        isPresentAddressSameAsPermanent: values.isPresentAddressSameAsPermanent,
        totalExperienceYears: values.totalExperienceYears,
        cityLocation: presentAddressDetails?.city ?? permanentAddressDetails.city,
        qualificationId: values.qualificationId || null,
        skillIds: values.skillIds,
        positionId: values.positionId,
        designationId: values.designationId || null,
        departmentId: values.departmentId || null,
        employeeSource: values.employeeSource.trim() || null,
        employmentStatus: this.existingProfile.employmentStatus,
        registrationStatus: this.existingProfile.registrationStatus,
        joiningDate: this.existingProfile.joiningDate ?? null,
        version: this.existingProfile.version,
      }).pipe(finalize(() => this.saving.set(false))).subscribe({
        next: () => {
          const finishEdit = () => {
            if (this.hasPassportInput()) {
              this.crm.savePassport(this.employeeId()!, {
                passportNumber: values.passportNumber.trim(),
                passportType: values.passportType,
                issueDate: values.passportIssueDate,
                expiryDate: values.passportExpiryDate,
                placeOfIssue: values.passportPlaceOfIssue.trim(),
                issuingCountry: values.passportIssuingCountry.trim(),
                nationality: values.passportNationality.trim(),
                document: this.passportDocument(),
              }).subscribe({
                next: () => {
                  this.notifications.success('Employee updated successfully.');
                  void this.router.navigate(['/crm/employees']);
                },
                error: () => this.error.set('Employee updated, but passport details could not be saved.')
              });
            } else {
              this.notifications.success('Employee updated successfully.');
              void this.router.navigate(['/crm/employees']);
            }
          };

          if (this.resumeFile() || this.profilePhotograph()) {
            this.crm.replaceEmployeeDocuments(
              this.employeeId()!,
              this.resumeFile(),
              this.profilePhotograph(),
            ).subscribe({
              next: finishEdit,
              error: () => this.error.set('Employee updated, but resume/profile photograph could not be replaced.')
            });
          } else {
            finishEdit();
          }
        },
        error: (error: HttpErrorResponse) => this.error.set(this.createErrorMessage(error)),
      });
      return;
    }
    const request: CreateEmployeeRecordRequest = {
      firstName: values.firstName.trim(),
      lastName: values.lastName.trim(),
      email: values.email.trim(),
      mobileNumber: values.mobileNumber.trim(),
      panNumber: values.panNumber.trim().toUpperCase(),
      aadhaarNumber: values.aadhaarNumber.trim(),
      dateOfBirth: values.dateOfBirth || null,
      gender: values.gender.trim(),
      cityLocation: presentAddressDetails?.city ?? permanentAddressDetails.city,
      currentAddress: '',
      permanentAddressDetails,
      presentAddressDetails,
      isPresentAddressSameAsPermanent: values.isPresentAddressSameAsPermanent,
      qualificationId: values.qualificationId || null,
      totalExperienceYears: values.totalExperienceYears,
      skillIds: values.skillIds,
      positionId: values.positionId,
      designationId: values.designationId || null,
      departmentId: values.departmentId || null,
      employeeSource: values.employeeSource.trim(),
      countryId: null,
      stateId: null,
      districtId: null,
      resume: this.resumeFile(),
      profilePhotograph: this.profilePhotograph(),
      aadhaarCardPhoto: this.aadhaarCardPhoto(),
      panCardPhoto: this.panCardPhoto(),
      workExperiences: this.workExperienceArray.getRawValue().map((experience) => ({
        companyName: experience.companyName.trim(),
        designation: experience.designation.trim(),
        employmentType: experience.employmentType,
        location: experience.location.trim(),
        workMode: experience.workMode,
        startDate: experience.startDate,
        endDate: experience.currentlyWorking ? null : experience.endDate,
        currentlyWorking: experience.currentlyWorking,
        skills: experience.skills.trim(),
        responsibilities: experience.responsibilities.trim(),
        experienceCertificateType: experience.experienceCertificateType,
        experienceCertificate: experience.experienceCertificate,
      })),
    };
    this.saving.set(true);
    this.crm
      .createEmployee(request)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (employee) => {
          const passportValues = this.form.getRawValue();
          if (this.hasPassportInput()) {
            this.crm.savePassport(employee.id, {
              passportNumber: passportValues.passportNumber.trim(),
              passportType: passportValues.passportType,
              issueDate: passportValues.passportIssueDate,
              expiryDate: passportValues.passportExpiryDate,
              placeOfIssue: passportValues.passportPlaceOfIssue.trim(),
              issuingCountry: passportValues.passportIssuingCountry.trim(),
              nationality: passportValues.passportNationality.trim(),
              document: this.passportDocument(),
            }).subscribe({
              next: () => {
                this.notifications.success('Employee record and passport details created successfully.');
                void this.router.navigate(['/crm/employees']);
              },
              error: () => {
                this.notifications.success('Employee created, but passport details could not be saved.');
                void this.router.navigate(['/crm/employees']);
              }
            });
          } else {
            this.notifications.success('Employee record created successfully.');
            void this.router.navigate(['/crm/employees']);
          }
        },
        error: (error: HttpErrorResponse) => {
          this.error.set(this.createErrorMessage(error));
        },
      });
  }

  private async extractLetterDetails(
    file: File,
    experience: WorkExperienceForm,
  ): Promise<void> {
    if (this.readingLetter()) {
      this.setLetterExtractionStatus(
        experience,
        'Another letter is being read. Wait for it to finish before uploading another.',
      );
      return;
    }

    this.readingLetter.set(true);
    this.setLetterExtractionStatus(experience, 'Reading the letter locally…');
    try {
      const details = await this.letterExtractor.extract(
        file,
        (message) => this.setLetterExtractionStatus(experience, message),
      );
      const fields = this.applyExtractedDetails(experience, details);
      const message = fields.length
        ? `Auto-filled ${fields.join(', ')}. Review the values and complete any empty fields.`
        : 'No experience details were recognized. Fill the fields manually; the letter remains attached.';
      this.setLetterExtractionStatus(
        experience,
        details.notice ? `${details.notice} ${message}` : message,
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'The document could not be read.';
      this.setLetterExtractionStatus(
        experience,
        `Auto-fill could not read this letter: ${reason} The file remains attached; you can fill the fields manually.`,
      );
    } finally {
      this.readingLetter.set(false);
    }
  }

  private applyExtractedDetails(
    experience: WorkExperienceForm,
    details: ExtractedExperienceDetails,
  ): string[] {
    const current = experience.getRawValue();
    const patch: Partial<ReturnType<WorkExperienceForm['getRawValue']>> = {};
    const populated: string[] = [];

    const extractedCompanyName = details.companyName?.trim();
    if (!current.companyName.trim() && extractedCompanyName) {
      const company = this.companyOptions().find(
        (option) => option.name.toLocaleLowerCase() === extractedCompanyName.toLocaleLowerCase(),
      );
      if (company) {
        patch.companyName = company.name;
        populated.push('company');
      } else {
        patch.companyName = extractedCompanyName;
        populated.push('company');
      }
    }
    if (!current.designation.trim() && details.designation) {
      patch.designation = details.designation;
      populated.push('designation');
    }
    if (
      details.experienceCertificateType &&
      !experience.controls.experienceCertificateType.dirty
    ) {
      patch.experienceCertificateType = details.experienceCertificateType;
      populated.push('letter type');
    }
    if (!current.employmentType.trim() && details.employmentType) {
      patch.employmentType = details.employmentType;
      populated.push('employment type');
    }
    if (!current.location.trim() && details.location) {
      patch.location = details.location;
      populated.push('location');
    }
    if (!current.workMode.trim() && details.workMode) {
      patch.workMode = details.workMode;
      populated.push('work mode');
    }
    if (!current.startDate.trim() && details.startDate) {
      patch.startDate = details.startDate;
      populated.push('start date');
    }
    if (!current.endDate.trim() && details.endDate && !details.currentlyWorking) {
      patch.endDate = details.endDate;
      populated.push('end date');
    }
    if (details.currentlyWorking && !experience.controls.currentlyWorking.dirty) {
      patch.currentlyWorking = true;
      patch.endDate = '';
      populated.push('current role');
    }

    experience.patchValue(patch);
    return populated;
  }

  private setLetterExtractionStatus(
    experience: WorkExperienceForm,
    status: string,
  ): void {
    const statuses = new Map(this.letterExtractionStatuses());
    statuses.set(experience, status);
    this.letterExtractionStatuses.set(statuses);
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
        workMode: new FormControl('', {
          nonNullable: true,
          validators: Validators.required,
        }),
        startDate: new FormControl('', {
          nonNullable: true,
          validators: Validators.required,
        }),
        endDate: new FormControl('', { nonNullable: true }),
        currentlyWorking: new FormControl(false, { nonNullable: true }),
        skills: new FormControl('', {
          nonNullable: true,
          validators: Validators.maxLength(1000),
        }),
        responsibilities: new FormControl('', {
          nonNullable: true,
          validators: Validators.maxLength(2000),
        }),
        experienceCertificateType: new FormControl<ExperienceCertificateType>('Experience Letter', {
          nonNullable: true,
        }),
        experienceCertificate: new FormControl<File | null>(null),
      },
      { validators: validateWorkExperienceDates },
    );
  }

  cancel(): void {
    if (this.saving()) {
      return;
    }

    void this.router.navigate(['/crm/employees']);
  }

  downloadExistingDocument(employeeDocument: EmployeeDocument): void {
    const employeeId = this.employeeId();
    if (!employeeId) {
      return;
    }
    this.crm.getEmployeeDocument(employeeId, employeeDocument.id).subscribe(blob => {
      const url = URL.createObjectURL(blob);
      const anchor = window.document.createElement('a');
      anchor.href = url;
      anchor.download = employeeDocument.originalFileName;
      anchor.click();
      URL.revokeObjectURL(url);
    });
  }

  deletePassportDetails(): void {
    const employeeId = this.employeeId();
    if (!employeeId || !this.existingPassport()) {
      return;
    }
    const employeeName = `${this.form.controls.firstName.value} ${this.form.controls.lastName.value}`.trim();
    this.dialog.open(DeleteConfirmationDialogComponent, {
      width: 'min(440px, calc(100vw - 32px))',
      maxWidth: 'calc(100vw - 32px)',
      autoFocus: false,
      panelClass: 'app-delete-confirmation-panel',
      data: {
        title: 'Delete Passport Details?',
        question: 'Are you sure you want to delete these passport details?',
        recordName: employeeName,
        impact: "'s passport details will be removed from Employee Management.",
      },
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      if (confirmed === true) this.performDeletePassportDetails(employeeId);
    });
  }

  private performDeletePassportDetails(employeeId: string): void {
    this.crm.deletePassport(employeeId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.existingPassport.set(null);
        this.form.patchValue({
          passportNumber: '',
          passportType: '',
          passportIssueDate: '',
          passportExpiryDate: '',
          passportPlaceOfIssue: '',
          passportIssuingCountry: '',
          passportNationality: '',
        });
        this.passportDocument.set(null);
        this.notifications.success('Passport details deleted.');
      },
      error: () => {
        const message = 'Passport details could not be deleted.';
        this.error.set(message);
        this.notifications.error(message);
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
      : 'Check the employee information and try again.';
  }

  private createErrorMessage(error: HttpErrorResponse): string {
    if (error.status === 400) {
      return this.validationMessage(error);
    }

    const problem = error.error as { code?: unknown; detail?: unknown } | null;
    if (
      error.status === 409 &&
      problem?.code === 'duplicate_employee_record' &&
      typeof problem.detail === 'string'
    ) {
      return problem.detail;
    }

    switch (error.status) {
      case 0:
        return 'Could not reach the server. Check your connection and try again.';
      case 401:
        return 'Your session may have expired. Sign in again before creating an employee.';
      case 403:
        return 'You do not have permission to create employee records. Ask an administrator to grant Employee.Create access.';
      case 413:
        return 'The selected files exceed the upload limit. Choose smaller files and try again.';
      case 429:
        return 'Too many requests. Wait a moment and try again.';
    }

    if (error.status >= 500) {
      const body = error.error as { traceId?: unknown } | null;
      const traceId = typeof body?.traceId === 'string' ? body.traceId : null;
      return traceId
        ? `The server could not create the employee record. Reference ID: ${traceId}.`
        : `The server could not create the employee record (HTTP ${error.status}).`;
    }

    return `The employee record could not be created (HTTP ${error.status}).`;
  }
}
