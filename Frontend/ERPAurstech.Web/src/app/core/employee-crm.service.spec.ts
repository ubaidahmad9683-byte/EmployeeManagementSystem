import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SUPPRESS_API_ERROR_NOTIFICATION } from './api-error-context';
import { CreateEmployeeRecordRequest } from './employee-crm.models';
import { EmployeeCrmService } from './employee-crm.service';

describe('EmployeeCrmService', () => {
  let crm: EmployeeCrmService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    crm = TestBed.inject(EmployeeCrmService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('checks duplicate fields in create and edit scopes', () => {
    const requestBody = {
      email: 'alex@example.com',
      mobileNumber: '5550100',
      panNumber: 'ABCDE1234F',
      aadhaarNumber: '123456789012',
    };

    crm.checkEmployeeDuplicates(requestBody).subscribe();
    const createCheck = http.expectOne('/api/v1/crm/employees/duplicate-check');
    expect(createCheck.request.method).toBe('POST');
    expect(createCheck.request.body).toEqual(requestBody);
    createCheck.flush({
      email: true,
      mobileNumber: false,
      panNumber: false,
      aadhaarNumber: false,
    });

    crm.checkEmployeeDuplicates(requestBody, 'employee-1').subscribe();
    const editCheck = http.expectOne('/api/v1/crm/employees/employee-1/duplicate-check');
    expect(editCheck.request.method).toBe('POST');
    editCheck.flush({
      email: false,
      mobileNumber: false,
      panNumber: false,
      aadhaarNumber: false,
    });
  });

  it('normalizes legacy PascalCase employee and work-history responses', () => {
    let mobileNumber = '';
    let addressLine1 = '';
    let skillIds: string[] = [];
    crm.getEmployee('employee-1').subscribe(profile => {
      mobileNumber = profile.mobileNumber;
      addressLine1 = profile.permanentAddressDetails?.addressLine1 ?? '';
      skillIds = profile.skillIds;
    });
    http.expectOne('/api/v1/crm/employees/employee-1').flush({
      Id: 'employee-1',
      EmployeeCode: 'EMP-001',
      FirstName: 'Ada',
      LastName: 'Lovelace',
      Email: 'ada@example.test',
      MobileNumber: '5550100',
      EmploymentStatus: 'Active',
      RegistrationStatus: 'Approved',
      PermanentAddressLine1: '12 Main Street',
      PermanentCountryId: 'country-1',
      PermanentStateId: 'state-1',
      PermanentCity: 'Example City',
      PermanentPinCode: '123456',
      SkillIdsCsv: 'skill-1,skill-2',
    });
    expect(mobileNumber).toBe('5550100');
    expect(addressLine1).toBe('12 Main Street');
    expect(skillIds).toEqual(['skill-1', 'skill-2']);

    let companyName = '';
    let skills: string[] = [];
    crm.getWorkExperiences('employee-1').subscribe(experiences => {
      companyName = experiences[0]?.companyName ?? '';
      skills = experiences[0]?.skillsAndTechnologies ?? [];
    });
    http.expectOne('/api/v1/crm/employees/employee-1/work-experiences').flush([{
      Id: 'experience-1',
      CompanyName: 'Analytical Engines',
      JobTitle: 'Engineer',
      SkillsAndTechnologiesJson: '["JavaScript","Math"]',
      CurrentlyWorkingHere: 0,
    }]);
    expect(companyName).toBe('Analytical Engines');
    expect(skills).toEqual(['JavaScript', 'Math']);
  });

  it('marks the optional passport lookup as suppressing global error notifications', () => {
    crm.getPassport('employee-1').subscribe();
    const request = http.expectOne('/api/v1/crm/employees/employee-1/passport');
    expect(request.request.context.get(SUPPRESS_API_ERROR_NOTIFICATION)).toBe(true);
    request.flush(null);
  });

  it('uses the Employee Management view, soft-delete, and unpaginated export endpoints', () => {
    crm.searchEmployees('Alex', 'Active', 2, 10).subscribe();
    const search = http.expectOne(request =>
      request.url === '/api/v1/crm/employees' &&
      request.params.get('search') === 'Alex' &&
      request.params.get('employmentStatus') === 'Active' &&
      request.params.get('page') === '2' &&
      request.params.get('pageSize') === '10',
    );
    expect(search.request.method).toBe('GET');
    search.flush({ items: [], totalCount: 0, page: 2, pageSize: 10 });

    crm.viewEmployee('employee/1').subscribe();
    const view = http.expectOne('/api/v1/crm/employees/employee%2F1/view');
    expect(view.request.method).toBe('GET');
    view.flush(null);

    crm.deleteEmployee('employee/1').subscribe();
    const remove = http.expectOne('/api/v1/crm/employees/employee%2F1');
    expect(remove.request.method).toBe('DELETE');
    remove.flush(null);

    crm.exportEmployees(' Alex ', 'Inactive').subscribe();
    const exportRequest = http.expectOne(request =>
      request.url === '/api/v1/crm/employees/export' &&
      request.params.get('search') === 'Alex' &&
      request.params.get('employmentStatus') === 'Inactive',
    );
    expect(exportRequest.request.method).toBe('GET');
    exportRequest.flush([]);
  });

  it('sends work history and certificate in the employee create multipart request', () => {
    const certificate = new File(['certificate'], 'experience.pdf', {
      type: 'application/pdf',
    });
    const requestBody: CreateEmployeeRecordRequest = {
      firstName: 'Alex',
      lastName: 'Employee',
      email: 'alex@example.com',
      mobileNumber: '5550100',
      panNumber: 'ABCDE1234F',
      aadhaarNumber: '123456789012',
      dateOfBirth: null,
      gender: '',
      cityLocation: '',
      currentAddress: '',
      permanentAddressDetails: {
        addressLine1: '12 Main Street',
        addressLine2: null,
        countryId: 'country-id',
        stateId: 'state-id',
        city: 'Example City',
        districtId: 'district-id',
        pinCode: '123456',
        landmark: 'Near the park',
      },
      presentAddressDetails: {
        addressLine1: '45 Second Street',
        addressLine2: 'West Block',
        countryId: 'country-id',
        stateId: 'state-id',
        city: 'Example City',
        districtId: null,
        pinCode: '654321',
        landmark: null,
      },
      isPresentAddressSameAsPermanent: false,
      qualificationId: 'qualification-id',
      totalExperienceYears: 4,
      skillIds: [
        'a2000000-0000-0000-0000-000000000002',
        'a2000000-0000-0000-0000-000000000004',
      ],
      positionId: 'position-manager',
      designationId: 'designation-id',
      departmentId: 'department-id',
      employeeSource: '',
      countryId: null,
      stateId: null,
      districtId: null,
      resume: null,
      profilePhotograph: null,
      aadhaarCardPhoto: null,
      panCardPhoto: null,
      workExperiences: [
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
      ],
    };

    crm.createEmployee(requestBody).subscribe();

    const request = http.expectOne('/api/v1/crm/employees');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toBeInstanceOf(FormData);
    const formData = request.request.body as FormData;
    expect(formData.get('firstName')).toBe('Alex');
    expect(formData.get('lastName')).toBe('Employee');
    expect(formData.has('fullName')).toBe(false);
    expect(formData.get('workExperiences[0].companyName')).toBe('Example Software Ltd');
    expect(formData.get('workExperiences[0].currentlyWorking')).toBe('false');
    expect(formData.get('workExperiences[0].experienceCertificateType')).toBe('Relieving Letter');
    expect(formData.get('workExperiences[0].experienceCertificate')).toBe(certificate);
    expect(formData.get('panNumber')).toBe('ABCDE1234F');
    expect(formData.get('aadhaarNumber')).toBe('123456789012');
    expect(formData.get('qualificationId')).toBe('qualification-id');
    expect(formData.get('positionId')).toBe('position-manager');
    expect(formData.get('designationId')).toBe('designation-id');
    expect(formData.get('departmentId')).toBe('department-id');
    expect(formData.get('permanentAddressDetails.addressLine1')).toBe('12 Main Street');
    expect(formData.get('permanentAddressDetails.countryId')).toBe('country-id');
    expect(formData.get('permanentAddressDetails.pinCode')).toBe('123456');
    expect(formData.get('presentAddressDetails.addressLine1')).toBe('45 Second Street');
    expect(formData.get('presentAddressDetails.addressLine2')).toBe('West Block');
    expect(formData.get('isPresentAddressSameAsPermanent')).toBe('false');
    expect(formData.getAll('skillIds')).toEqual([
      'a2000000-0000-0000-0000-000000000002',
      'a2000000-0000-0000-0000-000000000004',
    ]);
    expect(formData.has('highestQualification')).toBe(false);
    request.flush({});
  });

  it('uses the skill catalog API for skill options', () => {
    crm.getEmployeeCatalog('skills').subscribe();

    const request = http.expectOne('/api/v1/skills');
    expect(request.request.method).toBe('GET');
    request.flush([{ id: 'a2000000-0000-0000-0000-000000000001', name: 'C#' }]);
  });

  it('loads active positions and employees assigned to a position', () => {
    crm.getPositions().subscribe();
    const positions = http.expectOne('/api/v1/employee-catalogs/positions');
    expect(positions.request.method).toBe('GET');
    positions.flush([{ id: 'position-manager', name: 'Manager' }]);

    crm.getEmployeesByPosition('position-manager').subscribe();
    const employees = http.expectOne('/api/v1/employee-catalogs/positions/position-manager/employees');
    expect(employees.request.method).toBe('GET');
    employees.flush([]);
  });

  it('uses the parent-linked geography CRUD endpoints', () => {
    crm.createCountry('India').subscribe();
    const createCountry = http.expectOne('/api/v1/geography/countries');
    expect(createCountry.request.method).toBe('POST');
    expect(createCountry.request.body).toEqual({ name: 'India' });
    createCountry.flush({ id: 'country-id', name: 'India' });

    crm.updateCountry('country-id', 'Republic of India').subscribe();
    const updateCountry = http.expectOne('/api/v1/geography/countries/country-id');
    expect(updateCountry.request.method).toBe('PUT');
    updateCountry.flush({ id: 'country-id', name: 'Republic of India' });

    crm.deleteCountry('country-id').subscribe();
    const deleteCountry = http.expectOne('/api/v1/geography/countries/country-id');
    expect(deleteCountry.request.method).toBe('DELETE');
    deleteCountry.flush(null);

    crm.createState('country-id', 'Maharashtra').subscribe();
    const createState = http.expectOne('/api/v1/geography/countries/country-id/states');
    expect(createState.request.method).toBe('POST');
    expect(createState.request.body).toEqual({ name: 'Maharashtra' });
    createState.flush({ id: 'state-id', countryId: 'country-id', name: 'Maharashtra' });

    crm.updateState('state-id', 'Goa').subscribe();
    const updateState = http.expectOne('/api/v1/geography/states/state-id');
    expect(updateState.request.method).toBe('PUT');
    updateState.flush({ id: 'state-id', countryId: 'country-id', name: 'Goa' });

    crm.deleteState('state-id').subscribe();
    const deleteState = http.expectOne('/api/v1/geography/states/state-id');
    expect(deleteState.request.method).toBe('DELETE');
    deleteState.flush(null);

    crm.createDistrict('state-id', 'Pune').subscribe();
    const createDistrict = http.expectOne('/api/v1/geography/states/state-id/districts');
    expect(createDistrict.request.method).toBe('POST');
    expect(createDistrict.request.body).toEqual({ name: 'Pune' });
    createDistrict.flush({ id: 'district-id', stateId: 'state-id', name: 'Pune' });

    crm.updateDistrict('district-id', 'Pimpri-Chinchwad').subscribe();
    const updateDistrict = http.expectOne('/api/v1/geography/districts/district-id');
    expect(updateDistrict.request.method).toBe('PUT');
    updateDistrict.flush({ id: 'district-id', stateId: 'state-id', name: 'Pimpri-Chinchwad' });

    crm.deleteDistrict('district-id').subscribe();
    const deleteDistrict = http.expectOne('/api/v1/geography/districts/district-id');
    expect(deleteDistrict.request.method).toBe('DELETE');
    deleteDistrict.flush(null);
  });
});
