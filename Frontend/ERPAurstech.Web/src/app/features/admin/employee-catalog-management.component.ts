import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { finalize } from 'rxjs';
import { EmployeeCatalogName, EmployeeCatalogOption } from '../../core/employee-crm.models';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { DeleteConfirmationDialogComponent } from '../../core/delete-confirmation-dialog.component';
import { NotificationService } from '../../core/notification.service';

interface EmployeeCatalogTab {
  key: EmployeeCatalogName;
  label: string;
  singular: string;
  maxLength: number;
}

@Component({
  selector: 'app-employee-catalog-management',
  standalone: true,
  imports: [
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSnackBarModule,
    MatTabsModule,
    ReactiveFormsModule,
  ],
  templateUrl: './employee-catalog-management.component.html',
  styleUrl: './employee-catalog-management.component.scss',
})
export class EmployeeCatalogManagementComponent implements OnInit {
  private readonly crm = inject(EmployeeCrmService);
  private readonly notifications = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly formBuilder = inject(FormBuilder).nonNullable;
  private loadSequence = 0;

  readonly catalogs: readonly EmployeeCatalogTab[] = [
    { key: 'designations', label: 'Designations', singular: 'Designation', maxLength: 160 },
    { key: 'departments', label: 'Departments', singular: 'Department', maxLength: 160 },
    { key: 'qualifications', label: 'Qualifications', singular: 'Qualification', maxLength: 160 },
    { key: 'companies', label: 'Companies', singular: 'Company', maxLength: 200 },
    { key: 'skills', label: 'Skills', singular: 'Skill', maxLength: 100 },
  ];
  readonly selectedIndex = signal(0);
  readonly selectedCatalog = computed(() => this.catalogs[this.selectedIndex()]);
  readonly items = signal<EmployeeCatalogOption[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly editorOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly form = this.formBuilder.group({
    name: ['', [Validators.required, Validators.maxLength(200)]],
  });

  ngOnInit(): void {
    this.loadOptions();
  }

  selectCatalog(index: number): void {
    if (index < 0 || index >= this.catalogs.length || index === this.selectedIndex()) {
      return;
    }

    this.selectedIndex.set(index);
    this.editorOpen.set(false);
    this.error.set('');
    this.loadOptions();
  }

  startCreate(): void {
    this.editingId.set(null);
    this.form.reset({ name: '' });
    this.editorOpen.set(true);
  }

  startEdit(item: EmployeeCatalogOption): void {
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
    const catalog = this.selectedCatalog();
    const name = this.form.controls.name.value.trim();
    if (this.form.invalid || !name || name.length > catalog.maxLength || this.saving()) {
      this.form.markAllAsTouched();
      if (!name) {
        this.form.controls.name.setErrors({ required: true });
      } else if (name.length > catalog.maxLength) {
        this.form.controls.name.setErrors({ maxlength: true });
      }
      return;
    }

    const editingId = this.editingId();
    const request = editingId
      ? this.crm.updateEmployeeCatalogOption(catalog.key, editingId, name)
      : this.crm.createEmployeeCatalogOption(catalog.key, name);

    this.saving.set(true);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          this.notifications.success(
            `${catalog.singular} ${editingId ? 'updated' : 'added'} successfully.`,
            3000,
          );
          this.cancelEditor();
          this.loadOptions();
        },
        error: (error: HttpErrorResponse) => {
          this.error.set(this.mutationError(error, catalog.singular));
        },
      });
  }

  confirmDelete(item: EmployeeCatalogOption): void {
    this.editorOpen.set(false);
    const catalog = this.selectedCatalog();
    this.dialog.open(DeleteConfirmationDialogComponent, {
      width: 'min(440px, calc(100vw - 32px))',
      maxWidth: 'calc(100vw - 32px)',
      autoFocus: false,
      panelClass: 'app-delete-confirmation-panel',
      data: {
        title: `Delete ${catalog.singular}?`,
        question: `Are you sure you want to delete this ${catalog.singular.toLowerCase()}?`,
        recordName: item.name,
        impact: 'will be removed from Employee Catalogs.',
      },
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      if (confirmed === true) this.deleteOption(item);
    });
  }

  private deleteOption(item: EmployeeCatalogOption): void {
    const catalog = this.selectedCatalog();
    this.error.set('');
    this.saving.set(true);
    this.crm
      .deleteEmployeeCatalogOption(catalog.key, item.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          this.notifications.success(`${catalog.singular} deleted successfully.`, 3000);
          this.loadOptions();
        },
        error: (error: HttpErrorResponse) => {
          const message = this.mutationError(error, catalog.singular);
          this.error.set(message);
          this.notifications.error(message);
        },
      });
  }

  private loadOptions(): void {
    const requestSequence = ++this.loadSequence;
    this.loading.set(true);
    this.error.set('');
    this.crm
      .getEmployeeCatalog(this.selectedCatalog().key)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (requestSequence === this.loadSequence) {
            this.loading.set(false);
          }
        }),
      )
      .subscribe({
        next: (items) => {
          if (requestSequence === this.loadSequence) {
            this.items.set(items);
          }
        },
        error: () => {
          if (requestSequence === this.loadSequence) {
            this.error.set('Catalog options could not be loaded. Try again.');
          }
        },
      });
  }

  private mutationError(error: HttpErrorResponse, catalogName: string): string {
    if (error.status === 409) {
      const body = error.error as { detail?: unknown } | null;
      if (typeof body?.detail === 'string' && body.detail) {
        return body.detail;
      }

      return `${catalogName} already exists.`;
    }

    if (error.status === 403) {
      return 'Only administrators can change employee catalog options.';
    }

    return `The ${catalogName.toLowerCase()} could not be saved. Try again.`;
  }
}
