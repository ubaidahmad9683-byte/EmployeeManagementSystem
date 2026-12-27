import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { ApproverEmployee } from '../../core/approvers.models';
import { ApproversService } from '../../core/approvers.service';
import { NotificationService } from '../../core/notification.service';
import { ApproverDialogComponent, ApproverManagementComponent } from './approver-management.component';

describe('ApproverManagementComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ApproverManagementComponent],
      providers: [
        {
          provide: ApproversService,
          useValue: {
            getApprovers: () => of([]),
            getActiveEmployees: () => of([]),
            getEmployeeAccounts: () => of([]),
          },
        },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    }).compileComponents();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('combines text search with approver-name filtering', () => {
    const component = TestBed.createComponent(ApproverManagementComponent).componentInstance;
    const sachin = {
      approverId: 'approver-1',
      employeeCode: 'EM-1',
      approverName: 'Sachin',
      departmentId: null,
      departmentName: null,
    };
    const demoEmployee = {
      approverId: 'approver-2',
      employeeCode: 'EM-2',
      approverName: 'Demo Employee',
      departmentId: null,
      departmentName: null,
    };
    component.approvers.set([sachin, demoEmployee]);

    component.updateSearchValue('demo');

    expect(component.filteredApprovers()).toEqual([demoEmployee]);
    expect(component.pageIndex()).toBe(0);

    component.updateSearchValue('EM');
    component.setApproverFilter('approver-1');
    expect(component.filteredApprovers()).toEqual([sachin]);
  });

  it('formats the unregistered employee account conflict with title and action guidance', () => {
    const component = TestBed.createComponent(ApproverManagementComponent).componentInstance;
    const error = new HttpErrorResponse({
      status: 409,
      error: {
        title: 'Employee Account Not Registered',
        detail:
          "No employee login account is associated with this employee's registered email address.\n\nPlease ask the employee to complete the account registration process first. Once registration is successful, the employee will be able to access the application.\n\nAction Required: Complete Employee Registration before attempting to log in.",
      },
    });

    const message = (
      component as unknown as {
        accountLinkError: (error: HttpErrorResponse) => string;
      }
    ).accountLinkError(error);

    expect(message).toContain('Employee Account Not Registered');
    expect(message).toContain('Action Required: Complete Employee Registration');
  });

  it('shows and filters distinct reviewer account statuses', () => {
    const component = TestBed.createComponent(ApproverManagementComponent).componentInstance;
    const approver = {
      approverId: 'approver-1',
      employeeCode: 'EM-1',
      approverName: 'Not Registered Employee',
      departmentId: null,
      departmentName: null,
    };
    component.approvers.set([approver]);
    component.employees.set([{
      employeeId: 'approver-1',
      employeeCode: 'EM-1',
      employeeName: 'Not Registered Employee',
      departmentId: null,
      departmentName: null,
      hasLinkedAccount: false,
      hasActiveAccount: false,
    }]);

    expect(component.reviewerAccessStatus(approver)).toBe('Not Registered');

    component.setAccountFilter('not-registered');
    expect(component.filteredApprovers()).toEqual([approver]);

    component.setAccountFilter('registration-pending');
    expect(component.filteredApprovers()).toEqual([]);
  });

  it('offers all active employees except those already assigned as approvers', () => {
    const component = TestBed.createComponent(ApproverManagementComponent).componentInstance;
    const assignedApprover = {
      approverId: 'approver-1',
      employeeCode: 'EM-1',
      approverName: 'Assigned Employee',
      departmentId: null,
      departmentName: null,
    };
    component.approvers.set([assignedApprover]);
    component.activeEmployees.set([
      {
        employeeId: 'approver-1',
        employeeCode: 'EM-1',
        employeeName: 'Assigned Employee',
        departmentId: 'department-1',
        departmentName: 'Operations',
        hasLinkedAccount: false,
        hasActiveAccount: false,
      },
      {
        employeeId: 'employee-staff',
        employeeCode: 'EM-STAFF',
        employeeName: 'Other Position',
        departmentId: null,
        departmentName: null,
        hasLinkedAccount: true,
        hasActiveAccount: true,
      },
      {
        employeeId: 'employee-no-position',
        employeeCode: 'EM-NONE',
        employeeName: 'No Position',
        departmentId: 'department-2',
        departmentName: 'Finance',
        hasLinkedAccount: false,
        hasActiveAccount: false,
      },
    ]);

    expect(component.availableEmployees().map(employee => employee.employeeCode))
      .toEqual(['EM-STAFF', 'EM-NONE']);
    expect(component.editEmployees(assignedApprover).map(employee => employee.employeeCode))
      .toEqual(['EM-STAFF', 'EM-NONE', 'EM-1']);
  });

  it('filters approvers by department and unassigned department', () => {
    const component = TestBed.createComponent(ApproverManagementComponent).componentInstance;
    const hrApprover = {
      approverId: 'approver-hr',
      employeeCode: 'EM-HR',
      approverName: 'HR Approver',
      departmentId: 'department-hr',
      departmentName: 'HR dept',
    };
    const unassignedApprover = {
      approverId: 'approver-none',
      employeeCode: 'EM-NONE',
      approverName: 'Unassigned Approver',
      departmentId: null,
      departmentName: null,
    };
    component.approvers.set([hrApprover, unassignedApprover]);

    component.setDepartmentFilter('HR dept');
    expect(component.filteredApprovers()).toEqual([hrApprover]);

    component.setDepartmentFilter('unassigned');
    expect(component.filteredApprovers()).toEqual([unassignedApprover]);
  });

  it('uses the Public Submissions pagination range and controls', () => {
    const component = TestBed.createComponent(ApproverManagementComponent).componentInstance;
    component.approvers.set(Array.from({ length: 11 }, (_, index) => ({
      approverId: `approver-${index}`,
      employeeCode: `EM-${index}`,
      approverName: `Employee ${index}`,
      departmentId: null,
      departmentName: null,
    })));

    expect(component.approverRangeLabel()).toBe('Showing 1–10 of 11 results');
    expect(component.approverPageCount()).toBe(2);

    component.nextApproverPage();
    expect(component.pageIndex()).toBe(1);
    expect(component.approverRangeLabel()).toBe('Showing 11–11 of 11 results');

    component.onApproverPageSizeChange({ target: { value: '25' } } as unknown as Event);
    expect(component.pageSize()).toBe(25);
    expect(component.pageIndex()).toBe(0);
    expect(component.approverRangeLabel()).toBe('Showing 1–11 of 11 results');
  });
});

