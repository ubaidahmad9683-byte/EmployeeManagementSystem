import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { RegisterComponent } from './register.component';

describe('RegisterComponent', () => {
  const registerClientWithDocuments = vi.fn(() =>
    of({ clientId: 'client-id', clientCode: 'CL-TEST', registrationStatus: 'Submitted' }),
  );
  const draftResponse = {
    clientCode: 'CL-DRAFT',
    companyName: 'Example Company',
    contactPersonName: '',
    mobileNumber: '',
    email: 'alex@example.test',
    companyAddress: '',
    gstNumber: null,
    businessCategory: null,
    documents: [],
  };
  const saveClientDraft = vi.fn(() => of(draftResponse));
  const resumeClientDraft = vi.fn(() => of(draftResponse));

  beforeEach(async () => {
    registerClientWithDocuments.mockClear();
    saveClientDraft.mockClear();
    resumeClientDraft.mockClear();
    await TestBed.configureTestingModule({
      imports: [RegisterComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            registerClientWithDocuments,
            saveClientDraft,
            resumeClientDraft,
          },
        },
      ],
    }).compileComponents();
  });

  it('requires a business category before submitting registration', () => {
    const fixture = TestBed.createComponent(RegisterComponent);
    const component = fixture.componentInstance;
    component.form.patchValue({
      companyName: 'Example Company',
      contactPersonName: 'Alex Example',
      mobileNumber: '5550100100',
      email: 'alex@example.test',
      password: 'Strong-Test123!',
      confirmPassword: 'Strong-Test123!',
      companyAddress: '100 Example Street',
      businessCategory: '',
    });

    component.submit();

    expect(component.form.controls.businessCategory.hasError('required')).toBe(true);
    expect(registerClientWithDocuments).not.toHaveBeenCalled();
  });

  it('requires a company document before final submission', () => {
    const component = TestBed.createComponent(RegisterComponent).componentInstance;
    component.form.patchValue({
      companyName: 'Example Company',
      contactPersonName: 'Alex Example',
      mobileNumber: '5550100100',
      email: 'alex@example.test',
      password: 'Strong-Test123!',
      confirmPassword: 'Strong-Test123!',
      companyAddress: '100 Example Street',
      businessCategory: 'Staffing',
    });

    component.submit();

    expect(component.uploadError()).toContain('company document');
    expect(registerClientWithDocuments).not.toHaveBeenCalled();
  });

  it('saves an incomplete application when email and password are valid', () => {
    const component = TestBed.createComponent(RegisterComponent).componentInstance;
    component.form.patchValue({
      email: 'alex@example.test',
      password: 'Strong-Test123!',
      confirmPassword: 'Strong-Test123!',
    });

    component.saveDraft();

    expect(saveClientDraft).toHaveBeenCalledOnce();
    expect(component.draftCode()).toBe('CL-DRAFT');
    expect(component.existingDocuments()).toEqual([]);
  });

  it('resumes a draft using its registration credentials', () => {
    const component = TestBed.createComponent(RegisterComponent).componentInstance;
    component.resumeForm.setValue({
      email: 'alex@example.test',
      password: 'Strong-Test123!',
    });

    component.resumeDraft();

    expect(resumeClientDraft).toHaveBeenCalledWith({
      email: 'alex@example.test',
      password: 'Strong-Test123!',
    });
    expect(component.draftCode()).toBe('CL-DRAFT');
    expect(component.form.controls.companyName.value).toBe('Example Company');
  });
});
