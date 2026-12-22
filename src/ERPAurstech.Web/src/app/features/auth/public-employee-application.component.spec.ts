import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { PublicEmployeeApplicationService } from '../../core/public-employee-application.service';
import { PublicEmployeeApplicationComponent } from './public-employee-application.component';

describe('PublicEmployeeApplicationComponent', () => {
  const submitApplication = vi.fn((_body: FormData) =>
    of({ applicationId: 'application-id', submittedAt: '' }));

  beforeEach(async () => {
    submitApplication.mockReset();
    submitApplication.mockReturnValue(of({ applicationId: 'application-id', submittedAt: '' }));
    await TestBed.configureTestingModule({
      imports: [PublicEmployeeApplicationComponent],
      providers: [
        {
          provide: PublicEmployeeApplicationService,
          useValue: { submit: submitApplication },
        },
      ],
    }).compileComponents();
  });

  it('shows required years and months for experience and clears them for fresher', () => {
    const fixture = TestBed.createComponent(PublicEmployeeApplicationComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[formControlName="experienceYears"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[formControlName="experienceMonths"]')).toBeNull();

    component.form.controls.experienceType.setValue('Experience');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[formControlName="experienceYears"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[formControlName="experienceMonths"]')).not.toBeNull();
    expect(component.form.controls.experienceYears.hasError('required')).toBe(true);
    expect(component.form.controls.experienceMonths.hasError('required')).toBe(true);

    component.form.controls.experienceYears.setValue(0);
    component.form.controls.experienceMonths.setValue(0);
    expect(component.form.hasError('experienceDurationZero')).toBe(true);

    component.form.controls.experienceMonths.setValue(3);
    expect(component.form.hasError('experienceDurationZero')).toBe(false);

    component.form.controls.experienceType.setValue('Fresher');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[formControlName="experienceYears"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[formControlName="experienceMonths"]')).toBeNull();
    expect(component.form.controls.experienceYears.value).toBeNull();
    expect(component.form.controls.experienceMonths.value).toBeNull();
  });

  it('submits Aadhaar and PAN photos in their separate multipart fields', () => {
    const fixture = TestBed.createComponent(PublicEmployeeApplicationComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    component.form.patchValue({
      fullName: 'Alex Applicant',
      dateOfBirth: '2000-01-01',
      gender: 'Female',
      contactNumber: '9876543210',
      email: 'alex@example.test',
      address: 'Test address',
      qualification: 'Graduate',
      interestedIn: ['HR'],
      experienceType: 'Fresher',
      preferredLocations: ['Mumbai'],
    });
    const aadhaar = new File(['aadhaar card'], 'aadhaar.png', { type: 'image/png' });
    const pan = new File(['pan card'], 'pan.pdf', { type: 'application/pdf' });
    component.selectIdentityDocument('aadhaar', {
      target: { files: [aadhaar], value: '' },
    } as unknown as Event);
    component.selectIdentityDocument('pan', {
      target: { files: [pan], value: '' },
    } as unknown as Event);

    component.submit();

    expect(submitApplication).toHaveBeenCalledOnce();
    const body = submitApplication.mock.calls[0]?.[0];
    if (!body) {
      throw new Error('Expected the application form to be submitted.');
    }
    expect(body.get('AadhaarCardPhoto')).toMatchObject({ name: 'aadhaar.png' });
    expect(body.get('PanCardPhoto')).toMatchObject({ name: 'pan.pdf' });
    expect(body.has('EmployeeDocuments')).toBe(false);
  });

  it('rejects unsupported identity document formats', () => {
    const fixture = TestBed.createComponent(PublicEmployeeApplicationComponent);
    const component = fixture.componentInstance;
    const invalidFile = new File(['not a card image'], 'identity.txt', { type: 'text/plain' });

    component.selectIdentityDocument('aadhaar', {
      target: { files: [invalidFile], value: '' },
    } as unknown as Event);

    expect(component.aadhaarCardPhoto()).toBeNull();
    expect(component.aadhaarPhotoError()).toContain('PDF, PNG, or JPEG');
  });
});
