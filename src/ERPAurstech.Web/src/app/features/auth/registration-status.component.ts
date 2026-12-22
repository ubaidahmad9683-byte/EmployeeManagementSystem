import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { ClientRegistrationStatusResponse } from '../../core/auth.models';
import { AppDatePipe } from '../../core/app-date.pipe';
import { formatAppDate } from '../../core/date-format';

@Component({
  selector: 'app-registration-status',
  imports: [
    AppDatePipe,
    DecimalPipe,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './registration-status.component.html',
  styleUrl: './auth-form.scss',
})
export class RegistrationStatusComponent implements OnInit {
  private readonly formBuilder = inject(FormBuilder).nonNullable;
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);

  readonly loading = signal(false);
  readonly error = signal('');
  readonly status = signal<ClientRegistrationStatusResponse | null>(null);
  readonly companyDocuments = signal<readonly File[]>([]);
  readonly supportingDocuments = signal<readonly File[]>([]);
  readonly form = this.formBuilder.group({
    clientCode: ['', [Validators.required, Validators.maxLength(32)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
  });
  readonly correctionForm = this.formBuilder.group({
    contactPersonName: ['', [Validators.required, Validators.maxLength(160)]],
    mobileNumber: ['', [Validators.required, Validators.maxLength(32)]],
    companyAddress: ['', [Validators.required, Validators.maxLength(500)]],
    password: ['', Validators.required],
  });

  ngOnInit(): void {
    const clientCode = this.route.snapshot.queryParamMap.get('clientCode') ?? '';
    const email = this.route.snapshot.queryParamMap.get('email') ?? '';
    if (clientCode || email) {
      this.form.patchValue({ clientCode, email });
      if (clientCode && email) {
        this.search();
      }
    }
  }

  search(): void {
    this.error.set('');
    if (this.form.invalid || this.loading()) {
      this.form.markAllAsTouched();
      return;
    }

    const { clientCode, email } = this.form.getRawValue();
    this.loading.set(true);
    this.status.set(null);
    this.auth
      .getClientRegistrationStatus(clientCode.trim(), email.trim())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (result) => this.status.set(result),
        error: (error: HttpErrorResponse) => {
          this.error.set(error.status === 404
            ? 'We could not find a registration matching that client code and email.'
            : 'Registration status could not be loaded. Check your connection and try again.');
        },
      });
  }

  setCompanyFiles(event: Event): void {
    this.companyDocuments.set(Array.from((event.target as HTMLInputElement).files ?? []));
  }

  setSupportingFiles(event: Event): void {
    this.supportingDocuments.set(Array.from((event.target as HTMLInputElement).files ?? []));
  }

  resubmit(registration: ClientRegistrationStatusResponse): void {
    this.error.set('');
    if (this.correctionForm.invalid || this.loading()) {
      this.correctionForm.markAllAsTouched();
      return;
    }

    const values = this.correctionForm.getRawValue();
    this.loading.set(true);
    this.auth.resubmitClientApplication(
      registration.clientCode,
      this.form.controls.email.value.trim(),
      values.password,
      {
        contactPersonName: values.contactPersonName,
        mobileNumber: values.mobileNumber,
        companyAddress: values.companyAddress,
      },
      this.companyDocuments(),
      this.supportingDocuments(),
    ).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: () => {
        this.companyDocuments.set([]);
        this.supportingDocuments.set([]);
        this.correctionForm.controls.password.reset();
        this.loading.set(false);
        this.search();
      },
      error: (error: HttpErrorResponse) => {
        this.error.set(error.status === 409
          ? 'This application is no longer waiting for corrections. Refresh the status to see its current state.'
          : error.status === 400
            ? error.error?.detail || 'Check your corrections and documents, then try again.'
            : 'Could not resubmit the application. Check the credentials and try again.');
      },
    });
  }

  statusClass(status: string): string {
    return `status-pill registration-status-${status.toLowerCase().replace(/\s+/g, '-')}`;
  }

  reviewLabel(status: string): string {
    switch (status) {
      case 'Draft':
        return 'Not submitted';
      case 'Submitted':
        return 'Awaiting review';
      case 'Under Review':
        return 'In review';
      case 'Clarification Required':
      case 'Documents Pending':
        return 'Corrections required';
      case 'Resubmitted':
        return 'Resubmitted for review';
      case 'Pending Assignment':
        return 'Waiting for reviewer';
      case 'Approved':
      case 'Rejected':
      case 'Suspended':
      case 'Inactive':
        return status;
      default:
        return 'Unknown';
    }
  }

  reviewDetail(status: string, updatedAt: string | null): string {
    if (status === 'Draft') {
      return 'Resume your draft to complete the application.';
    }
    if (status === 'Submitted') {
      return 'Your application is waiting for an administrator.';
    }
    return updatedAt ? `Last updated ${formatAppDate(updatedAt, 'dateTime')}` : 'Your application is being reviewed.';
  }
}
