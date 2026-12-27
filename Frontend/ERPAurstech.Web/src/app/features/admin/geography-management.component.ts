import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { finalize } from 'rxjs';
import {
  CountryOption,
  DistrictOption,
  StateOption,
  SubDistrictOption,
} from '../../core/employee-crm.models';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { DeleteConfirmationDialogComponent } from '../../core/delete-confirmation-dialog.component';
import { NotificationService } from '../../core/notification.service';

type GeographyKind = 'country' | 'state' | 'district' | 'sub-district';
type GeographyOption = CountryOption | StateOption | DistrictOption | SubDistrictOption;

@Component({
  selector: 'app-geography-management',
  standalone: true,
  imports: [
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    SearchableDropdownModule,
    MatSnackBarModule,
    MatTabsModule,
    ReactiveFormsModule,
  ],
  templateUrl: './geography-management.component.html',
  styleUrl: './geography-management.component.scss',
})
export class GeographyManagementComponent implements OnInit {
  private readonly crm = inject(EmployeeCrmService);
  private readonly notifications = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly formBuilder = inject(FormBuilder).nonNullable;
  private countriesRequest = 0;
  private statesRequest = 0;
  private districtsRequest = 0;
  private subDistrictsRequest = 0;

  readonly selectedTab = signal(0);
  readonly countries = signal<CountryOption[]>([]);
  readonly states = signal<StateOption[]>([]);
  readonly districts = signal<DistrictOption[]>([]);
  readonly subDistricts = signal<SubDistrictOption[]>([]);
  readonly selectedCountryId = signal('');
  readonly selectedStateId = signal('');
  readonly selectedDistrictId = signal('');
  readonly loadingCountries = signal(false);
  readonly loadingStates = signal(false);
  readonly loadingDistricts = signal(false);
  readonly loadingSubDistricts = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly editorOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly form = this.formBuilder.group({
    name: ['', [Validators.required, Validators.maxLength(100)]],
  });
  readonly activeKind = computed<GeographyKind>(() => {
    switch (this.selectedTab()) {
      case 1:
        return 'state';
      case 2:
        return 'district';
      case 3:
        return 'sub-district';
      default:
        return 'country';
    }
  });
  readonly activeLabel = computed(() => {
    switch (this.activeKind()) {
      case 'state':
        return 'States';
      case 'district':
        return 'Districts';
      case 'sub-district':
        return 'Sub-Districts';
      default:
        return 'Countries';
    }
  });
  readonly activeSingular = computed(() => {
    switch (this.activeKind()) {
      case 'state':
        return 'State';
      case 'district':
        return 'District';
      case 'sub-district':
        return 'Sub-District';
      default:
        return 'Country';
    }
  });
  readonly activeItems = computed<GeographyOption[]>(() => {
    switch (this.activeKind()) {
      case 'state':
        return this.states();
      case 'district':
        return this.districts();
      case 'sub-district':
        return this.subDistricts();
      default:
        return this.countries();
    }
  });
  readonly activeLoading = computed(() => {
    switch (this.activeKind()) {
      case 'state':
        return this.loadingStates();
      case 'district':
        return this.loadingDistricts();
      case 'sub-district':
        return this.loadingSubDistricts();
      default:
        return this.loadingCountries();
    }
  });
  readonly selectedCountryName = computed(
    () => this.countries().find((country) => country.id === this.selectedCountryId())?.name ?? '',
  );
  readonly selectedStateName = computed(
    () => this.states().find((state) => state.id === this.selectedStateId())?.name ?? '',
  );
  readonly selectedDistrictName = computed(
    () => this.districts().find((district) => district.id === this.selectedDistrictId())?.name ?? '',
  );

  ngOnInit(): void {
    this.loadCountries();
  }

  selectTab(index: number): void {
    if (index < 0 || index > 3 || index === this.selectedTab()) {
      return;
    }
    this.selectedTab.set(index);
    this.cancelEditor();
    this.error.set('');
    if (index === 1 && this.selectedCountryId()) {
      this.loadStates(this.selectedCountryId());
    } else if (index === 2 && this.selectedStateId()) {
      this.loadDistricts(this.selectedStateId());
    } else if (index === 3 && this.selectedDistrictId()) {
      this.loadSubDistricts(this.selectedDistrictId());
    }
  }

