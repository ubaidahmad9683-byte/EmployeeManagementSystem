import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import {
  ClientApprovalApplication,
  ClientApprovalDashboard,
  ClientApprovalFilters,
  ClientApprovalPage,
} from '../../core/client-approvals.models';
import { ClientApprovalsService } from '../../core/client-approvals.service';
import { ClientOverviewComponent } from './client-overview.component';

describe('ClientOverviewComponent', () => {
  const dashboard: ClientApprovalDashboard = {
    totalApplications: 7,
    pendingApprovals: 1,
    underReview: 1,
    documentsPending: 4,
    clarificationRequired: 0,
    approvedClients: 4,
    rejectedApplications: 0,
    inactiveClients: 1,
    recentActivities: [],
  };
  const application: ClientApprovalApplication = {
    clientId: 'client-1',
    clientCode: 'C1001',
    companyName: 'Example Company',
    contactPersonName: 'Alex Example',
    mobileNumber: '1234567890',
    email: 'alex@example.com',
    companyAddress: 'Mumbai',
    gstNumber: null,
    businessCategory: 'Healthcare',
    registrationStatus: 'Submitted',
    registeredAt: '2026-12-20T10:00:00Z',
    updatedAt: null,
    assignedReviewerUserId: null,
    assignedReviewerName: null,
    assignedReviewerEmail: null,
    documents: [],
  };
  const getDashboard = vi.fn(() => of(dashboard));
  const getApplications = vi.fn((filters: ClientApprovalFilters) => {
    const status = filters.status?.split(',')[0];
    const item = status && ['Rejected', 'Inactive'].includes(status)
      ? { ...application, registrationStatus: status }
      : application;
    return of<ClientApprovalPage>({ items: [item], page: 1, pageSize: 10, totalCount: 1 });
  });
  const openDialog = vi.fn(() => ({ close: vi.fn() }));

  beforeEach(async () => {
    getDashboard.mockReset();
    getDashboard.mockReturnValue(of(dashboard));
    getApplications.mockReset();
    getApplications.mockImplementation(filters => {
      const status = filters.status?.split(',')[0];
      const item = status && ['Rejected', 'Inactive'].includes(status)
        ? { ...application, registrationStatus: status }
        : application;
      return of<ClientApprovalPage>({ items: [item], page: 1, pageSize: 10, totalCount: 1 });
    });
    openDialog.mockClear();
    await TestBed.configureTestingModule({
      imports: [ClientOverviewComponent],
      providers: [
        { provide: ClientApprovalsService, useValue: { getDashboard, getApplications } },
        { provide: MatDialog, useValue: { open: openDialog } },
        provideRouter([]),
      ],
    }).compileComponents();
  });

  it('renders all client approval summary values from the dashboard service', () => {
    const fixture = TestBed.createComponent(ClientOverviewComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('h1')?.textContent).toContain('Client Overview');
    expect(fixture.nativeElement.querySelector('.overview-description')?.textContent)
      .toContain('Application and approval activity at a glance.');
    const cards = fixture.nativeElement.querySelectorAll('.summary-card') as NodeListOf<HTMLElement>;
    expect(cards).toHaveLength(8);
    expect(cards[0].textContent).toContain('Total applications');
    expect(cards[0].textContent).toContain('7');
    expect(cards[5].textContent).toContain('Approved clients');
    expect(cards[5].textContent).toContain('4');
  });

  it('renders distinct status tabs and loads matching application records', async () => {
    const fixture = TestBed.createComponent(ClientOverviewComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const tabButtons = Array.from(
      fixture.nativeElement.querySelectorAll('[role="tab"]'),
    ) as HTMLButtonElement[];
    expect(tabButtons.map(tab => tab.textContent?.trim())).toEqual([
      'Client Applications',
      'Rejected Applications',
      'Inactive Applications',
    ]);
    expect(fixture.nativeElement.querySelector('.mat-mdc-row')?.textContent).toContain('Example Company');

    getApplications.mockClear();
    tabButtons[1].click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(getApplications).toHaveBeenCalledWith(expect.objectContaining({ status: 'Rejected' }));
    expect(fixture.nativeElement.querySelector('.mat-mdc-row')?.textContent).toContain('Rejected');

    getApplications.mockClear();
    tabButtons[2].click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(getApplications).toHaveBeenCalledWith(expect.objectContaining({ status: 'Inactive' }));
    expect(fixture.nativeElement.querySelector('.mat-mdc-row')?.textContent).toContain('Inactive');
  });

  it('uses the application list total when the dashboard omits its total count', () => {
    getDashboard.mockReturnValue(of({ ...dashboard, totalApplications: undefined }));
    const fixture = TestBed.createComponent(ClientOverviewComponent);
    fixture.detectChanges();

    const totalCount = fixture.nativeElement.querySelector('.summary-card strong') as HTMLElement;
    expect(totalCount.textContent?.trim()).toBe('1');
  });

  it('opens application details from each requested card and keeps inactive clients linked', () => {
    const fixture = TestBed.createComponent(ClientOverviewComponent);
    fixture.detectChanges();

    const cards = fixture.nativeElement.querySelectorAll('.summary-card') as NodeListOf<HTMLElement>;
    expect(cards).toHaveLength(8);
    expect(Array.from(cards).slice(0, 7).every(card => card.tagName === 'BUTTON')).toBe(true);
    expect(cards[7].tagName).toBe('A');
    expect((cards[7] as HTMLAnchorElement).getAttribute('href')).toContain('/registrations');
    getApplications.mockClear();
    cards[0].click();
    expect(openDialog).toHaveBeenCalled();
    expect(getApplications).toHaveBeenCalledWith({
      page: 1,
      pageSize: 10,
      sortBy: 'registeredAt',
      sortDescending: true,
    });

    const expectedStatuses = [
      'Submitted,Pending Assignment,Approval Pending,Resubmitted',
      'Under Review',
      'Documents Pending',
      'Clarification Required',
      'Approved',
      'Rejected',
    ];
    for (let index = 1; index < 7; index += 1) {
      getApplications.mockClear();
      cards[index].click();
      expect(getApplications).toHaveBeenCalledWith({
        page: 1,
        pageSize: 10,
        sortBy: 'registeredAt',
        sortDescending: true,
        status: expectedStatuses[index - 1],
      });
    }
  });

  it('shows a retryable error when the dashboard request fails', () => {
    getDashboard.mockReturnValue(throwError(() => new Error('offline')));
    const fixture = TestBed.createComponent(ClientOverviewComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Could not load client overview statistics.');
    expect(fixture.nativeElement.querySelector('[role="alert"] button')).toBeTruthy();
  });
});
