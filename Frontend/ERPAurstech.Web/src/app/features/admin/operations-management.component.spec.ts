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
  const dialogRef = { afterClosed: () => NEVER, close: vi.fn() };
  const dialog = {
    open: vi.fn((_template: unknown, _config: unknown) => dialogRef),
  };
  const http = {
    get: vi.fn((url: string) => url === '/api/v1/admin/reports'
      ? of({ clients: 7, employees: 12, publishedJobs: 0 })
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

  it('renders Reports & Analytics as branded metric cards', () => {
    const fixture = TestBed.createComponent(OperationsManagementComponent);
    fixture.detectChanges();
    routeParams.next(convertToParamMap({ moduleKey: 'reports-analytics' }));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('h1')?.textContent).toContain('Reports & Analytics');
    expect(fixture.nativeElement.querySelector('.page-heading-brand img')?.getAttribute('alt'))
      .toBe('VTREAT MULTISERVICES PVT. LTD.');
    expect(fixture.nativeElement.querySelectorAll('.report-metrics-grid .report-metric-card'))
      .toHaveLength(3);
    expect(fixture.nativeElement.querySelector('.report-metric-card.blue')?.textContent)
      .toContain('Clients');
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