  selectCountry(countryId: string): void {
    this.cancelEditor();
    this.selectedCountryId.set(countryId);
    this.selectedStateId.set('');
    this.selectedDistrictId.set('');
    this.states.set([]);
    this.districts.set([]);
    this.subDistricts.set([]);
    this.error.set('');
    if (countryId) {
      this.loadStates(countryId);
    }
  }

  selectState(stateId: string): void {
    this.cancelEditor();
    this.selectedStateId.set(stateId);
    this.selectedDistrictId.set('');
    this.districts.set([]);
    this.subDistricts.set([]);
    this.error.set('');
    if (stateId) {
      this.loadDistricts(stateId);
    }
  }

  selectDistrict(districtId: string): void {
    this.cancelEditor();
    this.selectedDistrictId.set(districtId);
    this.subDistricts.set([]);
    this.error.set('');
    if (districtId) {
      this.loadSubDistricts(districtId);
    }
  }

  canCreate(): boolean {
    return this.activeKind() === 'country' ||
      (this.activeKind() === 'state' && !!this.selectedCountryId()) ||
      (this.activeKind() === 'district' && !!this.selectedStateId()) ||
      (this.activeKind() === 'sub-district' && !!this.selectedDistrictId());
  }

  startCreate(): void {
    if (!this.canCreate()) {
      return;
    }
    this.editingId.set(null);
    this.form.reset({ name: '' });
    this.editorOpen.set(true);
  }

  startEdit(item: GeographyOption): void {
    this.editingId.set(item.id);
    this.form.reset({ name: item.name });
    this.editorOpen.set(true);
  }

  cancelEditor(): void {
    this.editorOpen.set(false);
    this.editingId.set(null);
    this.form.reset({ name: '' });
  }

