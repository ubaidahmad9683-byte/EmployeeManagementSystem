import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of } from 'rxjs';
import { ApproversService } from '../../core/approvers.service';
import { NotificationService } from '../../core/notification.service';
import { ApproverManagementComponent } from './approver-management.component';

describe('ApproverManagementComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ApproverManagementComponent],
      providers: [
        {
          provide: ApproversService,
          useValue: {
            getApprovers: () => of([]),
            getEligibleEmployees: () => of([]),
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
      employeeCode: 'EM-1',
      employeeName: 'Not Registered Employee',
      hasLinkedAccount: false,
      hasActiveAccount: false,
    }]);

    expect(component.reviewerAccessStatus(approver)).toBe('Not Registered');

    component.setAccountFilter('not-registered');
    expect(component.filteredApprovers()).toEqual([approver]);

    component.setAccountFilter('registration-pending');
    expect(component.filteredApprovers()).toEqual([]);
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
});