describe('ApproverDialogComponent', () => {
  const employees: ApproverEmployee[] = [
    {
      employeeId: 'employee-1',
      employeeCode: 'EM-1',
      employeeName: 'First Employee',
      departmentId: 'department-1',
      departmentName: 'Operations',
      hasLinkedAccount: true,
      hasActiveAccount: true,
    },
    {
      employeeId: 'employee-2',
      employeeCode: 'EM-2',
      employeeName: 'Second Employee',
      departmentId: 'department-2',
      departmentName: 'Finance',
      hasLinkedAccount: true,
      hasActiveAccount: true,
    },
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ApproverDialogComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { employees, employeeId: 'employee-1', isEditing: true } },
        { provide: MatDialogRef, useValue: { close: vi.fn() } },
      ],
    }).compileComponents();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('updates the read-only Employee Name from the selected Employee ID', () => {
    const fixture = TestBed.createComponent(ApproverDialogComponent);
    const dialog = fixture.componentInstance as unknown as {
      form: FormGroup<{ employeeId: FormControl<string> }>;
    };
    fixture.detectChanges();

    const nameInput = fixture.nativeElement.querySelector('input[readonly]') as HTMLInputElement;
    expect(nameInput.readOnly).toBe(true);
    expect(nameInput.value).toBe('First Employee');

    dialog.form.controls.employeeId.setValue('employee-2');
    fixture.detectChanges();
    expect(nameInput.value).toBe('Second Employee');
    const departmentInput = fixture.nativeElement.querySelectorAll('input[readonly]')[1] as HTMLInputElement;
    expect(departmentInput.value).toBe('Finance');
  });
});
