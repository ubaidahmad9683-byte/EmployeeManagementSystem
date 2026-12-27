import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

export const employeeNameLengthValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const firstName = String(control.get('firstName')?.value ?? '').trim();
  const lastName = String(control.get('lastName')?.value ?? '').trim();
  return [firstName, lastName].filter(Boolean).join(' ').length > 160
    ? { employeeNameTooLong: true }
    : null;
};
