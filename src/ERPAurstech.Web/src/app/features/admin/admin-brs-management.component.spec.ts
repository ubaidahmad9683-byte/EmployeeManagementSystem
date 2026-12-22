import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { NEVER, of } from 'rxjs';
import { NotificationService } from '../../core/notification.service';
import { PermissionsService } from '../../core/permissions.service';
import { AdminBrsManagementComponent } from './admin-brs-management.component';

describe('AdminBrsManagementComponent', () => {
  const dialogRef = { afterClosed: () => NEVER, close: vi.fn() };
  const dialog = {
    open: vi.fn((_template: unknown, _config: unknown) => dialogRef),
  };
  const routeData = { moduleKey: 'safety-slip-management' };
  const http = { get: vi.fn(() => NEVER) };

  beforeEach(async () => {
    dialog.open.mockClear();
    dialogRef.close.mockClear();
    routeData.moduleKey = 'safety-slip-management';
    http.get.mockClear();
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
        {
          provide: PermissionsService,
          useValue: {
            load: vi.fn(() => of([])),
            loaded: () => true,
            allows: () => true,
          },
        },
        { provide: NotificationService, useValue: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } },
        { provide: MatDialog, useValue: dialog },
      ],
    });
    TestBed.overrideProvider(MatDialog, { useValue: dialog });
    await TestBed.compileComponents();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('opens Create safety slip in a wider modal without changing its height', () => {
    const fixture = TestBed.createComponent(AdminBrsManagementComponent);
    fixture.detectChanges();

    const createButton = fixture.nativeElement.querySelector(
      '.page-heading button[mat-flat-button]',
    ) as HTMLButtonElement;
    createButton.click();

    expect(dialog.open).toHaveBeenCalledOnce();
    expect(dialog.open.mock.calls[0]?.[1]).toEqual({
      ariaLabelledBy: 'safety-slip-editor-title',
      width: 'min(960px, 94vw)',
      maxWidth: '94vw',
    });
    expect(dialog.open.mock.calls[0]?.[1]).not.toHaveProperty('height');
    expect(dialog.open.mock.calls[0]?.[1]).not.toHaveProperty('maxHeight');
    expect(fixture.nativeElement.querySelector('form')).toBeNull();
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
    expect(fixture.nativeElement.querySelector('.page-heading button')).toBeNull();
    expect(http.get).toHaveBeenCalledWith('/api/v1/admin/referrals');
  });
});
