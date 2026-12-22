import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { PublicClientEnquiry } from '../../core/public-submissions.models';
import { PublicSubmissionsService } from '../../core/public-submissions.service';
import { PublicClientEnquiryEditDialogComponent } from './public-client-enquiry-edit-dialog.component';

describe('PublicClientEnquiryEditDialogComponent', () => {
  const enquiry: PublicClientEnquiry = {
    id: 'enquiry-id',
    companyType: 'Clinic',
    otherCompanyType: null,
    companyName: 'Tata Hospital',
    location: 'Mumbai',
    contactPersonName: 'HR',
    contactPersonPosition: 'HR Head',
    contactNumber: '111111111111',
    email: 'tata@example.com',
    requirementAvailable: true,
    submittedAt: '2026-12-17T12:33:00Z',
    requirements: [{
      id: 'requirement-id',
      category: 'Supervisor',
      otherCategory: null,
      quantity: 1,
      workingShift: 'Day',
      workingHours: 8,
      salaryRange: '10K - 12K',
      experienceRequirement: '1 - 3 years',
    }],
    hasAadhaarCardPhoto: false,
    hasPanCardPhoto: false,
  };
  const updatedEnquiry = { ...enquiry, companyName: 'Updated Clinic' };
  const updateClientEnquiry = vi.fn((_id: string, _request: unknown) => of(updatedEnquiry));
  const dialogRef = { close: vi.fn() };

  beforeEach(async () => {
    updateClientEnquiry.mockClear();
    dialogRef.close.mockClear();
    await TestBed.configureTestingModule({
      imports: [PublicClientEnquiryEditDialogComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: enquiry },
        { provide: MatDialogRef, useValue: dialogRef },
        {
          provide: PublicSubmissionsService,
          useValue: { updateClientEnquiry },
        },
      ],
    }).compileComponents();
  });

  it('updates company and nested requirement fields and returns the saved enquiry', () => {
    const component = TestBed.createComponent(PublicClientEnquiryEditDialogComponent).componentInstance;
    component.form.controls.companyName.setValue('Updated Clinic');
    component.form.controls.contactPersonPosition.setValue('Operations Head');
    const requirement = component.requirements.at(0);
    requirement.get('quantity')?.setValue(3);
    requirement.get('salaryRange')?.setValue('12K - 15K');

    component.save();

    expect(updateClientEnquiry).toHaveBeenCalledTimes(1);
    const request = updateClientEnquiry.mock.calls[0][1] as {
      companyName: string;
      contactPersonPosition: string;
      requirements: Array<{ quantity: number; salaryRange: string }>;
    };
    expect(request.companyName).toBe('Updated Clinic');
    expect(request.contactPersonPosition).toBe('Operations Head');
    expect(request.requirements).toEqual([
      expect.objectContaining({ quantity: 3, salaryRange: '12K - 15K' }),
    ]);
    expect(dialogRef.close).toHaveBeenCalledWith(updatedEnquiry);
  });

  it('clears requirements from the update when availability is changed to No', () => {
    const component = TestBed.createComponent(PublicClientEnquiryEditDialogComponent).componentInstance;
    component.form.controls.requirementAvailable.setValue(false);

    component.save();

    const request = updateClientEnquiry.mock.calls[0][1] as { requirementAvailable: boolean; requirements: unknown[] };
    expect(request.requirementAvailable).toBe(false);
    expect(request.requirements).toEqual([]);
  });

  it('requires an other-company description and at least one row when requirements are available', () => {
    const component = TestBed.createComponent(PublicClientEnquiryEditDialogComponent).componentInstance;
    component.form.controls.companyType.setValue('Other');
    component.form.controls.otherCompanyType.setValue('   ');
    expect(component.form.hasError('otherCompanyTypeRequired')).toBe(true);

    component.form.controls.otherCompanyType.setValue('Diagnostic clinic');
    component.requirements.clear();
    expect(component.form.hasError('requirementsRequired')).toBe(true);
  });
});
