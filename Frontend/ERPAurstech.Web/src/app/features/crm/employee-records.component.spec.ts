import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';
import { DeleteConfirmationDialogComponent } from '../../core/delete-confirmation-dialog.component';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { NotificationService } from '../../core/notification.service';
import { EmployeeRecordsComponent } from './employee-records.component';
import { EmployeeViewDialogComponent } from './employee-view-dialog.component';

describe('EmployeeRecordsComponent', () => {
  it('supports Edit and Delete actions from the employee details dialog', async () => {
    const employee = {
      id: 'employee-1',
      employeeCode: 'EMP-001',
      firstName: 'Alex',
      lastName: 'Employee',
      fullName: 'Alex Employee',
      email: 'alex@example.com',
      mobileNumber: '5550100',
      employmentStatus: 'Active',
      registrationStatus: 'Approved',
      joiningDate: '2026-01-15',
      createdAt: '2026-01-01T10:00:00Z',
      createdByUserId: 'user-1',
      version: 'v1',
    };
    const crm = {
      searchEmployees: vi.fn(() => of({
        items: [employee],
        totalCount: 1,
        page: 1,
        pageSize: 10,
      })),
      deleteEmployee: vi.fn(() => of(undefined)),
    };
    let viewAction: 'edit' | 'delete' = 'edit';
    const openDialog = vi.fn((component: unknown) => ({
      afterClosed: () => of(component === EmployeeViewDialogComponent ? viewAction : true),
    }));
    const notifications = { success: vi.fn(), error: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [EmployeeRecordsComponent],
      providers: [
        { provide: EmployeeCrmService, useValue: crm },
        { provide: MatDialog, useValue: { open: openDialog } },
        { provide: NotificationService, useValue: notifications },
        provideRouter([]),
      ],
    }).compileComponents();

    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(EmployeeRecordsComponent);
    fixture.detectChanges();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    (root.querySelector('[aria-label="View Alex Employee"]') as HTMLButtonElement).click();
    expect(navigate).toHaveBeenCalledWith(['/crm/employees', 'employee-1']);

    viewAction = 'delete';
    (root.querySelector('[aria-label="View Alex Employee"]') as HTMLButtonElement).click();
    expect(openDialog).toHaveBeenCalledWith(DeleteConfirmationDialogComponent, expect.objectContaining({
      data: expect.objectContaining({ recordName: 'Alex Employee' }),
    }));
    expect(crm.deleteEmployee).toHaveBeenCalledWith('employee-1');
    expect(notifications.success).toHaveBeenCalledWith('Employee deleted. Related records have been preserved.');
  });

  it('navigates to the Add Employee page', async () => {
    const employee = {
      id: 'employee-1',
      employeeCode: 'EMP-001',
      firstName: 'Alex',
      lastName: 'Employee',
      fullName: 'Alex Employee',
      email: 'alex@example.com',
      mobileNumber: '5550100',
      employmentStatus: 'Active',
      registrationStatus: 'Approved',
      joiningDate: '2026-01-15',
      createdAt: '2026-01-01T10:00:00Z',
      createdByUserId: 'user-1',
      version: 'v1',
    };
    const crm = {
      searchEmployees: vi.fn(() => of({
        items: [employee],
        totalCount: 1,
        page: 1,
        pageSize: 10,
      })),
      deleteEmployee: vi.fn(() => of(undefined)),
    };
    const dialogRef = { afterClosed: () => of(true) };
    const openDialog = vi.fn(() => dialogRef);
    const notifications = { success: vi.fn(), error: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [EmployeeRecordsComponent],
      providers: [
        { provide: EmployeeCrmService, useValue: crm },
        { provide: MatDialog, useValue: { open: openDialog } },
        { provide: NotificationService, useValue: notifications },
        provideRouter([]),
      ],
    }).compileComponents();

    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(EmployeeRecordsComponent);
    fixture.detectChanges();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Alex Employee');
    expect(root.textContent).toContain('EMP-001');
    expect(root.textContent).toContain('alex@example.com');
    expect(root.querySelector('.record-status-active')?.textContent).toBe('Active');
    expect(root.querySelector('.record-status-approved')?.textContent).toBe('Approved');
    expect(root.querySelector('tbody a')).toBeNull();
    expect(root.querySelector('.employee-record-name')?.textContent).toContain('Alex Employee');
    expect(Array.from(root.querySelectorAll('thead th'), header => header.textContent?.trim())).toEqual([
      'Employee Name',
      'Employee ID',
      'Email',
      'Mobile',
      'Employment',
      'Registration',
      'Actions',
    ]);
    const employeeCells = root.querySelectorAll('tbody tr:first-child td');
    expect(employeeCells[0].textContent).toContain('Alex Employee');
    expect(employeeCells[1].textContent).toContain('EMP-001');
    expect(employeeCells[2].textContent).toContain('alex@example.com');
    expect(employeeCells[3].textContent).toContain('5550100');

    const statusFilter = root.querySelector('[aria-label="Filter employees by status"]') as HTMLSelectElement;
    expect(statusFilter.value).toBe('');
    statusFilter.value = 'Inactive';
    statusFilter.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(crm.searchEmployees).toHaveBeenLastCalledWith('', 'Inactive', 1, 10);

    (root.querySelector('[aria-label="View Alex Employee"]') as HTMLButtonElement).click();
    expect(openDialog).toHaveBeenCalledWith(EmployeeViewDialogComponent, expect.objectContaining({
      data: { employeeId: 'employee-1' },
    }));
    expect(root.querySelector('.record-action-edit')).toBeNull();
    expect(root.querySelector('.record-action-delete')).toBeNull();

    const addEmployeeButton = root.querySelector('.records-heading .add-employee-button') as HTMLButtonElement;
    expect(addEmployeeButton.textContent).toContain('Add Employee');
    addEmployeeButton.click();
    await fixture.whenStable();

    expect(navigate).toHaveBeenCalledWith(['/crm/employees/new']);
    expect(crm.searchEmployees).toHaveBeenCalled();
  });
});
