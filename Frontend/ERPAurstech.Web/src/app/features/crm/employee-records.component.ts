import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { catchError, debounceTime, distinctUntilChanged, finalize, firstValueFrom, map, of, Subject, switchMap } from 'rxjs';
import { EmployeeDirectoryResult, EmployeeSummary } from '../../core/employee-crm.models';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { DeleteConfirmationDialogComponent } from '../../core/delete-confirmation-dialog.component';
import { NotificationService } from '../../core/notification.service';
import { EmployeeViewDialogComponent } from './employee-view-dialog.component';
import type { EmployeeViewDialogAction, EmployeeViewDialogData } from './employee-view-dialog.component';

type EmployeeSearchResponse =
  | { result: EmployeeDirectoryResult; error: false }
  | { result: null; error: true };

@Component({
  selector: 'app-employee-records',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatDialogModule, MatIconModule],
  templateUrl: './employee-records.component.html',
  styleUrl: './employee-records.component.scss',
})
export class EmployeeRecordsComponent implements OnInit {
  private readonly crm = inject(EmployeeCrmService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly requests = new Subject<{ search: string; employmentStatus: string; page: number }>();
  private readonly searchChanges = new Subject<string>();
  private readonly pageSize = 10;

  readonly employees = signal<EmployeeSummary[]>([]);
  readonly search = signal('');
  readonly employmentStatus = signal('');
  readonly page = signal(1);
  readonly totalCount = signal(0);
  readonly loading = signal(false);
  readonly loadError = signal(false);
  readonly exporting = signal(false);
  readonly actionError = signal('');
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.totalCount() / this.pageSize)));
  readonly firstRecord = computed(() => this.totalCount() === 0 ? 0 : (this.page() - 1) * this.pageSize + 1);
  readonly lastRecord = computed(() => Math.min(this.page() * this.pageSize, this.totalCount()));

  ngOnInit(): void {
    this.requests.pipe(
      switchMap(({ search, employmentStatus, page }) => {
        this.loading.set(true);
        this.loadError.set(false);
        return this.crm.searchEmployees(search, employmentStatus, page, this.pageSize).pipe(
          map((result): EmployeeSearchResponse => ({ result, error: false })),
          catchError(() => of<EmployeeSearchResponse>({ result: null, error: true })),
          finalize(() => this.loading.set(false)),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(({ result, error }) => {
      this.loadError.set(error);
      this.employees.set(result?.items ?? []);
      this.totalCount.set(result?.totalCount ?? 0);
    });

    this.searchChanges.pipe(
      debounceTime(250),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.page.set(1);
      this.requestEmployees();
    });

    this.requestEmployees();
  }

  onSearchInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.search.set(input.value);
    this.searchChanges.next(input.value);
  }

  onEmploymentStatusChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.employmentStatus.set(select.value);
    this.page.set(1);
    this.requestEmployees();
  }

  changePage(page: number): void {
    if (page < 1 || page > this.pageCount() || page === this.page()) {
      return;
    }

    this.page.set(page);
    this.requestEmployees();
  }

  reload(): void {
    this.requestEmployees();
  }

  protected openEmployeeCreate(): void {
    void this.router.navigate(['/crm/employees/new']);
  }

  employeeName(employee: EmployeeSummary): string {
    return [employee.firstName, employee.lastName].filter(Boolean).join(' ') || employee.fullName;
  }

  openEmployeeView(employee: EmployeeSummary): void {
    const dialogRef = this.dialog.open<
      EmployeeViewDialogComponent,
      EmployeeViewDialogData,
      EmployeeViewDialogAction
    >(EmployeeViewDialogComponent, {
      width: 'min(820px, calc(100vw - 32px))',
      maxWidth: '100vw',
      autoFocus: false,
      panelClass: 'app-details-dialog-panel',
      data: { employeeId: employee.id },
    });
    dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(action => {
      if (action === 'edit') {
        this.editEmployee(employee);
      } else if (action === 'delete') {
        this.deleteEmployee(employee);
      }
    });
  }

  editEmployee(employee: EmployeeSummary): void {
    void this.router.navigate(['/crm/employees', employee.id]);
  }

  deleteEmployee(employee: EmployeeSummary): void {
    const ref = this.dialog.open(DeleteConfirmationDialogComponent, {
      width: 'min(420px, calc(100vw - 32px))',
      maxWidth: '100vw',
      autoFocus: false,
      panelClass: 'app-delete-confirmation-panel',
      data: {
        title: 'Delete Employee?',
        question: 'Are you sure you want to delete this employee?',
        recordName: this.employeeName(employee),
        impact: 'will be removed from Employee Management. Related records will be preserved.',
      },
    });
    ref.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      if (confirmed === true) this.confirmDelete(employee);
    });
  }

  async downloadExcel(): Promise<void> {
    if (this.exporting()) return;
    this.exporting.set(true);
    this.actionError.set('');
    try {
      const records = await firstValueFrom(
        this.crm.exportEmployees(this.search(), this.employmentStatus()),
      );
      const XLSX = await import('xlsx');
      const rows = records.map(record => ({
        'Employee ID': record.employeeId,
        'Employee Code': record.employeeCode,
        'First Name': record.firstName,
        'Last Name': record.lastName,
        'Email ID': record.email,
        'Mobile Number': record.mobileNumber,
        'Date of Birth': this.excelDate(record.dateOfBirth),
        Gender: record.gender || '',
        Position: record.position || '',
        Department: record.department || '',
        Designation: record.designation || '',
        Qualification: record.qualification || '',
        'Joining Date': this.excelDate(record.joiningDate),
        'Employee Status': record.employmentStatus,
        'Registration Status': record.registrationStatus,
        'Total Experience (Years)': record.totalExperienceYears ?? '',
        City: record.cityLocation || '',
        'Employee Source': record.employeeSource || '',
        'Permanent Address': record.permanentAddress || '',
        'Present Address': record.presentAddress || '',
      }));
      const worksheet = XLSX.utils.json_to_sheet(rows);
      worksheet['!cols'] = [
        { wch: 38 }, { wch: 18 }, { wch: 20 }, { wch: 20 }, { wch: 30 },
        { wch: 20 }, { wch: 16 }, { wch: 14 }, { wch: 22 }, { wch: 22 },
        { wch: 22 }, { wch: 22 }, { wch: 16 }, { wch: 20 }, { wch: 22 },
        { wch: 20 }, { wch: 20 }, { wch: 22 }, { wch: 42 }, { wch: 42 },
      ];
      for (let rowIndex = 1; rowIndex <= records.length; rowIndex += 1) {
        for (const columnIndex of [6, 12]) {
          const cell = worksheet[XLSX.utils.encode_cell({ r: rowIndex, c: columnIndex })];
          if (cell && typeof cell.v === 'number') {
            cell.t = 'n';
            cell.z = 'yyyy-mm-dd';
          }
        }
      }
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Employees');
      const today = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(workbook, `employees_${today}.xlsx`, { compression: true });
      this.notifications.success(`${records.length} employee record${records.length === 1 ? '' : 's'} exported.`);
    } catch {
      this.actionError.set('Employee records could not be exported.');
      this.notifications.error('Employee records could not be exported.');
    } finally {
      this.exporting.set(false);
    }
  }

  statusClass(status: string): string {
    return `record-status record-status-${status.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  }

  private confirmDelete(employee: EmployeeSummary): void {
    this.actionError.set('');
    this.crm.deleteEmployee(employee.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.notifications.success('Employee deleted. Related records have been preserved.');
        const remainingCount = Math.max(0, this.totalCount() - 1);
        const lastAvailablePage = Math.max(1, Math.ceil(remainingCount / this.pageSize));
        if (this.page() > lastAvailablePage) this.page.set(lastAvailablePage);
        this.requestEmployees();
      },
      error: () => {
        this.actionError.set('Employee could not be deleted.');
        this.notifications.error('Employee could not be deleted.');
      },
    });
  }

  private excelDate(value: string | null): number | string {
    if (!value) return '';
    const parts = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (!parts) return value;
    const year = Number(parts[1]);
    const month = Number(parts[2]);
    const day = Number(parts[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
      return value;
    }
    return (date.getTime() - Date.UTC(1899, 11, 30)) / 86_400_000;
  }

  private requestEmployees(): void {
    this.requests.next({
      search: this.search(),
      employmentStatus: this.employmentStatus(),
      page: this.page(),
    });
  }
}
