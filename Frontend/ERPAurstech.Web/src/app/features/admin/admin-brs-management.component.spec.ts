import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { NEVER, of } from 'rxjs';
import { NotificationService } from '../../core/notification.service';
import { PermissionsService } from '../../core/permissions.service';
import { AdminBrsManagementComponent } from './admin-brs-management.component';

describe('AdminBrsManagementComponent', () => {
  const routeData = { moduleKey: 'safety-slip-management' };
  const dialogRef = { afterClosed: () => of(undefined), close: vi.fn() };
  const dialog = { open: vi.fn(() => dialogRef) };
  const safetySlipRows = Array.from({ length: 30 }, (_, index) => {
    const hasDocuments = index % 2 === 0;
    const status = index % 2 === 0 ? 'Pending' : 'Active';
    const approvalStatus = status === 'Active' ? 'Approved' : 'Pending';
    return {
      id: `slip-${index + 1}`,
      projectSiteId: 'site-id',
      projectSiteName: 'North Site',
      clientId: 'client-id',
      clientName: 'Example Client',
      employeeId: 'employee-id',
      employeeCode: 'EMP-001',
      employeeName: 'Example Employee',
      designationName: 'Technician',
      employeeDepartmentName: 'Operations',
      supervisorEmployeeId: 'supervisor-id',
      departmentId: 'department-id',
      departmentName: 'Operations',
      safetyType: 'General Safety Permit',
      priority: 'Medium',
      workLocation: 'North Site',
      supervisorName: 'Supervisor',
      workerCount: 1,
      workDescription: 'Routine inspection',
      workCategory: 'General',
      workStartDate: '2026-12-24',
      workEndDate: '2026-12-24',
      workStartTime: '09:00',
      workEndTime: '10:00',
      potentialHazards: [],
      riskLevel: 'Low',
      safetyPrecautions: 'Use required protective equipment.',
      ppeChecklist: {},
      ppeInspectionRemarks: null,
      safetyChecklist: {},
      safetyOfficerName: 'Safety Officer',
      safetyOfficerEmployeeId: 'officer-id',
      managerName: 'Manager',
      managerEmployeeId: 'manager-id',
      approvalDate: null,
      approvedByName: null,
      approvalRemarks: null,
      rejectionReason: null,
      validUntil: '2026-12-24',
      remarks: null,
      attachmentId: hasDocuments ? 'attachment-id' : null,
      documentAvailable: hasDocuments,
      documents: hasDocuments
        ? [{
          id: `document-${index + 1}`,
          documentType: 'Risk Assessment Document',
          originalFileName: 'assessment.pdf',
          mediaType: 'application/pdf',
          scanStatus: 'Clean',
        }]
        : [],
      slipNumber: `SS-2026-${String(index + 1).padStart(4, '0')}`,
      slipDate: '2026-12-24',
      documentDate: '2026-12-24',
      approvalStatus,
      status,
      createdAt: '2026-12-24T09:00:00.000Z',
      submittedBy: 'admin@example.test',
    };
  });
  const http = {
    get: vi.fn((url: string) =>
      url === '/api/v1/admin/safety-slips' ? of(safetySlipRows) : NEVER),
  };

  beforeEach(async () => {
    routeData.moduleKey = 'safety-slip-management';
    http.get.mockClear();
    dialog.open.mockClear();
    dialogRef.close.mockClear();
    await TestBed.configureTestingModule({
      imports: [AdminBrsManagementComponent],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({})),
            snapshot: { data: routeData },
          },
        },
        { provide: HttpClient, useValue: http },
        { provide: MatDialog, useValue: dialog },
        {
          provide: PermissionsService,
          useValue: {
            load: vi.fn(() => of([])),
            loaded: () => true,
            allows: () => true,
          },
        },
        { provide: NotificationService, useValue: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } },
      ],
    });
    await TestBed.compileComponents();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('opens the safety slip form with the permit and approval sections', () => {
    const fixture = TestBed.createComponent(AdminBrsManagementComponent);
    fixture.detectChanges();

    const createButton = fixture.nativeElement.querySelector(
      '.safety-create-actions button[mat-flat-button]',
    ) as HTMLButtonElement;
    createButton.click();
    fixture.detectChanges();

    expect(dialog.open).toHaveBeenCalledOnce();
    expect(dialog.open.mock.calls[0]?.[1]).toEqual(expect.objectContaining({
      ariaLabelledBy: 'safety-editor-title',
      panelClass: 'safety-editor-dialog',
    }));
  });

  it('consolidates safety slips into one searchable, filterable, paginated table', () => {
    const fixture = TestBed.createComponent(AdminBrsManagementComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[aria-label="Safety slip sections"]')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.safety-records tbody tr:not(.detail-row):not(.history-row)'))
      .toHaveLength(25);
    expect(fixture.nativeElement.querySelector('.safety-status-filter')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.safety-document-filter')).not.toBeNull();

    const nextPage = fixture.nativeElement.querySelector(
      '.safety-paginator button[aria-label="Next page"]',
    ) as HTMLButtonElement;
    nextPage.click();
    fixture.detectChanges();
    const rows = fixture.nativeElement.querySelectorAll(
      '.safety-records tbody tr:not(.detail-row):not(.history-row)',
    );
    expect(rows).toHaveLength(5);
    expect(rows[0]?.querySelector('td')?.textContent).toContain('26');

    const search = fixture.nativeElement.querySelector(
      '.safety-search-field input',
    ) as HTMLInputElement;
    search.value = 'SS-2026-0002';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll(
      '.safety-records tbody tr:not(.detail-row):not(.history-row)',
    )).toHaveLength(1);
    expect(fixture.nativeElement.querySelector(
      '.safety-paginator button[aria-label="Next page"]',
    )?.disabled).toBe(true);
  });

  it('loads Performance Management through its configured route key', () => {
    routeData.moduleKey = 'performance-management';
    const fixture = TestBed.createComponent(AdminBrsManagementComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('h1')?.textContent).toContain('Performance Management');
    expect(fixture.nativeElement.querySelector('.page-heading button')?.textContent)
      .toContain('Create performance sheet');
    expect(http.get).toHaveBeenCalledWith('/api/v1/admin/performance');
  });

  it('loads Refer and Earn through its configured route key', () => {
    routeData.moduleKey = 'refer-and-earn';
    const fixture = TestBed.createComponent(AdminBrsManagementComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('h1')?.textContent).toContain('Referral Management');
    expect(fixture.nativeElement.querySelector('.page-heading button')?.textContent)
      .toContain('Add referral');
    expect(http.get).toHaveBeenCalledWith('/api/v1/admin/referrals');
  });
});
