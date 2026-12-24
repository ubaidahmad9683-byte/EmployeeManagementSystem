import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Output,
  ViewChild,
  signal,
} from '@angular/core';

export interface SearchableDropdownOption {
  readonly value: unknown;
  readonly label: string;
  readonly disabled?: boolean;
  readonly selected?: boolean;
}

@Component({
  selector: 'app-searchable-dropdown-panel',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './searchable-dropdown-panel.component.html',
  styleUrl: './searchable-dropdown-panel.component.scss',
})
export class SearchableDropdownPanelComponent implements AfterViewInit {
  @Input() options: readonly SearchableDropdownOption[] = [];
  @Input() ariaLabel = 'Search options';
  @Input() multiple = false;

  @Output() optionSelected = new EventEmitter<SearchableDropdownOption>();
  @Output() dismissed = new EventEmitter<void>();

  @ViewChild('searchInput') private searchInput!: ElementRef<HTMLInputElement>;

  readonly searchText = signal('');

  ngAfterViewInit(): void {
    queueMicrotask(() => this.searchInput.nativeElement.focus());
  }

  filteredOptions(): readonly SearchableDropdownOption[] {
    const query = this.searchText().trim().toLowerCase();
    return query
      ? this.options.filter(option => option.label.toLowerCase().includes(query))
      : this.options;
  }

  onSearchInput(event: Event): void {
    this.searchText.set((event.target as HTMLInputElement).value);
  }

  selectOption(option: SearchableDropdownOption): void {
    this.optionSelected.emit(option);
  }

  @HostListener('keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.dismissed.emit();
      return;
    }

    if (event.key === 'Enter' && event.target === this.searchInput.nativeElement) {
      const options = this.filteredOptions();
      if (options.length === 1 && !options[0].disabled) {
        event.preventDefault();
        this.selectOption(options[0]);
      }
    }
  }
}
