import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { NEVER, of } from 'rxjs';
import { PublicClientEnquiry, PublicEmployeeApplication } from '../../core/public-submissions.models';
import { PublicSubmissionsService } from '../../core/public-submissions.service';
import { ClientEnquiryService } from '../../core/client-enquiry.service';
import { PublicEmployeeApplicationService } from '../../core/public-employee-application.service';
import { PublicSubmissionsComponent } from './public-submissions.component';

describe('PublicSubmissionsComponent', () => {
  const clientEnquiry: PublicClientEnquiry = {
    id: 'enquiry-id',
    companyType: 'Clinic',
    otherCompanyType: null,
    companyName: 'Tata Hospital',
    location: 'Mumbai',
    contactPersonName: 'HR',
    contactPersonPosition: 'HR Head',
    contactNumber: '111111111111',
    email: 'tata@example.com',
    requirementAvailable: false,
    submittedAt: '2026-12-17T12:33:00Z',
    requirements: [],
    hasAadhaarCardPhoto: false,
    hasPanCardPhoto: false,
  };
  const application: PublicEmployeeApplication = {
    id: 'application-id',
    fullName: 'Alex Applicant',
    dateOfBirth: '1995-03-26',
    gender: 'Male',
    contactNumber: '8948309683',
    email: 'alex@example.com',
    address: 'Mumbai',
    qualification: 'MCA',
    experienceType: 'Fresher',
    experienceYears: null,
    experienceMonths: null,
    recentSalary: 1200,
    expectedSalary: 5000,
    submittedAt: '2026-12-17T12:30:00Z',
    interestedIn: ['Operations'],
    preferredLocations: ['Pune'],
    resumeFileName: null,
    hasAadhaarCardPhoto: false,
    hasPanCardPhoto: false,
  };
  const deleteClientEnquiry = vi.fn(() => of(void 0));
  const deleteApplication = vi.fn(() => of(void 0));
  const downloadIdentityDocument = vi.fn(() => NEVER);
  const service = {
    getClientEnquiryLocations: vi.fn(() => of([])),
    getClientEnquiries: vi.fn(() => of({ items: [] as PublicClientEnquiry[], page: 1, pageSize: 10, totalCount: 0 })),
    deleteClientEnquiry,
    getEmployeeApplications: vi.fn(() => of({ items: [], page: 1, pageSize: 10, totalCount: 0 })),
    deleteEmployeeApplication: deleteApplication,
    downloadEmployeeApplicationIdentityCardPhoto: downloadIdentityDocument,
  };

  beforeEach(async () => {
    deleteClientEnquiry.mockClear();
    deleteApplication.mockClear();
    downloadIdentityDocument.mockClear();
    service.getClientEnquiries.mockReset();
    service.getClientEnquiries.mockReturnValue(of({
      items: [],
      page: 1,
      pageSize: 10,
      totalCount: 0,
    }));
    await TestBed.configureTestingModule({
      imports: [PublicSubmissionsComponent],
      providers: [
        { provide: PublicSubmissionsService, useValue: service },
        { provide: ClientEnquiryService, useValue: { submit: vi.fn(() => of({})) } },
        { provide: PublicEmployeeApplicationService, useValue: { submit: vi.fn(() => of({})) } },
        { provide: MatDialog, useValue: { open: vi.fn() } },
      ],
    }).compileComponents();
  });

  it('requires confirmation and backs up from an emptied manpower page', () => {
    const component = TestBed.createComponent(PublicSubmissionsComponent).componentInstance;
    component.clientEnquiries.set([clientEnquiry]);
    component.clientPageIndex.set(1);

    component.deleteClientEnquiry(clientEnquiry);
    expect(deleteClientEnquiry).not.toHaveBeenCalled();

    component.confirmDeleteClientEnquiry(clientEnquiry);
    component.deleteClientEnquiry(clientEnquiry);

    expect(deleteClientEnquiry).toHaveBeenCalledWith(clientEnquiry.id);
    expect(component.pendingClientEnquiryDeleteId()).toBeNull();
    expect(component.clientPageIndex()).toBe(0);
  });

  it('requires explicit confirmation and moves back from an emptied page after deletion', () => {
    const component = TestBed.createComponent(PublicSubmissionsComponent).componentInstance;
    component.employeeApplications.set([application]);
    component.employeePageIndex.set(1);

    component.deleteEmployeeApplication(application);
    expect(deleteApplication).not.toHaveBeenCalled();

    component.confirmDeleteEmployeeApplication(application);
    component.deleteEmployeeApplication(application);

    expect(deleteApplication).toHaveBeenCalledWith(application.id);
    expect(component.pendingDeleteId()).toBeNull();
    expect(component.employeePageIndex()).toBe(0);
  });

  it('requests the selected candidate identity document for download', () => {
    const component = TestBed.createComponent(PublicSubmissionsComponent).componentInstance;

    component.downloadEmployeeIdentityCardPhoto(application, 'pan-card-photo');

    expect(downloadIdentityDocument).toHaveBeenCalledWith(application.id, 'pan-card-photo');
  });

  it('formats result ranges and page counts for the compact paginator', () => {
    const component = TestBed.createComponent(PublicSubmissionsComponent).componentInstance;
    component.clientTotalCount.set(25);

    expect(component.clientRangeLabel()).toBe('Showing 1–10 of 25 results');
    expect(component.clientPageCount()).toBe(3);

    component.clientPageIndex.set(2);
    expect(component.clientRangeLabel()).toBe('Showing 21–25 of 25 results');
  });

  it('loads all submissions for the total summary details', () => {
    const component = TestBed.createComponent(PublicSubmissionsComponent).componentInstance;

    component.openSummaryDetails('total');

    expect(service.getClientEnquiries).toHaveBeenCalledWith(1, 10, '', null);
    expect(component.summaryDetailItems()).toEqual([]);
  });

  it('filters summary details to submissions with available requirements', () => {
    const availableEnquiry = { ...clientEnquiry, requirementAvailable: true };
    service.getClientEnquiries.mockReturnValue(of({
      items: [availableEnquiry],
      page: 1,
      pageSize: 10,
      totalCount: 1,
    }));
    const component = TestBed.createComponent(PublicSubmissionsComponent).componentInstance;

    component.openSummaryDetails('available');

    expect(service.getClientEnquiries).toHaveBeenLastCalledWith(1, 10, '', true);
    expect(component.summaryDetailItems()).toEqual([availableEnquiry]);
    expect(component.summaryDetailTotalCount()).toBe(1);
  });

  it('explains untracked statuses without requesting fabricated records', () => {
    const component = TestBed.createComponent(PublicSubmissionsComponent).componentInstance;
    service.getClientEnquiries.mockClear();

    component.openSummaryDetails('under-process');

    expect(component.summaryDetailTitle()).toBe('Under Process');
    expect(component.summaryDetailItems()).toEqual([]);
    expect(service.getClientEnquiries).not.toHaveBeenCalled();

    component.openSummaryDetails('closed');

    expect(component.summaryDetailTitle()).toBe('Closed');
    expect(service.getClientEnquiries).not.toHaveBeenCalled();
  });
});
