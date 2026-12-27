import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, TemplateRef, ViewChild, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { forkJoin } from 'rxjs';
import { Approver, ApproverEmployee } from '../../core/approvers.models';
import { ApproversService } from '../../core/approvers.service';
import { DeleteConfirmationDialogComponent } from '../../core/delete-confirmation-dialog.component';
import { NotificationService } from '../../core/notification.service';

type ApproverAccountFilter = 'all' | 'active' | 'registration-pending' | 'not-registered';
type DepartmentFilter = 'all' | 'unassigned' | string;
type ApproverSortColumn = 'employeeCode' | 'approverName';

@Component({
  selector: 'app-approver-management',
  standalone: true,
  imports: [
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    SearchableDropdownModule,
    MatSortModule,
    MatTableModule,
  ],
  templateUrl: './approver-management.component.html',
  styleUrl: './approver-management.component.scss',
})
export class ApproverManagementComponent implements OnInit {
  @ViewChild('approverDetails') private approverDetails!: TemplateRef<unknown>;

  private readonly approversService = inject(ApproversService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);

  readonly approvers = signal<Approver[]>([]);
  readonly employees = signal<ApproverEmployee[]>([]);
  readonly activeEmployees = signal<ApproverEmployee[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly selectedApprover = signal<Approver | null>(null);
  readonly editingApproverId = signal<string | null>(null);
  readonly editEmployeeId = signal('');
  readonly pendingLinkId = signal<string | null>(null);
  readonly search = signal('');
  readonly approverFilter = signal('all');
  readonly accountFilter = signal<ApproverAccountFilter>('all');
  readonly departmentFilter = signal<DepartmentFilter>('all');
  readonly departments = computed(() =>
    [...new Set(
      this.approvers()
        .map(approver => approver.departmentName?.trim())
        .filter((department): department is string => !!department),
    )].sort((left, right) => left.localeCompare(right)),
  );
  readonly pageIndex = signal(0);
  readonly pageSize = signal(10);
  readonly sort = signal<{ active: ApproverSortColumn; direction: 'asc' | 'desc' }>({
    active: 'employeeCode',
    direction: 'asc',
  });
  protected readonly displayedColumns = ['employeeCode', 'approverName', 'department', 'reviewerAccess', 'actions'];
  protected detailsRef: MatDialogRef<unknown> | null = null;
  readonly filteredApprovers = computed(() => {
    const term = this.search().trim().toLowerCase();
    const approverFilter = this.approverFilter();
    const accountFilter = this.accountFilter();
    const departmentFilter = this.departmentFilter();
    const activeAccounts = new Map(
      this.employees().map(employee => [employee.employeeCode, employee.hasActiveAccount]),
    );
    const linkedAccounts = new Map(
      this.employees().map(employee => [employee.employeeCode, employee.hasLinkedAccount]),
    );

    return this.approvers().filter(approver => {
      const matchesSearch = !term ||
        approver.employeeCode.toLowerCase().includes(term) ||
        approver.approverName.toLowerCase().includes(term) ||
        (approver.departmentName?.toLowerCase().includes(term) ?? false);
      const matchesApprover = approverFilter === 'all' || approver.approverId === approverFilter;
      const matchesDepartment = departmentFilter === 'all' ||
        (departmentFilter === 'unassigned' && !approver.departmentName) ||
        (departmentFilter !== 'unassigned' && approver.departmentName === departmentFilter);
      const hasActiveAccount = activeAccounts.get(approver.employeeCode) ?? false;
      const hasLinkedAccount = linkedAccounts.get(approver.employeeCode) ?? false;
      const matchesAccountFilter = accountFilter === 'all' ||
        (accountFilter === 'active' && hasActiveAccount) ||
        (accountFilter === 'registration-pending' && hasLinkedAccount && !hasActiveAccount) ||
        (accountFilter === 'not-registered' && !hasLinkedAccount && !hasActiveAccount);
      return matchesSearch && matchesApprover && matchesDepartment && matchesAccountFilter;
    });
  });
  readonly sortedApprovers = computed(() => {
    const { active, direction } = this.sort();
    const sortFactor = direction === 'desc' ? -1 : 1;
    return [...this.filteredApprovers()].sort((left, right) => {
      const leftValue = String(left[active] ?? '');
      const rightValue = String(right[active] ?? '');
      return leftValue.localeCompare(rightValue, undefined, { numeric: true, sensitivity: 'base' }) * sortFactor;
    });
  });
  readonly pagedApprovers = computed(() => {
    const start = this.pageIndex() * this.pageSize();
    return this.sortedApprovers().slice(start, start + this.pageSize());
  });
  readonly approverPageCount = computed(() =>
    Math.max(1, Math.ceil(this.filteredApprovers().length / this.pageSize())),
  );
  readonly approverRangeLabel = computed(() => {
    const totalCount = this.filteredApprovers().length;
    if (totalCount === 0) return 'Showing 0 of 0 results';
    const firstItem = this.pageIndex() * this.pageSize() + 1;
    const lastItem = Math.min(firstItem + this.pageSize() - 1, totalCount);
    return `Showing ${firstItem}–${lastItem} of ${totalCount} results`;
  });
  readonly availableEmployees = computed(() => {
    const assignedEmployeeIds = new Set(this.approvers().map(approver => approver.approverId));
    return this.activeEmployees().filter(employee => !assignedEmployeeIds.has(employee.employeeId));
  });

  ngOnInit(): void {
    this.load();
  }

  startCreate(): void {
    this.error.set('');
    this.pendingLinkId.set(null);
    this.openEditor();
  }

  viewDetails(approver: Approver): void {
    this.error.set('');
    this.pendingLinkId.set(null);
    this.editingApproverId.set(null);
    this.selectedApprover.set(approver);
    this.detailsRef = this.dialog.open(this.approverDetails, {
      ariaLabelledBy: 'approver-details-title',
      width: '520px',
      maxWidth: '95vw',
      maxHeight: 'calc(100vh - 48px)',
      panelClass: 'app-details-dialog-panel',
    });
    const detailsRef = this.detailsRef;
    detailsRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.detailsRef === detailsRef) {
        this.detailsRef = null;
        this.selectedApprover.set(null);
        this.editingApproverId.set(null);
        this.pendingLinkId.set(null);
      }
    });
  }

  beginInlineEdit(approver: Approver): void {
    this.editingApproverId.set(approver.approverId);
    this.editEmployeeId.set(approver.approverId);
    this.error.set('');
  }

  cancelInlineEdit(): void {
    this.editingApproverId.set(null);
    this.error.set('');
  }

  editEmployees(approver: Approver): ApproverEmployee[] {
    const currentEmployee = this.activeEmployees().find(
      employee => employee.employeeId === approver.approverId,
    );
    const available = this.availableEmployees();
    return currentEmployee &&
        !available.some(employee => employee.employeeId === currentEmployee.employeeId)
      ? [...available, currentEmployee]
      : available;
  }

  selectedEditEmployee(approver: Approver): ApproverEmployee | undefined {
    return this.editEmployees(approver).find(
      employee => employee.employeeId === this.editEmployeeId(),
    );
  }

  saveInlineEdit(approver: Approver): void {
    const employeeId = this.editEmployeeId();
    const employee = this.selectedEditEmployee(approver);
    if (!employee) {
      this.error.set('Choose an active employee.');
      return;
    }
    this.save(approver, employeeId);
  }

  startLinkAccount(approver: Approver): void {
    this.pendingLinkId.set(approver.approverId);
  }

  updateSearch(event: Event): void {
    this.updateSearchValue((event.target as HTMLInputElement).value);
  }

  updateSearchValue(value: string): void {
    this.search.set(value);
    this.pageIndex.set(0);
  }

  setApproverFilter(approverId: string): void {
    this.approverFilter.set(approverId);
    this.pageIndex.set(0);
  }

  setAccountFilter(filter: ApproverAccountFilter): void {
    this.accountFilter.set(filter);
    this.pageIndex.set(0);
  }

  setDepartmentFilter(filter: DepartmentFilter): void {
    this.departmentFilter.set(filter);
    this.pageIndex.set(0);
  }

  sortChanged(sort: Sort): void {
    if (
      (sort.active !== 'employeeCode' && sort.active !== 'approverName') ||
      (sort.direction !== 'asc' && sort.direction !== 'desc')
    ) {
      return;
    }

    this.sort.set({ active: sort.active, direction: sort.direction });
    this.pageIndex.set(0);
  }

  onApproverPageSizeChange(event: Event): void {
    const pageSize = Number((event.target as HTMLSelectElement).value);
    if (![10, 25, 50].includes(pageSize)) return;
    this.pageSize.set(pageSize);
    this.pageIndex.set(0);
  }

  previousApproverPage(): void {
    if (this.pageIndex() === 0) return;
    this.pageIndex.update(index => index - 1);
  }

  nextApproverPage(): void {
    if (this.pageIndex() + 1 >= this.approverPageCount()) return;
    this.pageIndex.update(index => index + 1);
  }

  hasActiveAccount(approver: Approver): boolean {
    return this.employees().find(
      employee => employee.employeeCode === approver.employeeCode,
    )?.hasActiveAccount ?? false;
  }

  hasLinkedAccount(approver: Approver): boolean {
    return this.employees().find(
      employee => employee.employeeCode === approver.employeeCode,
    )?.hasLinkedAccount ?? false;
  }

  reviewerAccessStatus(approver: Approver): 'Active' | 'Registration Pending' | 'Not Registered' {
    if (this.hasActiveAccount(approver)) return 'Active';
    if (this.hasLinkedAccount(approver)) return 'Registration Pending';
    return 'Not Registered';
  }

  private openEditor(): void {
    const ref = this.dialog.open(ApproverDialogComponent, {
      width: '520px',
      maxWidth: '95vw',
      maxHeight: 'calc(100vh - 48px)',
      panelClass: 'app-details-dialog-panel',
      data: {
        employees: this.availableEmployees(),
        employeeId: '',
        isEditing: false,
      },
    });
    ref.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(
      (employeeId: string | undefined) => {
        if (employeeId) {
          this.save(undefined, employeeId);
        }
      },
    );
  }

  private save(approver: Approver | undefined, employeeId: string): void {
    if (this.saving()) return;

    this.error.set('');
    const request = approver
      ? this.approversService.updateApprover(approver.approverId, employeeId)
      : this.approversService.createApprover(employeeId);
    this.saving.set(true);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: updatedApprover => {
        this.saving.set(false);
        if (approver && this.selectedApprover()?.approverId === approver.approverId) {
          this.selectedApprover.set(updatedApprover);
          this.editingApproverId.set(null);
        }
        const selectedEmployee = this.employees().find(
          employee => employee.employeeId === employeeId,
        );
        if (selectedEmployee && !selectedEmployee.hasActiveAccount) {
          const nextStep = selectedEmployee.hasLinkedAccount
            ? 'Approve the employee registration or activate the linked account to grant Reviewer access.'
            : "Open this approver's View details to link a matching Employee login; access activates when that account is active.";
          this.notifications.success(
            `Approver ${approver ? 'updated' : 'added'} successfully. Reviewer access is pending. ${nextStep}`,
            8000,
          );
        } else {
          this.notifications.success(`Approver ${approver ? 'updated' : 'added'} successfully.`, 3000);
        }
        this.load();
      },
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        this.error.set(this.mutationError(error));
      },
    });
  }

  deleteApprover(approver: Approver): void {
    if (this.saving()) return;

    this.dialog.open(DeleteConfirmationDialogComponent, {
      width: 'min(440px, calc(100vw - 32px))',
      maxWidth: 'calc(100vw - 32px)',
      autoFocus: false,
      panelClass: 'app-delete-confirmation-panel',
      data: {
        title: 'Delete Approver?',
        question: 'Are you sure you want to delete this approver?',
        recordName: approver.approverName,
        impact: 'will be removed from Approver Management.',
      },
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      if (confirmed === true) this.performDeleteApprover(approver);
    });
  }

  private performDeleteApprover(approver: Approver): void {
    if (this.saving()) return;

    this.error.set('');
    this.saving.set(true);
    this.approversService.deleteApprover(approver.approverId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.notifications.success('Approver deleted successfully.', 3000);
          if (this.selectedApprover()?.approverId === approver.approverId) {
            this.detailsRef?.close();
            this.selectedApprover.set(null);
          }
          this.load();
        },
        error: (error: HttpErrorResponse) => {
          this.saving.set(false);
          const message = this.mutationError(error);
          this.error.set(message);
          this.notifications.error(message);
        },
      });
  }

  linkEmployeeAccount(approver: Approver): void {
    if (this.saving()) return;

    this.error.set('');
    this.saving.set(true);
    this.approversService.linkMatchingEmployeeAccount(approver.approverId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: result => {
          this.saving.set(false);
          this.pendingLinkId.set(null);
          if (result.hasActiveAccount) {
            this.notifications.success('Employee login linked. Reviewer access is active.', 5000);
          } else {
            this.notifications.warning(
              'Employee login linked. Approve or activate the employee account to grant Reviewer access.',
              7000,
            );
          }
          this.load();
        },
        error: (error: HttpErrorResponse) => {
          this.saving.set(false);
          this.pendingLinkId.set(null);
          this.error.set(this.accountLinkError(error));
        },
      });
  }

  private load(): void {
    this.error.set('');
    this.loading.set(true);
    forkJoin({
      approvers: this.approversService.getApprovers(),
      employees: this.approversService.getEmployeeAccounts(),
      activeEmployees: this.approversService.getActiveEmployees(),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => {
        this.approvers.set(result.approvers);
        this.employees.set(result.employees);
        this.activeEmployees.set(result.activeEmployees);
        this.pageIndex.set(0);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set('Approvers could not be loaded. Try again.');
      },
    });
  }

  private mutationError(error: HttpErrorResponse): string {
    if (error.status === 409) {
      return 'That employee is already configured as an approver.';
    }
    if (error.status === 400) {
      return 'Choose an active employee.';
    }
    if (error.status >= 500) {
      return 'Reviewer access could not be updated. Try again or contact an administrator.';
    }
    return 'The approver could not be saved. Refresh and try again.';
  }

  private accountLinkError(error: HttpErrorResponse): string {
    const body: unknown = error.error;
    if (typeof body === 'object' && body !== null) {
      const title = (body as Record<string, unknown>)['title'];
      const detail = (body as Record<string, unknown>)['detail'];
      if (typeof title === 'string' && title.trim() &&
          typeof detail === 'string' && detail.trim()) {
        return `${title.trim()}\n\n${detail.trim()}`;
      }
      if (typeof detail === 'string' && detail.trim()) return detail;
    }
    if (error.status >= 500) {
      return 'The employee login could not be linked. Try again or contact an administrator.';
    }
    return 'The employee login could not be linked. Verify the employee email and account status.';
  }
}

