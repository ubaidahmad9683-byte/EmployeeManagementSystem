import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import {
  CreateEmployeeRecordRequest,
  EmployeeCatalogName,
} from '../../core/employee-crm.models';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import {
  EmployeeExperienceLetterExtractor,
} from '../../core/employee-experience-letter-extractor.service';
import { EmployeeCreateComponent } from './employee-create.component';

describe('EmployeeCreateComponent', () => {
  async function createComponent(status: number, errorBody?: unknown) {
    const catalogOptions = {
      designations: [{ id: 'designation-1', name: 'Software Engineer' }],
      departments: [{ id: 'department-1', name: 'Engineering' }],
      qualifications: [{ id: 'qualification-1', name: "Bachelor's Degree" }],
      companies: [
        { id: 'company-1', name: 'Example Software Ltd' },
        { id: 'company-2', name: 'Acme Technologies Ltd' },
      ],
      skills: [{ id: 'a2000000-0000-0000-0000-000000000001', name: 'C#' }],
    };
    const crm = {
      getCountries: vi.fn(() => of([{ id: 'country-1', name: 'India' }])),
      getPositions: vi.fn(() => of([{ id: 'position-manager', name: 'Manager' }])),
      getStates: vi.fn(() => of([{ id: 'state-1', countryId: 'country-1', name: 'Karnataka' }])),
      getDistricts: vi.fn(() => of([{ id: 'district-1', stateId: 'state-1', name: 'Bengaluru Urban' }])),
      getEmployeeCatalog: vi.fn((catalog: EmployeeCatalogName) =>
        of(catalogOptions[catalog]),
      ),
      checkEmployeeDuplicates: vi.fn(() => of({
        email: false,
        mobileNumber: false,
        panNumber: false,
        aadhaarNumber: false,
      })),
      createEmployee: vi.fn((_request: CreateEmployeeRecordRequest) => throwError(() =>
        new HttpErrorResponse({ status, error: errorBody }),
      )),
    };
    const letterExtractor = {
      extract: vi.fn(
        (_file: File, _onProgress?: (message: string) => void) =>
          Promise.resolve({}),
      ),
    };

    await TestBed.configureTestingModule({
      imports: [EmployeeCreateComponent],
      providers: [
        { provide: EmployeeCrmService, useValue: crm },
        { provide: EmployeeExperienceLetterExtractor, useValue: letterExtractor },
        provideRouter([]),
        { provide: MatSnackBar, useValue: { open: vi.fn(), openFromComponent: vi.fn() } },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(EmployeeCreateComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    component.form.patchValue({
      firstName: 'Alex',
      lastName: 'Employee',
      email: 'alex@example.com',
      mobileNumber: '5550100',
      panNumber: 'ABCDE1234F',
      aadhaarNumber: '123456789012',
      positionId: 'position-manager',
      permanentAddressDetails: {
        addressLine1: '12 Main Street',
        countryId: 'country-1',
        stateId: 'state-1',
        city: 'Bengaluru',
        districtId: 'district-1',
        pinCode: '560001',
        landmark: '',
      },
      presentAddressDetails: {
        addressLine1: '45 Second Street',
        countryId: 'country-1',
        stateId: 'state-1',
        city: 'Bengaluru',
        districtId: 'district-1',
        pinCode: '560002',
        landmark: '',
      },
    });

    return { component, fixture, crm, letterExtractor };
  }

  afterEach(() => TestBed.resetTestingModule());

  it('renders as a standalone Add Employee page', async () => {
    const { fixture } = await createComponent(500);

    expect(fixture.nativeElement.querySelector('.page-heading')).toBeNull();
    expect(fixture.nativeElement.querySelector('.create-page-heading')).toBeNull();
    expect(fixture.nativeElement.querySelector('.form-card-title')).toBeNull();
    expect(fixture.nativeElement.querySelector('.back-link')).toBeNull();
  });

  it('renders all form sections together without submitting', async () => {
    const { component, fixture, crm } = await createComponent(500);
    expect(fixture.nativeElement.querySelector('.personal-section')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.address-section')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.identity-section')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.work-experience-section')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.work-experience-section button')
      ?.textContent).toContain('Add experience');
    expect(component.form.controls.firstName.value).toBe('Alex');
    expect(component.form.controls.lastName.value).toBe('Employee');
    expect(crm.createEmployee).not.toHaveBeenCalled();

    component.form.controls.panNumber.setValue('invalid');
    expect(component.sectionStatus('identity')).toBe('Pending');
  }, 10000);

  it('replaces Full Name with the requested First Name and Last Name field order', async () => {
    const { fixture } = await createComponent(500);
    const grid = fixture.nativeElement.querySelector('.personal-form-grid') as HTMLElement;
    const orderedFields = [
      '.first-name-field',
      '.last-name-field',
      '.email-field',
      '.mobile-number-field',
      '.date-of-birth-field',
      '.gender-field',
      '.position-field',
    ].map(selector => Array.from(grid.children).indexOf(grid.querySelector(selector)!));

    expect(grid.querySelector('[formControlName="fullName"]')).toBeNull();
    expect(grid.querySelector('.gender-field')?.tagName).toBe('APP-CUSTOM-SEARCH-DROPDOWN');
    expect(grid.querySelector('.gender-field .required')).toBeNull();
    expect(grid.querySelector('.gender-field input')?.getAttribute('placeholder')).toBe('Select Gender');
    expect(fixture.componentInstance.form.controls.gender.value).toBe('');
    expect(orderedFields).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('keeps the combined employee name within the existing database limit', async () => {
    const { component } = await createComponent(500);
    component.form.controls.firstName.setValue('A'.repeat(100));
    component.form.controls.lastName.setValue('B'.repeat(61));

    expect(component.form.hasError('employeeNameTooLong')).toBe(true);
  });

  it('saves the full form from the one-page layout using existing validation', async () => {
    const { component, crm } = await createComponent(500);

    component.saveAllSections();

    expect(component.activeSection()).toBe('workExperience');
    expect(crm.createEmployee).toHaveBeenCalledOnce();
    expect(crm.createEmployee.mock.calls[0]?.[0]).toMatchObject({
      firstName: 'Alex',
      lastName: 'Employee',
      positionId: 'position-manager',
    });
  });

  it('requires a position before creating an employee', async () => {
    const { component, crm } = await createComponent(500);
    component.form.controls.positionId.setValue('');

    component.saveAllSections();

    expect(crm.createEmployee).not.toHaveBeenCalled();
    expect(component.form.controls.positionId.touched).toBe(true);
  });

  it('shows a duplicate field result while the employee is entering it', async () => {
    const { component, crm } = await createComponent(500);
    crm.checkEmployeeDuplicates.mockReturnValue(of({
      email: true,
      mobileNumber: false,
      panNumber: false,
      aadhaarNumber: false,
    }));

    component.form.controls.email.setValue('taken@example.com');
    await new Promise(resolve => setTimeout(resolve, 400));

    expect(crm.checkEmployeeDuplicates).toHaveBeenLastCalledWith({
      email: 'taken@example.com',
      mobileNumber: '5550100',
      panNumber: 'ABCDE1234F',
      aadhaarNumber: '123456789012',
    });
    expect(component.duplicateFields().email).toBe(true);
    expect(component.sectionStatus('personal')).toBe('Pending');
  });

  it('only submits from the final section and returns to the first incomplete section', async () => {
    const { component, crm } = await createComponent(500);

    component.create();
    expect(crm.createEmployee).not.toHaveBeenCalled();

    component.form.controls.firstName.setValue('');
    component.selectSection('workExperience');
    component.create();

    expect(crm.createEmployee).not.toHaveBeenCalled();
    expect(component.activeSection()).toBe('personal');
    expect(component.error()).toContain('Complete the required fields');
  });

  it('explains when the current user lacks employee-create permission', async () => {
    const { component } = await createComponent(403);

    component.selectSection('workExperience');
    component.create();

    expect(component.error()).toContain('Employee.Create access');
  });

  it('shows the server reference ID for an unexpected API failure', async () => {
    const { component } = await createComponent(500, { traceId: 'trace-123' });

    component.selectSection('workExperience');
    component.create();

    expect(component.error()).toContain('trace-123');
  });

  it('requires valid PAN and Aadhaar numbers before creating an employee', async () => {
    const { component, crm } = await createComponent(500);
    component.form.patchValue({
      panNumber: 'invalid',
      aadhaarNumber: '12345',
    });

    component.selectSection('workExperience');
    component.create();

    expect(crm.createEmployee).not.toHaveBeenCalled();
  });

  it('submits the normalized PAN and Aadhaar numbers', async () => {
    const { component, crm } = await createComponent(500);
    component.form.patchValue({
      panNumber: 'abcde1234f',
      aadhaarNumber: '123456789012',
    });

    component.selectSection('workExperience');
    component.create();

    expect(crm.createEmployee).toHaveBeenCalledOnce();
    expect(crm.createEmployee.mock.calls[0]?.[0].panNumber).toBe('ABCDE1234F');
    expect(crm.createEmployee.mock.calls[0]?.[0].aadhaarNumber).toBe('123456789012');
  });

  it('navigates to the saved employee list after a successful insert', async () => {
    const crm = {
      getCountries: vi.fn(() => of([{ id: 'country-1', name: 'India' }])),
      getStates: vi.fn(() => of([])),
      getDistricts: vi.fn(() => of([])),
      getEmployeeCatalog: vi.fn(() => of([])),
      createEmployee: vi.fn(() => of({ id: 'employee-1' })),
    };

    await TestBed.configureTestingModule({
      imports: [EmployeeCreateComponent],
      providers: [
        { provide: EmployeeCrmService, useValue: crm },
        { provide: EmployeeExperienceLetterExtractor, useValue: { extract: vi.fn() } },
        provideRouter([]),
        { provide: MatSnackBar, useValue: { open: vi.fn(), openFromComponent: vi.fn() } },
      ],
    }).compileComponents();

    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(EmployeeCreateComponent);
    const component = fixture.componentInstance;
    component.form.patchValue({
      firstName: 'Alex',
      lastName: 'Employee',
      email: 'alex@example.com',
      mobileNumber: '5550100',
      panNumber: 'ABCDE1234F',
      aadhaarNumber: '123456789012',
      permanentAddressDetails: {
        addressLine1: '12 Main Street',
        countryId: 'country-1',
        stateId: 'state-1',
        city: 'Bengaluru',
        districtId: 'district-1',
        pinCode: '560001',
        landmark: '',
      },
      presentAddressDetails: {
        addressLine1: '45 Second Street',
        countryId: 'country-1',
        stateId: 'state-1',
        city: 'Bengaluru',
        districtId: 'district-1',
        pinCode: '560002',
        landmark: '',
      },
    });

    component.selectSection('workExperience');
    component.create();

    expect(crm.createEmployee).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith(['/crm/employees']);
  });

  it('supports multiple company work-experience entries', async () => {
    const { component } = await createComponent(500);

    component.addWorkExperience();
    component.addWorkExperience();

    component.workExperienceArray.at(0).patchValue({
      companyName: 'Example Software Ltd',
      designation: 'Software Engineer',
      employmentType: 'Full-Time',
      location: 'Bengaluru',
      workMode: 'Hybrid',
      startDate: '2020-06-01',
      endDate: '2024-05-31',
    });
    component.workExperienceArray.at(1).patchValue({
      companyName: 'Acme Technologies Ltd',
      designation: 'Senior Developer',
      employmentType: 'Full-Time',
      location: 'Pune',
      workMode: 'Remote',
      startDate: '2024-06-01',
      currentlyWorking: true,
      endDate: '',
    });

    expect(component.workExperienceArray.length).toBe(2);
    expect(component.workExperienceArray.at(0).controls.companyName.value)
      .toBe('Example Software Ltd');
    expect(component.workExperienceArray.at(1).controls.companyName.value)
      .toBe('Acme Technologies Ltd');
  });

  it('includes work history and its certificate when creating an employee', async () => {
    const { component, crm } = await createComponent(500);
    component.addWorkExperience();
    const experience = component.workExperienceArray.at(0);
    experience.patchValue({
      companyName: 'Example Software Ltd',
      designation: 'Software Engineer',
      employmentType: 'Full-Time',
      location: 'Example City',
      workMode: 'Hybrid',
      startDate: '2020-06-01',
      endDate: '2024-05-31',
      skills: 'Angular, C#',
      responsibilities: 'Built internal business applications.',
      experienceCertificateType: 'Relieving Letter',
    });
    const certificate = new File(['certificate'], 'experience.pdf', {
      type: 'application/pdf',
    });
    experience.controls.experienceCertificate.setValue(certificate);

    component.selectSection('workExperience');
    component.create();

    expect(crm.createEmployee).toHaveBeenCalledOnce();
    expect(crm.createEmployee.mock.calls[0]?.[0].workExperiences).toEqual([
      {
        companyName: 'Example Software Ltd',
        designation: 'Software Engineer',
        employmentType: 'Full-Time',
        location: 'Example City',
        workMode: 'Hybrid',
        startDate: '2020-06-01',
        endDate: '2024-05-31',
        currentlyWorking: false,
        skills: 'Angular, C#',
        responsibilities: 'Built internal business applications.',
        experienceCertificateType: 'Relieving Letter',
        experienceCertificate: certificate,
      },
    ]);
  });

  it('creates a new work-experience entry when a letter is selected', async () => {
    const { component, letterExtractor } = await createComponent(500);
    letterExtractor.extract.mockResolvedValue({
      companyName: 'Acme Technologies Ltd',
      experienceCertificateType: 'Relieving Letter',
      designation: 'Software Engineer',
      employmentType: 'Full-Time',
      location: 'Pune',
      workMode: 'Hybrid',
      startDate: '2020-06-01',
      endDate: '2024-05-31',
    });
    const certificate = new File(['letter'], 'experience.pdf', {
      type: 'application/pdf',
    });
    const input = {
      files: [certificate],
      value: 'C:\\fakepath\\experience.pdf',
    } as unknown as HTMLInputElement;

    await component.addWorkExperienceFromLetter({ target: input } as unknown as Event);

    expect(component.workExperienceArray.length).toBe(1);
    const experience = component.workExperienceArray.at(0);
    expect(experience.controls.experienceCertificate.value).toBe(certificate);
    expect(experience.controls.companyName.value).toBe('Acme Technologies Ltd');
    expect(experience.controls.experienceCertificateType.value).toBe('Relieving Letter');
    expect(experience.controls.designation.value).toBe('Software Engineer');
    expect(experience.controls.startDate.value).toBe('2020-06-01');
    expect(experience.controls.endDate.value).toBe('2024-05-31');
    expect(component.letterStatusFor(experience)).toContain('Auto-filled');
    expect(input.value).toBe('');
  });

  it('does not submit an experience with an invalid date range', async () => {
    const { component, crm } = await createComponent(500);
    component.addWorkExperience();
    component.workExperienceArray.at(0).patchValue({
      companyName: 'Example Software Ltd',
      designation: 'Software Engineer',
      employmentType: 'Full-Time',
      location: 'Example City',
      workMode: 'Hybrid',
      startDate: '2022-06-01',
      endDate: '2021-05-31',
    });

    component.selectSection('workExperience');
    component.create();

    expect(crm.createEmployee).not.toHaveBeenCalled();
  });

  it('loads employee catalog options including companies', async () => {
    const { component, fixture, crm } = await createComponent(500);

    fixture.detectChanges();

    expect(crm.getCountries).toHaveBeenCalledOnce();
    expect(crm.getEmployeeCatalog).toHaveBeenNthCalledWith(1, 'designations');
    expect(crm.getEmployeeCatalog).toHaveBeenNthCalledWith(2, 'departments');
    expect(crm.getEmployeeCatalog).toHaveBeenNthCalledWith(3, 'qualifications');
    expect(crm.getEmployeeCatalog).toHaveBeenNthCalledWith(4, 'companies');
    expect(crm.getEmployeeCatalog).toHaveBeenNthCalledWith(5, 'skills');
    expect(component.designationOptions()[0].name).toBe('Software Engineer');
    expect(component.departmentOptions()[0].name).toBe('Engineering');
    expect(component.qualificationOptions()[0].name).toBe("Bachelor's Degree");
    expect(component.companyOptions()).toHaveLength(2);
    expect(component.skillOptions()[0].name).toBe('C#');
    expect(component.countryOptions()[0].name).toBe('India');
  });

  it('submits catalog IDs rather than catalog names', async () => {
    const { component, crm } = await createComponent(500);
    component.form.patchValue({
      qualificationId: 'qualification-1',
      designationId: 'designation-1',
      departmentId: 'department-1',
      skillIds: [
        'a2000000-0000-0000-0000-000000000001',
        'a2000000-0000-0000-0000-000000000002',
      ],
    });

    component.selectSection('workExperience');
    component.create();

    const request = crm.createEmployee.mock.calls[0]?.[0];
    expect(request?.qualificationId).toBe('qualification-1');
    expect(request?.designationId).toBe('designation-1');
    expect(request?.departmentId).toBe('department-1');
    expect(request?.skillIds).toEqual([
      'a2000000-0000-0000-0000-000000000001',
      'a2000000-0000-0000-0000-000000000002',
    ]);
    expect(request?.permanentAddressDetails.addressLine1).toBe('12 Main Street');
    expect(request?.presentAddressDetails?.addressLine1).toBe('45 Second Street');
    expect(request).not.toHaveProperty('highestQualification');
    expect(request).not.toHaveProperty('designation');
    expect(request).not.toHaveProperty('department');
  });

  it('uses the permanent address for present address when the same-address option is selected', async () => {
    const { component, crm } = await createComponent(500);
    component.form.controls.isPresentAddressSameAsPermanent.setValue(true);
    component.setPresentAddressSameAsPermanent(true);

    component.selectSection('workExperience');
    component.create();

    const request = crm.createEmployee.mock.calls[0]?.[0];
    expect(request?.isPresentAddressSameAsPermanent).toBe(true);
    expect(request?.presentAddressDetails).toBeNull();
    expect(request?.permanentAddressDetails).toEqual({
      addressLine1: '12 Main Street',
      addressLine2: null,
      countryId: 'country-1',
      stateId: 'state-1',
      city: 'Bengaluru',
      districtId: 'district-1',
      pinCode: '560001',
      landmark: null,
    });
  });
});
