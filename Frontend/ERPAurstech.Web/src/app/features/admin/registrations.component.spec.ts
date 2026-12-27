import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { ClientApprovalsService } from '../../core/client-approvals.service';
import { AdminClientsService } from '../../core/admin-clients.service';
import { AdminClient } from '../../core/admin-clients.models';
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
  const clientRecord: AdminClient = {
    id: 'client-1',
    clientCode: 'CL-001',
    userId: null,
    companyName: 'Example Company',
    contactPersonName: 'Pat Manager',
    mobileNumber: '+91 9876543210',
    email: 'pat@example.com',
    companyAddress: 'Office address',
    presentAddress: 'Current address',
    countryId: 'country-1',
    stateId: 'state-1',
    districtId: 'district-1',
    countryName: 'India',
    stateName: 'Karnataka',
    districtName: 'Bengaluru',
    gstNumber: 'GST-001',
    businessCategory: 'Healthcare',
    registrationStatus: 'Submitted',
    isActive: true,
    createdAt: '2026-12-01T00:00:00Z',
    documents: [],
  };
  const getClient = vi.fn(() => of(clientRecord));
  const updateClient = vi.fn(() => of(clientRecord));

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
    getClient.mockReset();
    getClient.mockReturnValue(of(clientRecord));
    updateClient.mockReset();
    updateClient.mockReturnValue(of(clientRecord));

    await TestBed.configureTestingModule({
      imports: [RegistrationsComponent],
      providers: [
        provideRouter([{ path: 'registrations', component: RegistrationsComponent }]),
        {
          provide: ClientApprovalsService,
          useValue: { getApplications, getReviewers },
        },
        {
          provide: AdminClientsService,
          useValue: { get: getClient, update: updateClient, delete: vi.fn() },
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

  it('saves edits through Client Management with the current registered location', () => {
    const fixture = TestBed.createComponent(RegistrationsComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    const application = {
      clientId: clientRecord.id,
      clientCode: clientRecord.clientCode,
      companyName: clientRecord.companyName,
      contactPersonName: clientRecord.contactPersonName,
      mobileNumber: clientRecord.mobileNumber,
      email: clientRecord.email,
      companyAddress: clientRecord.companyAddress,
      gstNumber: clientRecord.gstNumber ?? null,
      businessCategory: clientRecord.businessCategory ?? null,
      registrationStatus: clientRecord.registrationStatus,
      registeredAt: clientRecord.createdAt,
      updatedAt: null,
      assignedReviewerUserId: null,
      assignedReviewerName: null,
      assignedReviewerEmail: null,
      documents: [],
    };

    component.beginApplicationEdit(application);
    component.applicationEditForm.controls.companyName.setValue('Updated Company');
    component.saveApplicationEdit(application);

    expect(getClient).toHaveBeenCalledWith(clientRecord.id);
    expect(updateClient).toHaveBeenCalledWith(clientRecord.id, expect.objectContaining({
      companyName: 'Updated Company',
      presentAddress: 'Current address',
      countryId: 'country-1',
      stateId: 'state-1',
      districtId: 'district-1',
    }));
    expect(component.isEditingApplication(application)).toBe(false);
  });

  it('uses the Public Submissions pagination range and server-side page controls', () => {
    getApplications.mockReturnValue(of({
      items: [],
      totalCount: 21,
      page: 1,
      pageSize: 10,
    }));
    const fixture = TestBed.createComponent(RegistrationsComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.approvalRangeLabel()).toBe('Showing 1–10 of 21 results');
    expect(component.approvalPageCount()).toBe(3);

    component.nextApprovalPage();
    expect(component.page()).toBe(2);
    expect(component.approvalRangeLabel()).toBe('Showing 11–20 of 21 results');
    expect(getApplications).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 2,
      pageSize: 10,
    }));

    component.onApprovalPageSizeChange({ target: { value: '25' } } as unknown as Event);
    expect(component.pageSize()).toBe(25);
    expect(component.page()).toBe(1);
    expect(component.approvalRangeLabel()).toBe('Showing 1–21 of 21 results');
  });
});
