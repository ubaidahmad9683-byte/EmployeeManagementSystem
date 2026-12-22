import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { PublicEmployeeApplication } from '../../core/public-submissions.models';
import { PublicSubmissionsService } from '../../core/public-submissions.service';
import { PublicEmployeeApplicationEditDialogComponent } from './public-employee-application-edit-dialog.component';

describe('PublicEmployeeApplicationEditDialogComponent', () => {
  const application: PublicEmployeeApplication = {
    id: 'application-id',
    fullName: 'Alex Applicant',
    dateOfBirth: '1995-03-26',
    gender: 'Male',
    contactNumber: '8948309683',
    email: 'alex@example.com',
    address: 'Mumbai',
    qualification: 'MCA',
    experienceType: 'Experience',
    experienceYears: null,
    experienceMonths: null,
    recentSalary: 1200,
    expectedSalary: 5000,
    submittedAt: '2026-12-17T12:30:00Z',
    interestedIn: ['Operations', 'Marketing'],
    preferredLocations: ['Pune', 'Chennai'],
    resumeFileName: 'resume.pdf',
    hasAadhaarCardPhoto: true,
    hasPanCardPhoto: true,
  };
  const updatedApplication = { ...application, fullName: 'Updated Applicant' };
  const updateApplication = vi.fn((_id: string, _body: FormData) => of(updatedApplication));
  const dialogRef = { close: vi.fn() };

  beforeEach(async () => {
    updateApplication.mockClear();
    dialogRef.close.mockClear();
    await TestBed.configureTestingModule({
      imports: [PublicEmployeeApplicationEditDialogComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: application },
        { provide: MatDialogRef, useValue: dialogRef },
        {
          provide: PublicSubmissionsService,
          useValue: { updateEmployeeApplication: updateApplication },
        },
      ],
    }).compileComponents();
  });

  it('validates experience duration and clears it when changed to fresher', () => {
    const component = TestBed.createComponent(PublicEmployeeApplicationEditDialogComponent).componentInstance;
    expect(component.form.valid).toBe(true);

    component.form.controls.experienceYears.setValue(0);
    component.form.controls.experienceMonths.setValue(0);
    expect(component.form.hasError('experienceDurationZero')).toBe(true);

    component.form.controls.experienceMonths.setValue(null);
    expect(component.form.hasError('experienceDurationIncomplete')).toBe(true);

    component.form.controls.experienceType.setValue('Fresher');
    expect(component.form.controls.experienceYears.value).toBeNull();
    expect(component.form.controls.experienceMonths.value).toBeNull();
    expect(component.form.hasError('experienceDurationZero')).toBe(false);
  });

  it('submits the edited application fields and optional replacement resume', () => {
    const component = TestBed.createComponent(PublicEmployeeApplicationEditDialogComponent).componentInstance;
    const resume = new File(['resume'], 'new-resume.pdf', { type: 'application/pdf' });
    component.form.controls.fullName.setValue('Updated Applicant');
    component.form.controls.interestedIn.setValue(['HR', 'Operations']);
    component.form.controls.preferredLocations.setValue(['Delhi', 'Bangalore']);
    component.form.controls.experienceYears.setValue(2);
    component.form.controls.experienceMonths.setValue(6);
    component.selectedResume.set(resume);

    component.save();

    expect(updateApplication).toHaveBeenCalledTimes(1);
    const body = updateApplication.mock.calls[0][1];
    expect(body.get('FullName')).toBe('Updated Applicant');
    expect(body.getAll('InterestedIn')).toEqual(['HR', 'Operations']);
    expect(body.getAll('PreferredLocations')).toEqual(['Delhi', 'Bangalore']);
    expect(body.get('ExperienceYears')).toBe('2');
    expect(body.get('ExperienceMonths')).toBe('6');
    expect(body.get('Resume')).toMatchObject({ name: 'new-resume.pdf', type: 'application/pdf' });
    expect(body.get('RemoveResume')).toBe('false');
    expect(dialogRef.close).toHaveBeenCalledWith(updatedApplication);
  });

  it('omits empty duration fields for a legacy experience application', () => {
    const component = TestBed.createComponent(PublicEmployeeApplicationEditDialogComponent).componentInstance;

    component.save();

    const body = updateApplication.mock.calls[0][1];
    expect(body.has('ExperienceYears')).toBe(false);
    expect(body.has('ExperienceMonths')).toBe(false);
  });

  it('submits an explicit request to remove an existing resume', () => {
    const component = TestBed.createComponent(PublicEmployeeApplicationEditDialogComponent).componentInstance;
    component.form.controls.removeResume.setValue(true);

    component.save();

    const body = updateApplication.mock.calls[0][1];
    expect(body.get('RemoveResume')).toBe('true');
    expect(body.has('Resume')).toBe(false);
  });
});
