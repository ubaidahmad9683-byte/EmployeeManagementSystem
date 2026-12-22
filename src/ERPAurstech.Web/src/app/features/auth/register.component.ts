import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import {
  ClientDraftResponse,
  ClientRegistrationDocument,
  ClientRegistrationResponse,
} from '../../core/auth.models';

const maxDocumentSize = 10 * 1024 * 1024;
const allowedDocumentExtensions = new Set(['.pdf', '.png', '.jpg', '.jpeg']);

function matchingPasswords(control: AbstractControl): ValidationErrors | null {
  return control.get('password')?.value === control.get('confirmPassword')?.value
    ? null
    : { passwordsDoNotMatch: true };
}

@Component({
  selector: 'app-register',
  imports: [
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './register.component.html',
  styleUrl: './auth-form.scss',
})
export class RegisterComponent {
  private readonly formBuilder = inject(FormBuilder).nonNullable;
  private readonly auth = inject(AuthService);

  readonly loading = signal(false);
  readonly error = signal('');
  readonly uploadError = signal('');
  readonly draftNotice = signal('');
  readonly registration = signal<ClientRegistrationResponse | null>(null);
  readonly draftCode = signal('');
  readonly resumeMode = signal(false);
  readonly existingDocuments = signal<ClientRegistrationDocument[]>([]);
  readonly companyDocuments = signal<File[]>([]);
  readonly supportingDocuments = signal<File[]>([]);
  readonly form = this.formBuilder.group(
    {
      companyName: ['', [Validators.required, Validators.maxLength(200)]],
      contactPersonName: ['', [Validators.required, Validators.maxLength(160)]],
      mobileNumber: ['', [Validators.required, Validators.maxLength(32)]],
      email: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
      password: [
        '',
        [
          Validators.required,
          Validators.minLength(12),
          Validators.pattern(/(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9])(?=.*[^a-zA-Z0-9])/),
        ],
      ],
      confirmPassword: ['', Validators.required],
      companyAddress: ['', [Validators.required, Validators.maxLength(500)]],
      gstNumber: ['', Validators.maxLength(32)],
      businessCategory: ['', [Validators.required, Validators.maxLength(100)]],
    },
    { validators: matchingPasswords },
  );
  readonly resumeForm = this.formBuilder.group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
    password: ['', Validators.required],
  });

  submit(): void {
    if (this.form.invalid || this.loading()) {
      this.form.markAllAsTouched();
      return;
    }

    const savedCompanyDocument = this.existingDocuments()
      .some((document) => document.documentType === 'Company');
    if (!savedCompanyDocument && this.companyDocuments().length === 0) {
      this.uploadError.set('Upload at least one company document before submitting.');
      return;
    }

    this.error.set('');
    this.uploadError.set('');
    const {
      confirmPassword: _confirmPassword,
      gstNumber,
      businessCategory,
      ...request
    } = this.form.getRawValue();

    this.loading.set(true);
    this.auth
      .registerClientWithDocuments({
        ...request,
        gstNumber: gstNumber.trim() || null,
        businessCategory: businessCategory.trim() || null,
      }, this.companyDocuments(), this.supportingDocuments())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (response) => {
          this.registration.set(response);
        },
        error: (error: HttpErrorResponse) => this.error.set(this.registrationError(error)),
      });
  }

  saveDraft(): void {
    if (this.loading()) {
      return;
    }

    const { email, password } = this.form.controls;
    const confirmPassword = this.form.controls.confirmPassword;
    email.markAsTouched();
    password.markAsTouched();
    confirmPassword.markAsTouched();
    if (email.invalid || password.invalid || confirmPassword.invalid || this.form.hasError('passwordsDoNotMatch')) {
      this.error.set('Enter a valid email and password, and confirm the password to save your draft.');
      return;
    }

    this.error.set('');
    this.uploadError.set('');
    const values = this.form.getRawValue();
    this.loading.set(true);
    this.auth
      .saveClientDraft({
        email: values.email.trim(),
        password: values.password,
        companyName: values.companyName,
        contactPersonName: values.contactPersonName,
        mobileNumber: values.mobileNumber,
        companyAddress: values.companyAddress,
        gstNumber: values.gstNumber,
        businessCategory: values.businessCategory,
      }, this.companyDocuments(), this.supportingDocuments())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (draft) => this.applyDraft(draft, values.password),
        error: (error: HttpErrorResponse) => this.error.set(this.registrationError(error)),
      });
  }

  resumeDraft(): void {
    if (this.resumeForm.invalid || this.loading()) {
      this.resumeForm.markAllAsTouched();
      return;
    }

    const credentials = this.resumeForm.getRawValue();
    this.error.set('');
    this.loading.set(true);
    this.auth
      .resumeClientDraft(credentials)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (draft) => this.applyDraft(draft, credentials.password),
        error: (error: HttpErrorResponse) => {
          this.error.set(error.status === 404
            ? 'No saved draft was found for those credentials.'
            : 'Could not resume the draft. Check your connection and try again.');
        },
      });
  }

  private applyDraft(draft: ClientDraftResponse, password: string): void {
    this.form.patchValue({
      companyName: draft.companyName,
      contactPersonName: draft.contactPersonName,
      mobileNumber: draft.mobileNumber,
      email: draft.email,
      password,
      confirmPassword: password,
      companyAddress: draft.companyAddress,
      gstNumber: draft.gstNumber ?? '',
      businessCategory: draft.businessCategory ?? '',
    });
    this.draftCode.set(draft.clientCode);
    this.existingDocuments.set(draft.documents);
    this.companyDocuments.set([]);
    this.supportingDocuments.set([]);
    this.draftNotice.set(`Draft ${draft.clientCode} saved. Continue editing and submit when ready.`);
    this.resumeMode.set(false);
    this.resumeForm.reset();
  }

  selectDocuments(event: Event, category: 'company' | 'supporting'): void {
    const input = event.target as HTMLInputElement;
    const selected = Array.from(input.files ?? []);
    input.value = '';
    if (selected.length === 0) {
      return;
    }

    this.uploadError.set('');
    const current = category === 'company' ? this.companyDocuments() : this.supportingDocuments();
    const other = category === 'company' ? this.supportingDocuments() : this.companyDocuments();
    const combined = [...current, ...selected];
    const existing = this.existingDocuments();
    if (combined.length + other.length + existing.length > 5) {
      this.uploadError.set('You can upload up to five documents in total.');
      return;
    }

    const unsupported = selected.find((file) => !allowedDocumentExtensions.has(this.extension(file.name)));
    if (unsupported) {
      this.uploadError.set(`${unsupported.name} is not supported. Choose a PDF, PNG, or JPEG file.`);
      return;
    }
    const oversized = selected.find((file) => file.size === 0 || file.size > maxDocumentSize);
    if (oversized) {
      this.uploadError.set(`${oversized.name} must be between 1 byte and 10 MB.`);
      return;
    }
    const savedBytes = existing.reduce((total, document) => total + document.byteLength, 0);
    const totalSize = [...combined, ...other].reduce((total, file) => total + file.size, savedBytes);
    if (totalSize > 25 * 1024 * 1024) {
      this.uploadError.set('The combined document size cannot exceed 25 MB.');
      return;
    }

    if (category === 'company') {
      this.companyDocuments.set(combined);
    } else {
      this.supportingDocuments.set(combined);
    }
  }

  removeDocument(category: 'company' | 'supporting', index: number): void {
    if (category === 'company') {
      this.companyDocuments.update((files) => files.filter((_, fileIndex) => fileIndex !== index));
    } else {
      this.supportingDocuments.update((files) => files.filter((_, fileIndex) => fileIndex !== index));
    }
    this.uploadError.set('');
  }

  formatFileSize(bytes: number): string {
    return bytes < 1024 * 1024
      ? `${Math.max(1, Math.round(bytes / 1024))} KB`
      : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  private extension(fileName: string): string {
    return fileName.slice(fileName.lastIndexOf('.')).toLowerCase();
  }

  private registrationError(error: HttpErrorResponse): string {
    const body = error.error as {
      detail?: string;
      errors?: Record<string, string[]>;
    } | null;
    const validationMessages = Object.values(body?.errors ?? {}).flat();
    return validationMessages[0]
      ?? body?.detail
      ?? 'Your registration could not be submitted. Review the details and try again.';
  }
}
