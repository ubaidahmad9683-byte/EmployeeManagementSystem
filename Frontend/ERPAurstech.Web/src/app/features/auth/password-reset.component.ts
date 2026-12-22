import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-password-reset',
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
  templateUrl: './password-reset.component.html',
  styleUrl: './password-reset.component.scss',
})
export class PasswordResetComponent {
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly email = this.route.snapshot.queryParamMap.get('email') ?? '';
  private readonly token = this.route.snapshot.queryParamMap.get('token') ?? '';

  protected readonly isCompleteLink = !!this.email && !!this.token;
  protected readonly isEmployeeSetup =
    this.route.snapshot.queryParamMap.get('mode') === 'employee-setup';
  protected readonly loading = signal(false);
  protected readonly requestSent = signal(false);
  protected readonly passwordChanged = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly requestForm = this.fb.group({
    email: [this.email, [Validators.required, Validators.email, Validators.maxLength(256)]],
  });

  protected readonly completeForm = this.fb.group({
    newPassword: ['', [Validators.required, Validators.minLength(12), Validators.maxLength(128)]],
    confirmPassword: ['', Validators.required],
  }, {
    validators: form => form.get('newPassword')?.value === form.get('confirmPassword')?.value
      ? null
      : { passwordMismatch: true },
  });

  protected requestReset(): void {
    if (this.requestForm.invalid || this.loading()) {
      this.requestForm.markAllAsTouched();
      return;
    }

    this.errorMessage.set(null);
    this.loading.set(true);
    this.auth.requestPasswordReset(this.requestForm.controls.email.value)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: () => this.requestSent.set(true),
        error: () => this.errorMessage.set(
          'Password reset is temporarily unavailable. Please contact support.',
        ),
      });
  }

  protected completeReset(): void {
    if (this.completeForm.invalid || this.loading()) {
      this.completeForm.markAllAsTouched();
      return;
    }

    this.errorMessage.set(null);
    this.loading.set(true);
    this.auth.completePasswordReset({
      email: this.email,
      token: this.token,
      newPassword: this.completeForm.controls.newPassword.value,
    }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: () => this.passwordChanged.set(true),
      error: () => this.errorMessage.set(
        'The reset link may be invalid or expired. Request a new link and try again.',
      ),
    });
  }
}
