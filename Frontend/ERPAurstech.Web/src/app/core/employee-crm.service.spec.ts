import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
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

  it('sends work history and certificate in the employee create multipart request', () => {
    const certificate = new File(['certificate'], 'experience.pdf', {
      type: 'application/pdf',
    });
    const requestBody: CreateEmployeeRecordRequest = {
      fullName: 'Alex Employee',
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
    expect(formData.get('workExperiences[0].companyName')).toBe('Example Software Ltd');
    expect(formData.get('workExperiences[0].currentlyWorking')).toBe('false');
    expect(formData.get('workExperiences[0].experienceCertificateType')).toBe('Relieving Letter');
    expect(formData.get('workExperiences[0].experienceCertificate')).toBe(certificate);
    expect(formData.get('panNumber')).toBe('ABCDE1234F');
    expect(formData.get('aadhaarNumber')).toBe('123456789012');
    expect(formData.get('qualificationId')).toBe('qualification-id');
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
