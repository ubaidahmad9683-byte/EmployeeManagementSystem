import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of } from 'rxjs';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { EmployeeWorkExperienceComponent } from './employee-work-experience.component';

describe('EmployeeWorkExperienceComponent', () => {
  const getWorkExperiences = vi.fn(() => of([]));
  const getEmployeeCatalog = vi.fn(() => of([{ id: 'company-1', name: 'Example Company' }]));
  const saveWorkExperiences = vi.fn(() => of([]));
  const snackBar = { open: vi.fn(), openFromComponent: vi.fn() };

  beforeEach(async () => {
    getWorkExperiences.mockReset().mockReturnValue(of([]));
    getEmployeeCatalog.mockReset().mockReturnValue(of([{ id: 'company-1', name: 'Example Company' }]));
    saveWorkExperiences.mockReset().mockReturnValue(of([]));
    snackBar.open.mockClear();
    await TestBed.configureTestingModule({
      imports: [EmployeeWorkExperienceComponent],
      providers: [
        {
          provide: EmployeeCrmService,
          useValue: { getWorkExperiences, getEmployeeCatalog, saveWorkExperiences },
        },
        { provide: MatSnackBar, useValue: snackBar },
      ],
    }).compileComponents();
  });

  it('adds and removes experience cards through the FormArray', () => {
    const fixture = TestBed.createComponent(EmployeeWorkExperienceComponent);
    fixture.componentRef.setInput('employeeId', 'employee-id');
    fixture.detectChanges();
    const component = fixture.componentInstance;

    component.addExperience();
    component.addExperience();
    expect(component.experienceArray.length).toBe(2);

    component.removeExperience(0);
    expect(component.experienceArray.length).toBe(1);
  });

  it('loads company options for work-experience forms', () => {
    const fixture = TestBed.createComponent(EmployeeWorkExperienceComponent);
    fixture.componentRef.setInput('employeeId', 'employee-id');
    fixture.detectChanges();

    expect(getEmployeeCatalog).toHaveBeenCalledWith('companies');
    expect(fixture.componentInstance.companyOptions()).toEqual([
      { id: 'company-1', name: 'Example Company' },
    ]);
  });

  it('omits the end date for a current role and persists validated experience', () => {
    const fixture = TestBed.createComponent(EmployeeWorkExperienceComponent);
    fixture.componentRef.setInput('employeeId', 'employee-id');
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.addExperience();
    const experience = component.experienceArray.at(0);
    experience.patchValue({
      companyName: 'Example Company',
      jobTitle: 'Software Engineer',
      employmentType: 'Full-Time',
      workLocation: 'Remote',
      workMode: 'Remote',
      startDate: '2023-02-01',
      currentlyWorkingHere: true,
      jobResponsibilities: 'Built accessible enterprise applications.',
      noticePeriod: '30 days',
    });
    component.setCurrentlyWorking(0, true);

    expect(experience.controls.endDate.disabled).toBe(true);
    expect(experience.controls.endDate.value).toBeNull();

    component.save();

    expect(saveWorkExperiences).toHaveBeenCalledWith('employee-id', [
      expect.objectContaining({
        startDate: '2023-02-01',
        endDate: null,
        currentlyWorkingHere: true,
      }),
    ]);
  });

  it('keeps invalid experience from being submitted', () => {
    const fixture = TestBed.createComponent(EmployeeWorkExperienceComponent);
    fixture.componentRef.setInput('employeeId', 'employee-id');
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.addExperience();

    component.save();

    expect(component.experienceArray.at(0).controls.companyName.touched).toBe(true);
    expect(saveWorkExperiences).not.toHaveBeenCalled();
  });
});
