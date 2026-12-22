import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ClientApprovalDashboard } from '../../core/client-approvals.models';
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
  const getDashboard = vi.fn(() => of(dashboard));

  beforeEach(async () => {
    getDashboard.mockReset();
    getDashboard.mockReturnValue(of(dashboard));
    await TestBed.configureTestingModule({
      imports: [ClientOverviewComponent],
      providers: [
        { provide: ClientApprovalsService, useValue: { getDashboard } },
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

  it('links each overview card to client applications and filters exact statuses', () => {
    const fixture = TestBed.createComponent(ClientOverviewComponent);
    fixture.detectChanges();

    const cards = fixture.nativeElement.querySelectorAll('.summary-card') as NodeListOf<HTMLAnchorElement>;
    expect(cards).toHaveLength(8);
    for (const card of cards) {
      expect(card.getAttribute('href')).toContain('/registrations');
    }

    expect(new URL(cards[4].href).searchParams.get('status')).toBe('Clarification Required');
    expect(new URL(cards[5].href).searchParams.get('status')).toBe('Approved');
    expect(new URL(cards[6].href).searchParams.get('status')).toBe('Rejected');
  });

  it('shows a retryable error when the dashboard request fails', () => {
    getDashboard.mockReturnValue(throwError(() => new Error('offline')));
    const fixture = TestBed.createComponent(ClientOverviewComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Could not load client overview statistics.');
    expect(fixture.nativeElement.querySelector('[role="alert"] button')).toBeTruthy();
  });
});
