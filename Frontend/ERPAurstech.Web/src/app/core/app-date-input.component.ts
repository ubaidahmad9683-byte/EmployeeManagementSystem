import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  forwardRef,
  Input,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ControlValueAccessor,
  FormControl,
  NG_VALIDATORS,
  NG_VALUE_ACCESSOR,
  ReactiveFormsModule,
  ValidationErrors,
  Validator,
} from '@angular/forms';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { APP_DATE_PICKER_FORMATS, parseDateOnly, serializeDateOnly } from './date-format';

@Component({
  selector: 'app-date-input',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatDatepickerModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    ReactiveFormsModule,
  ],
  providers: [
    ...provideNativeDateAdapter(APP_DATE_PICKER_FORMATS),
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => AppDateInputComponent),
      multi: true,
    },
    {
      provide: NG_VALIDATORS,
      useExisting: forwardRef(() => AppDateInputComponent),
      multi: true,
    },
  ],
  templateUrl: './app-date-input.component.html',
  styleUrl: './app-date-input.component.scss',
})
export class AppDateInputComponent implements ControlValueAccessor, Validator {
  @Input({ required: true }) label = '';
  @Input({ transform: booleanAttribute }) required = false;
  @Input({ transform: booleanAttribute }) labelAbove = false;
  @Input() subscriptSizing: 'fixed' | 'dynamic' = 'fixed';
  @Input({ transform: booleanAttribute }) includeTime = false;
  @Input() min: string | Date | null = null;
  @Input() max: string | Date | null = null;

  protected readonly dateControl = new FormControl<Date | null>(null);
  protected readonly timeControl = new FormControl('');

  private readonly destroyRef = inject(DestroyRef);
  private onChange: (value: string | null) => void = () => {};
  private onTouched: () => void = () => {};
  private onValidatorChange: () => void = () => {};

  constructor() {
    this.dateControl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.emitValue());
    this.timeControl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.emitValue());
    this.dateControl.statusChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.onValidatorChange());
    this.timeControl.statusChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.onValidatorChange());
  }

  protected get minDate(): Date | null {
    return this.min instanceof Date ? this.min : parseDateOnly(typeof this.min === 'string' ? this.min : '');
  }

  protected get maxDate(): Date | null {
    return this.max instanceof Date ? this.max : parseDateOnly(typeof this.max === 'string' ? this.max : '');
  }

  writeValue(value: string | null): void {
    const datePart = value?.slice(0, 10) ?? '';
    const timePart = value?.match(/T(\d{2}:\d{2})/)?.[1] ?? '';

    this.dateControl.setValue(parseDateOnly(datePart), { emitEvent: false });
    this.timeControl.setValue(timePart, { emitEvent: false });
  }

  registerOnChange(fn: (value: string | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  validate(): ValidationErrors | null {
    if (this.dateControl.invalid) {
      return this.dateControl.errors ?? { invalidDate: true };
    }

    return this.includeTime && this.timeControl.invalid
      ? this.timeControl.errors ?? { invalidTime: true }
      : null;
  }

  registerOnValidatorChange(fn: () => void): void {
    this.onValidatorChange = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    if (isDisabled) {
      this.dateControl.disable({ emitEvent: false });
      this.timeControl.disable({ emitEvent: false });
      return;
    }

    this.dateControl.enable({ emitEvent: false });
    this.timeControl.enable({ emitEvent: false });
  }

  protected markTouched(): void {
    this.dateControl.markAsTouched();
    this.timeControl.markAsTouched();
    this.onTouched();
  }

  private emitValue(): void {
    const date = this.dateControl.value;
    if (!date || Number.isNaN(date.getTime())) {
      this.onChange(null);
      return;
    }

    const datePart = serializeDateOnly(date);
    if (this.includeTime && !this.timeControl.value) {
      this.onChange(null);
      return;
    }

    this.onChange(this.includeTime
      ? `${datePart}T${this.timeControl.value}`
      : datePart);
  }
}
