import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap, ParamMap } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { BehaviorSubject, NEVER, of } from 'rxjs';
import { NotificationService } from '../../core/notification.service';
import { PermissionsService } from '../../core/permissions.service';
import { OperationsManagementComponent } from './operations-management.component';

describe('OperationsManagementComponent', () => {
  let routeParams: BehaviorSubject<ParamMap>;
  const jobRecords = Array.from({ length: 12 }, (_, index) => ({
    id: `job-${index + 1}`,
    jobTitle: `Job ${String(index + 1).padStart(2, '0')}`,
    description: `Description ${index + 1}`,
    departmentId: index === 11 ? 'department-operations' : 'department-engineering',
    departmentName: index === 11 ? 'Operations' : 'Engineering',
    designationId: 'designation-1',
    designationName: 'Specialist',
    location: index === 11 ? 'Mumbai' : 'Bengaluru',
    employmentType: 'Full-Time',
    vacancyCount: index + 1,
    status: index === 11 ? 'Published' : 'Draft',
  }));
  const dialogRef = { afterClosed: () => NEVER, close: vi.fn() };
  const dialog = {
    open: vi.fn((_template: unknown, _config: unknown) => dialogRef),
  };
  const http = {
    get: vi.fn((url: string) => url === '/api/v1/admin/reports'
      ? of({ clients: 7, employees: 12, publishedJobs: 0 })
      : url === '/api/v1/admin/jobs'
        ? of(jobRecords)
      : url === '/api/v1/admin/reports/details/clients'
        ? of([{ record: 'Example Client', details: 'CL-1', status: 'Approved' }])
      : NEVER),
  };

  beforeEach(async () => {
    dialog.open.mockClear();
    dialogRef.close.mockClear();
    http.get.mockClear();
    routeParams = new BehaviorSubject(
      convertToParamMap({ moduleKey: 'job-management' }),
    );
    await TestBed.configureTestingModule({
      imports: [OperationsManagementComponent],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { paramMap: routeParams.asObservable() },
        },
        { provide: HttpClient, useValue: http },
        {
          provide: PermissionsService,
          useValue: {
            load: vi.fn(() => of([])),
            loaded: () => true,
            allows: () => true,
          },
        },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
        { provide: MatDialog, useValue: dialog },
      ],
    });
    TestBed.overrideProvider(MatDialog, { useValue: dialog });
    await TestBed.compileComponents();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('renders report metric cards without the page heading and keeps export at the top right', () => {
    const fixture = TestBed.createComponent(OperationsManagementComponent);
    fixture.detectChanges();
    routeParams.next(convertToParamMap({ moduleKey: 'reports-analytics' }));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.page-heading')).toBeNull();
    const exportButton = fixture.nativeElement.querySelector(
      '.report-export-actions button',
    ) as HTMLButtonElement;
    expect(exportButton.textContent).toContain('Export CSV');
    expect(http.get).not.toHaveBeenCalledWith('/api/v1/admin/reports/export', {
      responseType: 'blob',
    });
    exportButton.click();
    expect(http.get).toHaveBeenCalledWith('/api/v1/admin/reports/export', {
      responseType: 'blob',
    });
    expect(fixture.nativeElement.querySelectorAll('.report-metrics-grid .report-metric-card'))
      .toHaveLength(3);
    expect(fixture.nativeElement.querySelectorAll('.report-metrics-grid [role="button"]'))
      .toHaveLength(3);
    expect(fixture.nativeElement.querySelector('.report-metric-card.blue')?.textContent)
      .toContain('Clients');
  });

  it('opens a metric details dialog and loads the selected report rows', () => {
    const fixture = TestBed.createComponent(OperationsManagementComponent);
    fixture.detectChanges();
    routeParams.next(convertToParamMap({ moduleKey: 'reports-analytics' }));
    fixture.detectChanges();

    const clientsCard = fixture.nativeElement.querySelector(
      '.report-metric-card[aria-label="Open Clients details"]',
    ) as HTMLElement;
    clientsCard.click();

    expect(http.get).toHaveBeenCalledWith('/api/v1/admin/reports/details/clients');
    expect(dialog.open).toHaveBeenCalledOnce();
    expect(dialog.open.mock.calls[0]?.[1]).toEqual({
      ariaLabelledBy: 'report-metric-dialog-title',
      panelClass: 'report-metric-dialog-panel',
      width: 'min(1040px, 94vw)',
      maxWidth: 'calc(100vw - 32px)',
    });
  });

  it('uses different status tones for report states', () => {
    const component = TestBed.createComponent(OperationsManagementComponent).componentInstance;

    expect(component.reportStatusTone('New')).toBe('warning');
    expect(component.reportStatusTone('Fulfilled')).toBe('success');
    expect(component.reportStatusTone('Rejected')).toBe('danger');
    expect(component.reportStatusTone('In Progress')).toBe('info');
  });

  it('opens Create job posting in a wider modal without changing its height', () => {
    const fixture = TestBed.createComponent(OperationsManagementComponent);
    fixture.detectChanges();
    routeParams.next(convertToParamMap({ moduleKey: 'job-management' }));
    fixture.detectChanges();

    const createJobButton = fixture.nativeElement.querySelector(
      '.job-heading-actions button[mat-flat-button]',
    ) as HTMLButtonElement;
    createJobButton.click();

    expect(dialog.open).toHaveBeenCalledOnce();
    expect(dialog.open.mock.calls[0]?.[1]).toEqual({
      ariaLabelledBy: 'operations-editor-title',
      width: 'min(960px, 94vw)',
      maxWidth: '94vw',
    });
    expect(dialog.open.mock.calls[0]?.[1]).not.toHaveProperty('height');
    expect(dialog.open.mock.calls[0]?.[1]).not.toHaveProperty('maxHeight');
    expect(fixture.nativeElement.querySelector('form.editor')).toBeNull();
  });

  it('searches jobs across department data and paginates the filtered grid', () => {
    const fixture = TestBed.createComponent(OperationsManagementComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('.job-grid-table tbody tr')).toHaveLength(10);
    expect(fixture.nativeElement.querySelector('.results-range')?.textContent).toContain('1–10 of 12');

    (fixture.nativeElement.querySelector('[aria-label="Next page"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.job-grid-table tbody tr')).toHaveLength(2);
    expect(fixture.nativeElement.querySelector('.results-range')?.textContent).toContain('11–12 of 12');

    const search = fixture.nativeElement.querySelector('.job-grid-toolbar input[type="search"]') as HTMLInputElement;
    search.value = 'Operations';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('.job-grid-table tbody tr')).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('.job-grid-table tbody')?.textContent).toContain('Job 12');
    expect(fixture.nativeElement.querySelector('.results-range')?.textContent).toContain('1–1 of 1');
  });

  it('keeps edit, applications, cancel, and delete actions out of the job grid', () => {
    const fixture = TestBed.createComponent(OperationsManagementComponent);
    fixture.detectChanges();

    const actions = fixture.nativeElement.querySelectorAll(
      '.job-grid-table tbody tr:first-child .job-row-actions button',
    ) as NodeListOf<HTMLButtonElement>;
    const actionLabels = Array.from(actions, button => button.textContent || '');

    expect(actionLabels.some(label => label.includes('View'))).toBe(true);
    expect(actionLabels.some(label => label.includes('Publish'))).toBe(true);
    expect(actionLabels.some(label => /Edit|Applications|Cancel|Delete/.test(label))).toBe(false);
  });

  it('sorts job titles in both directions', () => {
    const fixture = TestBed.createComponent(OperationsManagementComponent);
    fixture.detectChanges();

    const titleSortButton = fixture.nativeElement.querySelectorAll('.job-sort-button')[1] as HTMLButtonElement;
    titleSortButton.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.job-grid-table tbody tr')?.textContent).toContain('Job 12');

    titleSortButton.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.job-grid-table tbody tr')?.textContent).toContain('Job 01');
  });

  it('opens Create billing in a wider modal without changing its height', () => {
    const fixture = TestBed.createComponent(OperationsManagementComponent);
    fixture.detectChanges();
    routeParams.next(convertToParamMap({ moduleKey: 'billing-invoicing' }));
    fixture.detectChanges();

    const createBillingButton = fixture.nativeElement.querySelector(
      '.operations-top-actions button[mat-flat-button]',
    ) as HTMLButtonElement;
    expect(fixture.nativeElement.querySelector('.page-heading')).toBeNull();
    createBillingButton.click();

    expect(dialog.open).toHaveBeenCalledOnce();
    expect(dialog.open.mock.calls[0]?.[1]).toEqual({
      ariaLabelledBy: 'operations-editor-title',
      width: 'min(960px, 94vw)',
      maxWidth: '94vw',
    });
    expect(dialog.open.mock.calls[0]?.[1]).not.toHaveProperty('height');
    expect(dialog.open.mock.calls[0]?.[1]).not.toHaveProperty('maxHeight');
    expect(fixture.nativeElement.querySelector('form.editor')).toBeNull();
  });

  it('opens Create invoice in a wider modal without changing its height', () => {
    const fixture = TestBed.createComponent(OperationsManagementComponent);
    fixture.detectChanges();
    routeParams.next(convertToParamMap({ moduleKey: 'billing-invoicing' }));
    fixture.detectChanges();

    const createInvoiceButton = fixture.nativeElement.querySelector(
      '.operations-top-actions button[mat-stroked-button]',
    ) as HTMLButtonElement;
    createInvoiceButton.click();

    expect(dialog.open).toHaveBeenCalledOnce();
    expect(dialog.open.mock.calls[0]?.[1]).toEqual({
      ariaLabelledBy: 'operations-editor-title',
      width: 'min(960px, 94vw)',
      maxWidth: '94vw',
    });
    expect(dialog.open.mock.calls[0]?.[1]).not.toHaveProperty('height');
    expect(dialog.open.mock.calls[0]?.[1]).not.toHaveProperty('maxHeight');
    expect(fixture.nativeElement.querySelector('form.editor')).toBeNull();
  });
});
