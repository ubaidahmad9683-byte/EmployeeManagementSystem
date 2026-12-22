import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  HostListener,
  Input,
  forwardRef,
  inject,
  signal,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

@Component({
  selector: 'app-custom-search-dropdown',
  standalone: true,
  imports: [CommonModule],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => CustomSearchDropdownComponent),
      multi: true,
    },
  ],
  templateUrl: './custom-search-dropdown.component.html',
  styleUrl: './custom-search-dropdown.component.scss',
})
export class CustomSearchDropdownComponent implements ControlValueAccessor {
  private readonly elementRef = inject(ElementRef);

  @Input() label = '';
  @Input() placeholder = 'Select';
  @Input() required = false;
  @Input() showLabel = true;
  @Input() set options(value: readonly string[]) {
    this._options = value ?? [];
  }

  isOpen = false;
  disabled = false;
  value = '';
  readonly searchText = signal('');
  private _options: readonly string[] = [];

  private onChange: (value: string) => void = () => {};
  private onTouched: () => void = () => {};

  filteredOptions(): readonly string[] {
    const term = this.searchText().trim().toLowerCase();
    if (!term) {
      return this._options;
    }
    return this._options.filter(option => option.toLowerCase().includes(term));
  }

  toggleDropdown(): void {
    if (!this.disabled) {
      this.isOpen = !this.isOpen;
    }
  }

  openDropdown(event: Event): void {
    event.stopPropagation();
    if (!this.disabled) {
      this.isOpen = true;
    }
  }

  onSearchInput(event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    this.searchText.set(text);
    this.isOpen = true;
    if (!text) {
      this.onChange('');
    }
  }

  selectOption(option: string): void {
    this.value = option;
    this.searchText.set(option);
    this.isOpen = false;
    this.onChange(option);
    this.onTouched();
  }

  clearSelection(event: Event): void {
    event.stopPropagation();
    this.value = '';
    this.searchText.set('');
    this.isOpen = false;
    this.onChange('');
    this.onTouched();
  }

  writeValue(value: string | number | null): void {
    this.value = value === null || value === undefined ? '' : String(value);
    this.searchText.set(this.value);
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event): void {
    if (!this.elementRef.nativeElement.contains(event.target)) {
      this.isOpen = false;
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.isOpen = false;
  }
}