interface ApproverDialogData {
  employees: ApproverEmployee[];
  employeeId: string;
  isEditing: boolean;
}

@Component({
  selector: 'app-approver-dialog',
  standalone: true,
  imports: [
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    SearchableDropdownModule,
    ReactiveFormsModule,
  ],
  templateUrl: './approver-dialog.component.html',
  styleUrl: './approver-dialog.component.scss',
})
export class ApproverDialogComponent {
  protected readonly data = inject<ApproverDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<ApproverDialogComponent>);
  private readonly formBuilder = inject(FormBuilder).nonNullable;
  protected readonly form = this.formBuilder.group({
    employeeId: [{
      value: this.data.employeeId,
      disabled: !this.hasAvailableEmployees(),
    }, Validators.required],
  });

  protected hasAvailableEmployees(): boolean {
    return this.data.employees.length > 0;
  }

  protected selectedEmployee(): ApproverEmployee | undefined {
    return this.data.employees.find(
      employee => employee.employeeId === this.form.controls.employeeId.value,
    );
  }

  protected canSave(): boolean {
    return this.form.valid && !!this.selectedEmployee();
  }

  protected save(): void {
    if (!this.canSave()) {
      this.form.markAllAsTouched();
      return;
    }

    this.dialogRef.close(this.form.controls.employeeId.value);
  }
}
