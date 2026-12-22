import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { EmployeeRegisterComponent } from './employee-register.component';

describe('EmployeeRegisterComponent', () => {
  const getEmployeeCatalog = vi.fn(() =>
    of([{ id: 'company-1', name: 'Example Company' }]),
  );
  const registerEmployee = vi.fn(() =>
    of({ employeeId: 'employee-id', employeeCode: 'EM-TEST', registrationStatus: 'Submitted' }),
  );
  const snackBar = { open: vi.fn(), openFromComponent: vi.fn() };

  beforeEach(async () => {
    getEmployeeCatalog.mockClear();
    registerEmployee.mockClear();
    snackBar.open.mockClear();
    await TestBed.configureTestingModule({
      imports: [EmployeeRegisterComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { registerEmployee } },
        { provide: EmployeeCrmService, useValue: { getEmployeeCatalog } },
        { provide: MatSnackBar, useValue: snackBar },
      ],
    }).compileComponents();
  });

  it('requires valid PAN and 12-digit Aadhaar before submitting', () => {
    const fixture = TestBed.createComponent(EmployeeRegisterComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.form.patchValue({
      fullName: 'Alex Employee',
      mobileNumber: '5550100200',
      email: 'alex.employee@example.test',
      panNumber: 'invalid',
      aadhaarNumber: '1234',
      password: 'Strong-Test123!',
      confirmPassword: 'Strong-Test123!',
    });

    component.submit();

    expect(component.form.controls.panNumber.hasError('pattern')).toBe(true);
    expect(component.form.controls.aadhaarNumber.hasError('pattern')).toBe(true);
    expect(registerEmployee).not.toHaveBeenCalled();
  }, 10000);

  it('submits the validated PAN and Aadhaar with employee registration', () => {
    const fixture = TestBed.createComponent(EmployeeRegisterComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.form.patchValue({
      fullName: 'Alex Employee',
      mobileNumber: '5550100200',
      email: 'alex.employee@example.test',
      panNumber: 'ABCDE1234F',
      aadhaarNumber: '000000000000',
      password: 'Strong-Test123!',
      confirmPassword: 'Strong-Test123!',
    });

    component.submit();

    expect(registerEmployee).toHaveBeenCalledWith(
      expect.objectContaining({
        panNumber: 'ABCDE1234F',
        aadhaarNumber: '000000000000',
      }),
    );
    expect(component.registration()?.employeeCode).toBe('EM-TEST');
  });

  it('submits optional work-experience entries and omits the end date for a current role', () => {
    const fixture = TestBed.createComponent(EmployeeRegisterComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.form.patchValue({
      fullName: 'Alex Employee',
      mobileNumber: '5550100200',
      email: 'alex.employee@example.test',
      panNumber: 'ABCDE1234F',
      aadhaarNumber: '000000000000',
      password: 'Strong-Test123!',
      confirmPassword: 'Strong-Test123!',
    });
    component.addExperience();
    const experience = component.workExperienceArray.at(0);
    experience.patchValue({
      companyName: 'Example Company',
      designation: '.NET Developer',
      employmentType: 'Full-Time',
      location: 'Hyderabad, India',
      startDate: '2023-02-01',
      currentlyWorking: true,
      skills: 'C#, .NET Core, Angular',
      responsibilities: 'Built business applications.',
    });
    component.setCurrentlyWorking(0, true);

    component.submit();

    expect(experience.controls.endDate.disabled).toBe(true);
    expect(registerEmployee).toHaveBeenCalledWith(
      expect.objectContaining({
        workExperiences: [
          expect.objectContaining({
            companyName: 'Example Company',
            designation: '.NET Developer',
            startDate: '2023-02-01',
            endDate: null,
            currentlyWorking: true,
          }),
        ],
      }),
    );
  });

  it('loads companies for the registration work-experience dropdown', () => {
    const fixture = TestBed.createComponent(EmployeeRegisterComponent);
    fixture.detectChanges();

    expect(getEmployeeCatalog).toHaveBeenCalledWith('companies');
    expect(fixture.componentInstance.companyOptions()).toEqual([
      { id: 'company-1', name: 'Example Company' },
    ]);
  });
});
