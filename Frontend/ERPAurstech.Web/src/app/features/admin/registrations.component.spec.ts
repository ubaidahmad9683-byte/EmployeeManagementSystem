import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { ClientApprovalsService } from '../../core/client-approvals.service';
import { NotificationService } from '../../core/notification.service';
import { RegistrationsComponent } from './registrations.component';

describe('RegistrationsComponent', () => {
  const getApplications = vi.fn(() => of({
    items: [],
    totalCount: 0,
    page: 1,
    pageSize: 20,
  }));
  const getReviewers = vi.fn(() => of([]));

  beforeEach(async () => {
    getApplications.mockReset();
    getApplications.mockReturnValue(of({
      items: [],
      totalCount: 0,
      page: 1,
      pageSize: 20,
    }));
    getReviewers.mockReset();
    getReviewers.mockReturnValue(of([]));

    await TestBed.configureTestingModule({
      imports: [RegistrationsComponent],
      providers: [
        provideRouter([{ path: 'registrations', component: RegistrationsComponent }]),
        {
          provide: ClientApprovalsService,
          useValue: { getApplications, getReviewers },
        },
        { provide: AuthService, useValue: { userRoles: () => ['Admin'] } },
        { provide: NotificationService, useValue: { success: vi.fn() } },
        { provide: MatDialog, useValue: { open: vi.fn() } },
      ],
    }).compileComponents();
  });

  it('initializes the approval filter from dashboard query parameters', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(
      '/registrations?status=Clarification%20Required&documentStatus=Pending',
      RegistrationsComponent,
    );

    expect(getApplications).toHaveBeenCalledWith(expect.objectContaining({
      status: 'Clarification Required',
      documentStatus: 'Pending',
    }));
  });
});
