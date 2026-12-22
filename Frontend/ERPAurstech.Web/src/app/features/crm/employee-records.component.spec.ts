import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { EmployeeRecordsComponent } from './employee-records.component';

describe('EmployeeRecordsComponent', () => {
  it('navigates to the Add Employee page', async () => {
    const employee = {
      id: 'employee-1',
      employeeCode: 'EMP-001',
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
    };
    await TestBed.configureTestingModule({
      imports: [EmployeeRecordsComponent],
      providers: [
        { provide: EmployeeCrmService, useValue: crm },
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
    const addEmployeeButton = root.querySelector('.records-heading .add-employee-button') as HTMLButtonElement;
    expect(addEmployeeButton.textContent).toContain('Add Employee');
    addEmployeeButton.click();
    await fixture.whenStable();

    expect(navigate).toHaveBeenCalledWith(['/crm/employees/new']);
    expect(crm.searchEmployees).toHaveBeenCalledOnce();
  });
});
