import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { NEVER, of } from 'rxjs';
import { AdminClientsService } from '../../core/admin-clients.service';
import { NotificationService } from '../../core/notification.service';
import { PermissionsService } from '../../core/permissions.service';
import { ManpowerManagementComponent } from './manpower-management.component';

describe('ManpowerManagementComponent', () => {
  let http: HttpTestingController;
  const dialogRef = { afterClosed: () => NEVER, close: vi.fn() };
  const dialog = {
    open: vi.fn((_template: unknown, _config: unknown) => dialogRef),
  };

  beforeEach(async () => {
    dialog.open.mockClear();
    dialogRef.close.mockClear();
    await TestBed.configureTestingModule({
      imports: [ManpowerManagementComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MatDialog, useValue: dialog },
        { provide: AdminClientsService, useValue: { search: vi.fn(() => of([])) } },
        {
          provide: PermissionsService,
          useValue: {
            load: vi.fn(() => of([])),
            loaded: () => true,
            allows: () => true,
          },
        },
        { provide: NotificationService, useValue: { success: vi.fn() } },
      ],
    });
    TestBed.overrideProvider(MatDialog, { useValue: dialog });
    await TestBed.compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  it('opens the add-requirement form in a modal dialog', () => {
    const fixture = TestBed.createComponent(ManpowerManagementComponent);
    fixture.detectChanges();

    http.expectOne(request => request.url === '/api/v1/admin/manpower/overview').flush({
      weekStart: '2026-12-07',
      weekEnd: '2026-12-13',
      totalRequirements: 0,
      newRequirements: 0,
      pendingApprovals: 0,
      approvedRequirements: 0,
      totalRequired: 0,
      totalAllocated: 0,
      totalJoined: 0,
      totalEmployees: 0,
      availableEmployees: 0,
      deployedEmployees: 0,
      manpowerShortage: 0,
      partiallyFulfilled: 0,
      fullyFulfilled: 0,
      pendingJoining: 0,
      allocationWeeks: [],
      requirements: [],
      assignments: [],
    });
    http.expectOne(request => request.url === '/api/v1/admin/manpower/availability').flush({
      weekStart: '2026-12-07',
      rangeEnd: '2026-12-13',
      page: 1,
      pageSize: 50,
      totalCount: 0,
      items: [],
    });
    fixture.detectChanges();

    const addButton = fixture.nativeElement.querySelector(
      '.requirement-actions .primary-button',
    ) as HTMLButtonElement;
    expect(fixture.nativeElement.querySelector('.page-heading')).toBeNull();
    addButton.click();

    expect(dialog.open).toHaveBeenCalledOnce();
    expect(dialog.open.mock.calls[0]?.[1]).toMatchObject({
      ariaLabelledBy: 'manpower-requirement-dialog-title',
      width: 'min(960px, 94vw)',
      maxWidth: '94vw',
    });
    expect(dialog.open.mock.calls[0]?.[1]).not.toHaveProperty('height');
    expect(dialog.open.mock.calls[0]?.[1]).not.toHaveProperty('maxHeight');
    expect(fixture.nativeElement.querySelector('form.editor-card')).toBeNull();
  });

  it('saves edits through the selected manpower requirement API', () => {
    const component = TestBed.createComponent(ManpowerManagementComponent).componentInstance;
    http.expectOne(request => request.url === '/api/v1/admin/manpower/overview').flush({
      weekStart: '2026-12-07',
      weekEnd: '2026-12-13',
      totalRequirements: 1,
      newRequirements: 0,
      pendingApprovals: 0,
      approvedRequirements: 1,
      totalRequired: 4,
      totalAllocated: 2,
      totalJoined: 1,
      totalEmployees: 0,
      availableEmployees: 0,
      deployedEmployees: 0,
      manpowerShortage: 2,
      partiallyFulfilled: 0,
      fullyFulfilled: 0,
      pendingJoining: 0,
      allocationWeeks: [],
      requirements: [],
      assignments: [],
    });
    http.expectOne(request => request.url === '/api/v1/admin/manpower/availability').flush({
      weekStart: '2026-12-07',
      rangeEnd: '2026-12-13',
      page: 1,
      pageSize: 50,
      totalCount: 0,
      items: [],
    });

    const requirement = {
      id: 'requirement-1',
      clientId: 'client-1',
      clientName: 'Example Client',
      jobRole: 'Security Officer',
      requiredCount: 4,
      requiredExperienceYears: 1,
      workLocation: 'Bengaluru',
      status: 'Approved',
      submittedAt: '2026-12-01',
      allocatedCount: 2,
      joinedCount: 1,
    };
    component.editRequirement(requirement);
    component.saveRequirementEdit(requirement);

    const update = http.expectOne('/api/v1/admin/manpower/requirement-1/details');
    expect(update.request.method).toBe('PUT');
    expect(update.request.body).toMatchObject({
      clientId: 'client-1',
      jobRole: 'Security Officer',
      requiredCount: 4,
      requiredExperienceYears: 1,
      workLocation: 'Bengaluru',
    });
    update.flush({});
    http.expectOne(request => request.url === '/api/v1/admin/manpower/overview').flush({
      weekStart: '2026-12-07',
      weekEnd: '2026-12-13',
      totalRequirements: 0,
      newRequirements: 0,
      pendingApprovals: 0,
      approvedRequirements: 0,
      totalRequired: 0,
      totalAllocated: 0,
      totalJoined: 0,
      totalEmployees: 0,
      availableEmployees: 0,
      deployedEmployees: 0,
      manpowerShortage: 0,
      partiallyFulfilled: 0,
      fullyFulfilled: 0,
      pendingJoining: 0,
      allocationWeeks: [],
      requirements: [],
      assignments: [],
    });
    http.expectOne(request => request.url === '/api/v1/admin/manpower/availability').flush({
      weekStart: '2026-12-07',
      rangeEnd: '2026-12-13',
      page: 1,
      pageSize: 50,
      totalCount: 0,
      items: [],
    });
  });
});
