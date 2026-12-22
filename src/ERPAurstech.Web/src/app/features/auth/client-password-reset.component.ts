import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { NotificationService } from '../../core/notification.service';

const clientPasswordPolicy =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,128}$/;

@Component({
  selector: 'app-client-password-reset',
  standalone: true,
  imports: [
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './client-password-reset.component.html',
  styleUrl: './client-password-reset.component.scss',
})
export class ClientPasswordResetComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly notifications = inject(NotificationService);
  private readonly formBuilder = inject(FormBuilder).nonNullable;

  protected readonly loading = signal(false);
  protected readonly step = signal<'identifier' | 'otp' | 'password'>('identifier');
  protected readonly flowId = signal<string | null>(null);
  protected readonly resetToken = signal<string | null>(null);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly statusMessage = signal(
    'For approved accounts, codes are sent to both registered channels. If no codes arrive, wait for the resend cooldown and try again.',
  );

  protected readonly identifierForm = this.formBuilder.group({
    identifier: ['', [Validators.required, Validators.maxLength(256)]],
  });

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

  protected startReset(): void {
    if (this.identifierForm.invalid || this.loading()) {
      this.identifierForm.markAllAsTouched();
      return;
    }

    this.errorMessage.set(null);
    this.loading.set(true);
    this.auth.startClientPasswordReset(this.identifierForm.controls.identifier.value.trim())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: response => {
          this.flowId.set(response.flowId);
          this.sendCodes(response.flowId);
        },
        error: () => this.errorMessage.set(
          'The password reset request could not be started. Please try again later.',
        ),
      });
  }

  protected verifyCodes(): void {
    const flowId = this.flowId();
    if (this.otpForm.invalid || !flowId || this.loading()) {
      this.otpForm.markAllAsTouched();
      return;
    }

    this.errorMessage.set(null);
    this.loading.set(true);
    this.auth.verifyClientPasswordResetOtp({
      flowId,
      ...this.otpForm.getRawValue(),
    }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: response => {
        if (response.verified && response.resetToken) {
          this.resetToken.set(response.resetToken);
          this.step.set('password');
        }
      },
      error: () => this.errorMessage.set(
        'The codes are invalid or expired. Check both codes and try again.',
      ),
    });
  }

  protected resendCodes(): void {
    const flowId = this.flowId();
    if (!flowId || this.loading()) {
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);
    this.auth.resendClientPasswordResetOtp(flowId)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: () => this.statusMessage.set(
          'If an approved client account matches and the resend cooldown has elapsed, new codes are sent.',
        ),
        error: () => this.errorMessage.set(
          'Codes could not be resent yet. Wait for the resend cooldown and try again.',
        ),
      });
  }

  protected resetPassword(): void {
    const flowId = this.flowId();
    const resetToken = this.resetToken();
    if (this.passwordForm.invalid || !flowId || !resetToken || this.loading()) {
      this.passwordForm.markAllAsTouched();
      return;
    }

    this.errorMessage.set(null);
    this.loading.set(true);
    this.auth.resetClientPassword({
      flowId,
      resetToken,
      newPassword: this.passwordForm.controls.newPassword.value,
      confirmNewPassword: this.passwordForm.controls.confirmNewPassword.value,
    }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: () => {
        this.notifications.success('Your password has been reset. Sign in with the new password.');
        void this.router.navigate(['/login'], { queryParams: { passwordReset: 'true' } });
      },
      error: () => this.errorMessage.set(
        'The password could not be reset. Verify both codes and try again.',
      ),
    });
  }

  private sendCodes(flowId: string): void {
    this.loading.set(true);
    this.auth.sendClientPasswordResetOtp(flowId)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: () => this.step.set('otp'),
        error: () => {
          this.step.set('otp');
          this.errorMessage.set(
            'If an approved client account matches, codes will be sent. Delivery may be unavailable; try again later.',
          );
        },
      });
  }
}
