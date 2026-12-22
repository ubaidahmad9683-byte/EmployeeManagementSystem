import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { EmployeeDirectoryComponent } from './employee-directory.component';

describe('EmployeeDirectoryComponent', () => {
  it('shows the employee overview without the directory section', async () => {
    const crm = {
      getDashboard: vi.fn(() => of({
        totalEmployees: 100,
        activeEmployees: 90,
        pendingRegistrations: 0,
        onLeaveEmployees: 0,
        newJoiners: 12,
        pendingDocuments: 8,
        incompleteProfiles: 5,
        deployedEmployees: 24,
        availableEmployees: 15,
        pendingJoining: 4,
        registrationSubmitted: 25,
        underHrReview: 8,
        documentVerification: 5,
        approvedRegistrations: 7,
        joiningCompleted: 5,
        analytics: {
          statusDistribution: [
            { label: 'Active', count: 90 },
            { label: 'Inactive', count: 5 },
            { label: 'Onboarding', count: 2 },
            { label: 'Terminated', count: 3 },
          ],
          monthlyJoiningTrend: [{ label: 'Dec 2026', count: 2 }],
          departmentDistribution: [{ label: 'Operations', count: 1 }],
          clientDeployment: [{ label: 'Client A', count: 1 }],
          locationDistribution: [{ label: 'Pune', count: 1 }],
          experienceDistribution: [{ label: 'Fresher', count: 1 }],
          skillAvailability: [{ label: 'Angular', count: 1 }],
          genderDistribution: [{ label: 'Unspecified', count: 1 }],
          employeeAttrition: [
            { label: 'Inactive', count: 0 },
            { label: 'Terminated', count: 0 },
          ],
        },
        actionCenter: {
          pendingActions: 12,
          employeeApproval: 3,
          documentVerification: 4,
          profileCompletion: 2,
          joiningFormalities: 2,
        },
      })),
    };

    await TestBed.configureTestingModule({
      imports: [EmployeeDirectoryComponent],
      providers: [{ provide: EmployeeCrmService, useValue: crm }],
    }).compileComponents();

    const fixture = TestBed.createComponent(EmployeeDirectoryComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('.overview-library-grid')).toBeNull();
    const priorityStages = root.querySelector('.lifecycle-priority');
    expect(priorityStages?.querySelectorAll('.lifecycle-step')).toHaveLength(4);
    expect(Array.from(priorityStages?.querySelectorAll('.lifecycle-stage') ?? []).map((stage) => stage.textContent))
      .toEqual(['1', '2', '3', '4']);
    const primaryMetrics = root.querySelector('.primary-summary-grid');
    expect(priorityStages?.parentElement?.nextElementSibling).toBe(primaryMetrics);
    expect(primaryMetrics?.querySelectorAll('.metric-card')).toHaveLength(4);
    expect(primaryMetrics?.querySelector('.metric-total mat-icon')?.textContent).toContain('badge');
    expect(primaryMetrics?.querySelector('.metric-active mat-icon')?.textContent).toContain('verified');
    expect(primaryMetrics?.querySelector('.metric-review mat-icon')?.textContent).toContain('pending_actions');
    expect(primaryMetrics?.querySelector('.metric-leave mat-icon')?.textContent).toContain('event_busy');
    expect(root.querySelector('.additional-summary-grid')).toBeNull();
    expect(root.querySelector('.directory-card')).toBeNull();
    expect(root.textContent).not.toContain('Employee directory');
    expect(root.textContent).not.toContain('Search employees');
    expect(root.textContent).not.toContain('New Joiners');
    expect(root.textContent).not.toContain('Joined this month');
    expect(root.textContent).not.toContain('Document Pending');
    expect(root.textContent).not.toContain('Incomplete Profiles');
    expect(root.textContent).not.toContain('Deployed Employees');
    expect(root.textContent).not.toContain('Available Employees');
    expect(root.textContent).not.toContain('Pending Joining');
    expect(root.textContent).not.toContain('Joining Completed');
    expect(root.querySelector('#lifecycle-title')).toBeNull();
    expect(root.querySelector('.lifecycle-section')?.getAttribute('aria-label'))
      .toBe('Employee Lifecycle Overview');
    expect(Array.from(root.querySelectorAll('.lifecycle-step strong')).map((count) => count.textContent))
      .toEqual(['25', '8', '5', '7']);
    expect(root.textContent).toContain('Employee Analytics');
    expect(root.textContent).toContain('Employee Status Distribution');
    expect(root.textContent).toContain('Monthly Employee Joining Trend');
    expect(root.querySelector('.donut-chart')).toBeTruthy();
    expect(root.querySelectorAll('.vertical-bar-column')).toHaveLength(1);
    expect(root.textContent).not.toContain('Department-wise Employees');
    expect(root.textContent).not.toContain('Client-wise Deployment');
    expect(root.textContent).not.toContain('Location-wise Employees');
    expect(root.textContent).not.toContain('Experience Distribution');
    expect(root.textContent).not.toContain('Skill Availability');
    expect(root.textContent).not.toContain('Gender Distribution');
    expect(root.textContent).toContain('Employee Attrition');
    expect(root.querySelectorAll('.pie-chart')).toHaveLength(1);
    expect(root.querySelector('.attrition-card')).toBeTruthy();
    expect(root.querySelector('.pie-empty-label')?.textContent).toBe('No attrition recorded');
    expect(root.querySelector('.attrition-summary-chart')).toBeTruthy();
    expect(root.querySelector('.attrition-summary-main strong')?.textContent).toBe('0');
    expect(root.querySelector('.attrition-summary-rate strong')?.textContent).toBe('0%');
    expect(fixture.componentInstance.donutGradient([
      { label: 'Inactive', count: 0 },
      { label: 'Terminated', count: 0 },
    ])).toBe('conic-gradient(#4f83ee 0% 50%, #24a879 50% 100%)');
    expect(fixture.componentInstance.attritionRate([
      { label: 'Inactive', count: 5 },
      { label: 'Terminated', count: 3 },
    ])).toBe('8%');
    expect(root.querySelector('.action-center')).toBeNull();
    expect(root.textContent).not.toContain('Pending HR Actions');
    expect(crm.getDashboard).toHaveBeenCalledOnce();
  });
});
