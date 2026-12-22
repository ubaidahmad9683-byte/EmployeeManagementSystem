import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { finalize, switchMap } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { NotificationService } from '../../core/notification.service';

const clientPasswordPolicy =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,128}$/;

@Component({
  selector: 'app-client-password-setup',
  standalone: true,
  imports: [
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    ReactiveFormsModule,
  ],
  templateUrl: './client-password-setup.component.html',
  styleUrl: './client-password-setup.component.scss',
})
export class ClientPasswordSetupComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly notifications = inject(NotificationService);
  private readonly formBuilder = inject(FormBuilder).nonNullable;

  protected readonly loading = signal(false);
  protected readonly loadingOtp = signal(false);
  protected readonly otpVerified = signal(false);
  protected readonly flowId = signal<string | null>(null);
  protected readonly maskedEmail = signal('');
  protected readonly maskedMobile = signal('');
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly otpForm = this.formBuilder.group({
    emailOtp: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
    mobileOtp: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
  });

  protected readonly passwordForm = this.formBuilder.group({
    newPassword: ['', [
      Validators.required,
      Validators.minLength(12),
      Validators.maxLength(128),
      Validators.pattern(clientPasswordPolicy),
    ]],
    confirmNewPassword: ['', [Validators.required, Validators.minLength(12), Validators.maxLength(128)]],
  }, {
    validators: group =>
      group.get('newPassword')?.value === group.get('confirmNewPassword')?.value
        ? null
        : { passwordMismatch: true },
  });

  ngOnInit(): void {
    if (!this.auth.getPendingClientEmail()) {
      void this.router.navigate(['/login']);
      return;
    }

    this.sendCodes();
  }

  protected sendCodes(): void {
    if (this.loadingOtp()) {
      return;
    }

    this.errorMessage.set(null);
    this.loadingOtp.set(true);
    this.auth.sendClientSetupOtp()
      .pipe(finalize(() => this.loadingOtp.set(false)))
      .subscribe({
        next: response => {
          this.flowId.set(response.flowId);
          this.maskedEmail.set(response.maskedEmail ?? 'your registered email');
          this.maskedMobile.set(response.maskedMobile ?? 'your registered mobile');
          this.otpVerified.set(false);
        },
        error: () => this.errorMessage.set(
          'Codes could not be sent. If you requested them recently, wait for the resend cooldown; otherwise check the email and SMS configuration.',
        ),
      });
  }

  protected verifyCodes(): void {
    if (this.otpForm.invalid || !this.flowId() || this.loading()) {
      this.otpForm.markAllAsTouched();
      return;
    }

    this.errorMessage.set(null);
    this.loading.set(true);
    this.auth.verifyClientSetupOtp({
      flowId: this.flowId()!,
      ...this.otpForm.getRawValue(),
    }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: response => this.otpVerified.set(response.verified),
      error: () => this.errorMessage.set(
        'The codes are invalid or expired. Check both codes and try again.',
      ),
    });
  }

  protected setPassword(): void {
    if (this.passwordForm.invalid || !this.flowId() ||
        !this.otpVerified() || this.loading()) {
      this.passwordForm.markAllAsTouched();
      return;
    }

    const email = this.auth.getPendingClientEmail();
    if (!email) {
      this.auth.logout();
      void this.router.navigate(['/login']);
      return;
    }

    const password = this.passwordForm.controls.newPassword.value;
    this.errorMessage.set(null);
    this.loading.set(true);
    this.auth.setClientPassword({
      flowId: this.flowId()!,
      newPassword: password,
      confirmNewPassword: this.passwordForm.controls.confirmNewPassword.value,
    }).pipe(
      switchMap(() => this.auth.login({ email, password })),
      finalize(() => this.loading.set(false)),
    ).subscribe({
      next: response => {
        if (response.requiresPasswordSetup) {
          this.errorMessage.set('Password setup was not completed. Sign in again to retry.');
          return;
        }

        this.notifications.success('Your password is ready. Welcome to the Client Portal.');
        void this.router.navigate(['/dashboard']);
      },
      error: () => this.errorMessage.set(
        'Your password could not be updated or the new sign-in failed. Please sign in again.',
      ),
    });
  }
}
