import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import {
  EmployeeAddressDetails,
  EmployeeProfile,
  UpdateEmployeeProfileRequest,
} from '../../core/employee-crm.models';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { NotificationService } from '../../core/notification.service';
import { EmployeeWorkExperienceComponent } from './employee-work-experience.component';
import { EmployeeProfileComponent } from './employee-profile.component';

describe('EmployeeProfileComponent', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('returns to the employee list after a successful edit', async () => {
    const address: EmployeeAddressDetails = {
      addressLine1: '12 Main Street',
      addressLine2: null,
      countryId: 'country-1',
      stateId: 'state-1',
      city: 'Bengaluru',
      districtId: null,
      pinCode: '560001',
      landmark: null,
    };
    const addressFormValues = {
      ...address,
      addressLine2: '',
      districtId: '',
      landmark: '',
    };
    const employee: EmployeeProfile = {
      id: 'employee-1',
      employeeCode: 'EM-001',
      fullName: 'Alex Employee',
      email: 'alex@example.com',
      mobileNumber: '5550100',
      employmentStatus: 'Active',
      registrationStatus: 'Approved',
      joiningDate: null,
      createdAt: '2026-01-01T00:00:00Z',
      createdByUserId: null,
      version: 'version-1',
      hasLinkedAccount: false,
      dateOfBirth: null,
      gender: null,
      permanentAddress: '12 Main Street, Bengaluru, 560001',
      currentAddress: '12 Main Street, Bengaluru, 560001',
      permanentAddressDetails: address,
      presentAddressDetails: null,
      isPresentAddressSameAsPermanent: true,
      totalExperienceYears: null,
      cityLocation: 'Bengaluru',
      qualificationId: null,
      highestQualification: null,
      skills: null,
      skillIds: [],
      designationId: null,
      designation: null,
      departmentId: null,
      department: null,
      employeeSource: null,
      countryId: 'country-1',
      countryName: 'India',
      stateId: 'state-1',
      stateName: 'Karnataka',
      districtId: null,
      districtName: null,
      updatedAt: null,
      documents: [],
      history: [],
    };
    const crm = {
      getWorkExperiences: vi.fn(() => of([])),
      getEmployeeCatalog: vi.fn(() => of([{ id: 'company-1', name: 'Acme Technologies Ltd' }])),
      checkEmployeeDuplicates: vi.fn(() => of({
        email: false,
        mobileNumber: false,
        panNumber: false,
        aadhaarNumber: false,
      })),
      updateEmployee: vi.fn((_employeeId: string, _request: UpdateEmployeeProfileRequest) => of(employee)),
      saveWorkExperiences: vi.fn(() => of([])),
    };

    await TestBed.configureTestingModule({
      imports: [EmployeeProfileComponent],
      providers: [
        { provide: EmployeeCrmService, useValue: crm },
        provideRouter([]),
        { provide: NotificationService, useValue: { success: vi.fn() } },
        { provide: AuthService, useValue: { userRoles: () => [] } },
      ],
    }).compileComponents();

    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(EmployeeProfileComponent);
    const component = fixture.componentInstance;
    component.profile.set(employee);
    component.loading.set(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Create login');
    expect(fixture.nativeElement.textContent).not.toContain('Send invite');
    component.error.set('');
    component.form.patchValue({
      fullName: employee.fullName,
      mobileNumber: employee.mobileNumber,
      email: employee.email,
      panNumber: 'abcde1234f',
      aadhaarNumber: '123456789012',
      permanentAddressDetails: addressFormValues,
      presentAddressDetails: addressFormValues,
      isPresentAddressSameAsPermanent: true,
      employmentStatus: employee.employmentStatus,
      registrationStatus: employee.registrationStatus,
    });

    await new Promise(resolve => setTimeout(resolve, 400));
    expect(crm.checkEmployeeDuplicates).toHaveBeenCalledWith({
      email: employee.email,
      mobileNumber: employee.mobileNumber,
      panNumber: 'ABCDE1234F',
      aadhaarNumber: '123456789012',
    }, employee.id);

    const experienceComponent = fixture.debugElement
      .query(By.directive(EmployeeWorkExperienceComponent))
      .componentInstance as EmployeeWorkExperienceComponent;
    experienceComponent.addExperience();
    experienceComponent.experienceArray.at(0).patchValue({
      companyName: 'Acme Technologies Ltd',
      jobTitle: 'Software Engineer',
      employmentType: 'Full-Time',
      workLocation: 'Bengaluru',
      workMode: 'Hybrid',
      startDate: '2020-01-01',
      endDate: '2023-01-01',
      skillsAndTechnologies: ['Angular'],
      jobResponsibilities: 'Built business applications.',
      noticePeriod: '30 days',
    });
    component.form.controls.fullName.setValue('Alex Updated');
    const selectTab = (section: string): void => {
      const tab = fixture.nativeElement.querySelector(
        `#employee-section-${section}-tab`,
      ) as HTMLButtonElement;
      tab.click();
      fixture.detectChanges();
    };
    expect(fixture.nativeElement.querySelectorAll('[role="tab"]')).toHaveLength(4);
    selectTab('address');
    selectTab('identity');
    selectTab('workExperience');

    expect(crm.updateEmployee).not.toHaveBeenCalled();
    expect(crm.saveWorkExperiences).not.toHaveBeenCalled();
    expect(component.form.controls.fullName.value).toBe('Alex Updated');

    component.save(employee);

    expect(crm.updateEmployee).toHaveBeenCalledOnce();
    expect(crm.saveWorkExperiences).not.toHaveBeenCalled();
    expect(crm.updateEmployee.mock.calls[0]?.[1].panNumber).toBe('ABCDE1234F');
    expect(crm.updateEmployee.mock.calls[0]?.[1].fullName).toBe('Alex Updated');
    expect(crm.updateEmployee.mock.calls[0]?.[1].workExperiences).toHaveLength(1);
    expect(crm.updateEmployee.mock.calls[0]?.[1].workExperiences[0]?.companyName)
      .toBe('Acme Technologies Ltd');
    expect(navigate).toHaveBeenCalledWith(['/crm/employees']);
  }, 15000);
});
