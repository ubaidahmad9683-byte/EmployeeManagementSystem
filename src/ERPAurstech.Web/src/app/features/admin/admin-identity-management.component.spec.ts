import { FormGroupDirective } from '@angular/forms';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { By } from '@angular/platform-browser';
import { AdminUserDialogComponent } from './admin-identity-management.component';

describe('AdminUserDialogComponent', () => {
  it('requires matching passwords when creating a user', async () => {
    await TestBed.configureTestingModule({
      imports: [AdminUserDialogComponent],
      providers: [
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            user: null,
            roles: [{
              id: 'admin-role',
              name: 'Admin',
              isBuiltIn: true,
              assignedUserCount: 0,
              permissionCount: 0,
            }],
          },
        },
        { provide: MatDialogRef, useValue: { close: vi.fn() } },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(AdminUserDialogComponent);
    fixture.detectChanges();

    const form = fixture.debugElement
      .query(By.directive(FormGroupDirective))
      .injector.get(FormGroupDirective).form;

    form.controls['password'].setValue('StrongPassword!2026');
    form.controls['confirmPassword'].setValue('DifferentPassword!2026');
    form.controls['confirmPassword'].markAsTouched();
    fixture.detectChanges();
    expect(form.hasError('passwordMismatch')).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Passwords do not match.');

    form.controls['confirmPassword'].setValue('StrongPassword!2026');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Passwords do not match.');
  });
});