  save(): void {
    this.error.set('');
    const name = this.form.controls.name.value.trim();
    if (this.form.invalid || !name || name.length > 100 || this.saving() || !this.canCreate()) {
      this.form.markAllAsTouched();
      if (!name) {
        this.form.controls.name.setErrors({ required: true });
      } else if (name.length > 100) {
        this.form.controls.name.setErrors({ maxlength: true });
      }
      return;
    }

    const kind = this.activeKind();
    const editingId = this.editingId();
    const request = this.mutationRequest(kind, editingId, name);
    if (!request) {
      this.error.set(
        kind === 'state'
          ? 'Select a country first.'
          : kind === 'district'
            ? 'Select a state first.'
            : 'Select a district first.',
      );
      return;
    }

    this.saving.set(true);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          this.notifications.success(
            `${this.activeSingular()} ${editingId ? 'updated' : 'added'} successfully.`,
            3000,
          );
          this.cancelEditor();
          this.reloadActiveList();
        },
        error: (error: HttpErrorResponse) => this.error.set(this.mutationError(error)),
      });
  }

  confirmDelete(item: GeographyOption): void {
    this.editorOpen.set(false);
    const label = this.activeSingular();
    this.dialog.open(DeleteConfirmationDialogComponent, {
      width: 'min(440px, calc(100vw - 32px))',
      maxWidth: 'calc(100vw - 32px)',
      autoFocus: false,
      panelClass: 'app-delete-confirmation-panel',
      data: {
        title: `Delete ${label}?`,
        question: `Are you sure you want to delete this ${label.toLowerCase()}?`,
        recordName: item.name,
        impact: 'will be removed from Geography Catalog.',
      },
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      if (confirmed === true) this.deleteOption(item);
    });
  }

  private deleteOption(item: GeographyOption): void {
    this.error.set('');
    this.saving.set(true);
    this.deleteRequest(this.activeKind(), item.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          this.notifications.success(`${this.activeSingular()} deleted successfully.`, 3000);
          this.reloadActiveList();
        },
        error: (error: HttpErrorResponse) => {
          const message = this.mutationError(error);
          this.error.set(message);
          this.notifications.error(message);
        },
      });
  }

  private mutationRequest(kind: GeographyKind, id: string | null, name: string) {
    switch (kind) {
      case 'sub-district':
        return id
          ? this.crm.updateSubDistrict(id, name)
          : this.selectedDistrictId()
            ? this.crm.createSubDistrict(this.selectedDistrictId(), name)
            : null;
      case 'state':
        return id
          ? this.crm.updateState(id, name)
          : this.selectedCountryId()
            ? this.crm.createState(this.selectedCountryId(), name)
            : null;
      case 'district':
        return id
          ? this.crm.updateDistrict(id, name)
          : this.selectedStateId()
            ? this.crm.createDistrict(this.selectedStateId(), name)
            : null;
      default:
        return id ? this.crm.updateCountry(id, name) : this.crm.createCountry(name);
    }
  }

  private deleteRequest(kind: GeographyKind, id: string) {
    switch (kind) {
      case 'sub-district':
        return this.crm.deleteSubDistrict(id);
      case 'state':
        return this.crm.deleteState(id);
      case 'district':
        return this.crm.deleteDistrict(id);
      default:
        return this.crm.deleteCountry(id);
    }
  }

  private reloadActiveList(): void {
    switch (this.activeKind()) {
      case 'sub-district':
        if (this.selectedDistrictId()) {
          this.loadSubDistricts(this.selectedDistrictId());
        }
        break;
      case 'state':
        if (this.selectedCountryId()) {
          this.loadStates(this.selectedCountryId());
        }
        break;
      case 'district':
        if (this.selectedStateId()) {
          this.loadDistricts(this.selectedStateId());
        }
        break;
      default:
        this.loadCountries();
    }
  }

  private loadCountries(): void {
    const request = ++this.countriesRequest;
    this.loadingCountries.set(true);
    this.crm
      .getCountries()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (request === this.countriesRequest) {
            this.loadingCountries.set(false);
          }
        }),
      )
      .subscribe({
        next: (countries) => {
          if (request !== this.countriesRequest) {
            return;
          }
          this.countries.set(countries);
          const currentCountry = countries.some(
            (country) => country.id === this.selectedCountryId(),
          )
            ? this.selectedCountryId()
            : (countries[0]?.id ?? '');
          this.selectCountry(currentCountry);
        },
        error: () => {
          if (request === this.countriesRequest) {
            this.error.set('Countries could not be loaded. Try again.');
          }
        },
      });
  }

  private loadStates(countryId: string): void {
    const request = ++this.statesRequest;
    this.loadingStates.set(true);
    this.crm
      .getStates(countryId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (request === this.statesRequest) {
            this.loadingStates.set(false);
          }
        }),
      )
      .subscribe({
        next: (states) => {
          if (request !== this.statesRequest || countryId !== this.selectedCountryId()) {
            return;
          }
          this.states.set(states);
          const currentState = states.some((state) => state.id === this.selectedStateId())
            ? this.selectedStateId()
            : (states[0]?.id ?? '');
          this.selectState(currentState);
        },
        error: () => {
          if (request === this.statesRequest) {
            this.error.set('States could not be loaded. Try again.');
          }
        },
      });
  }

  private loadDistricts(stateId: string): void {
    const request = ++this.districtsRequest;
    this.loadingDistricts.set(true);
    this.crm
      .getDistricts(stateId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (request === this.districtsRequest) {
            this.loadingDistricts.set(false);
          }
        }),
      )
      .subscribe({
        next: (districts) => {
          if (request === this.districtsRequest && stateId === this.selectedStateId()) {
            this.districts.set(districts);
            const currentDistrict = districts.some(
              (district) => district.id === this.selectedDistrictId(),
            )
              ? this.selectedDistrictId()
              : (districts[0]?.id ?? '');
            this.selectDistrict(currentDistrict);
          }
        },
        error: () => {
          if (request === this.districtsRequest) {
            this.error.set('Districts could not be loaded. Try again.');
          }
        },
      });
  }

  private loadSubDistricts(districtId: string): void {
    const request = ++this.subDistrictsRequest;
    this.loadingSubDistricts.set(true);
    this.crm
      .getSubDistricts(districtId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (request === this.subDistrictsRequest) {
            this.loadingSubDistricts.set(false);
          }
        }),
      )
      .subscribe({
        next: (subDistricts) => {
          if (request === this.subDistrictsRequest && districtId === this.selectedDistrictId()) {
            this.subDistricts.set(subDistricts);
          }
        },
        error: () => {
          if (request === this.subDistrictsRequest) {
            this.error.set('Sub-Districts could not be loaded. Try again.');
          }
        },
      });
  }

  private mutationError(error: HttpErrorResponse): string {
    const body = error.error as { detail?: unknown; title?: unknown } | null;
    if (typeof body?.detail === 'string' && body.detail) {
      return body.detail;
    }
    if (typeof body?.title === 'string' && body.title) {
      return body.title;
    }
    if (error.status === 403) {
      return 'Only administrators can change location catalog options.';
    }
    return 'The location could not be saved. Check the name and parent location, then try again.';
  }
}
