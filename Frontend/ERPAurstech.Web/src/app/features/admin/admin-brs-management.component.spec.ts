import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { NEVER, of } from 'rxjs';
import { NotificationService } from '../../core/notification.service';
import { PermissionsService } from '../../core/permissions.service';
import { AdminBrsManagementComponent } from './admin-brs-management.component';

describe('AdminBrsManagementComponent', () => {
  const routeData = { moduleKey: 'safety-slip-management' };
  const http = { get: vi.fn(() => NEVER) };

  beforeEach(async () => {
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
      ],
    });
    await TestBed.compileComponents();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('opens the safety slip form with the permit and approval sections', () => {
    const fixture = TestBed.createComponent(AdminBrsManagementComponent);
    fixture.detectChanges();

    const createButton = fixture.nativeElement.querySelector(
      '.page-heading button[mat-flat-button]',
    ) as HTMLButtonElement;
    createButton.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('form')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('A. Basic Information');
    expect(fixture.nativeElement.textContent).toContain('B. Employee Information');
    expect(fixture.nativeElement.textContent).toContain('D. Safety Equipment / PPE Checklist');
    expect(fixture.nativeElement.textContent).toContain('G. Approval Information');
    expect(fixture.nativeElement.textContent).toContain('Safety Training Certificate');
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
