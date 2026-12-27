import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AdminClient } from '../../core/admin-clients.models';
import { AdminClientsService } from '../../core/admin-clients.service';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { NotificationService } from '../../core/notification.service';
import { ClientManagementComponent } from './client-management.component';

describe('ClientManagementComponent', () => {
  const create = vi.fn((_request: unknown, _documents: unknown) => of({
    client: { clientCode: 'CL-TEST-CODE' },
  }));
  const client: AdminClient = {
    id: 'client-1',
    clientCode: 'CL-TEST',
    userId: null,
    companyName: 'Example Company',
    contactPersonName: 'Alex Example',
    mobileNumber: '+919876543210',
    email: 'alex@example.test',
    companyAddress: '100 Example Street',
    presentAddress: '200 Example Avenue',
    countryId: 'country-1',
    stateId: 'state-1',
    districtId: 'district-1',
    gstNumber: '',
    businessCategory: 'IT Services',
    registrationStatus: 'Approved',
    isActive: false,
    createdAt: '2026-01-01',
    documents: [],
  };
  const update = vi.fn((_clientId: string, _request: Partial<AdminClient>) => of(client));
  const search = vi.fn(() => of([]));
  const openDialog = vi.fn();
  const getCountries = vi.fn(() => of([{ id: 'country-1', name: 'India' }]));
  const getStates = vi.fn(() => of([{ id: 'state-1', countryId: 'country-1', name: 'Karnataka' }]));
  const getDistricts = vi.fn(() => of([{ id: 'district-1', stateId: 'state-1', name: 'Bengaluru' }]));

  function fillRequiredFields(component: ClientManagementComponent): void {
    component.form.patchValue({
      companyName: 'Example Company',
      contactPersonName: 'Alex Example',
      mobileNumber: '+919876543210',
      email: 'alex@example.test',
      companyAddress: '100 Example Street',
      businessCategory: 'IT Services',
      countryId: 'country-1',
      stateId: 'state-1',
      districtId: 'district-1',
      presentAddress: '200 Example Avenue',
    });
  }

  beforeEach(async () => {
    create.mockClear();
    update.mockClear();
    search.mockClear();
    openDialog.mockClear();
    getCountries.mockClear();
    getStates.mockClear();
    getDistricts.mockClear();
    await TestBed.configureTestingModule({
      imports: [ClientManagementComponent],
      providers: [
        provideRouter([]),
        {
          provide: AdminClientsService,
          useValue: { create, update, search },
        },
        {
          provide: EmployeeCrmService,
          useValue: { getCountries, getStates, getDistricts },
        },
        { provide: NotificationService, useValue: { success: vi.fn() } },
        { provide: MatDialog, useValue: { open: openDialog } },
      ],
    }).compileComponents();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('renders a clean Client Management overview', async () => {
    const fixture = TestBed.createComponent(ClientManagementComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const pageText = fixture.nativeElement.textContent as string;
    expect(pageText).not.toContain('Total clients');
    expect(pageText).not.toContain('Client onboarding overview');
    expect(pageText).not.toContain('Recently updated');
    expect(pageText).not.toContain('Client Approvals');
    expect(pageText).not.toContain('New Client');
    expect(pageText).not.toContain('Live client overview');
    expect(pageText).not.toContain('Search clients by name');
    expect(pageText).not.toContain('Client directory');
    expect(fixture.nativeElement.querySelector('.view-tabs')).toBeNull();
  });

  it('submits address fields and categorized documents with the new client', () => {
    const component = TestBed.createComponent(ClientManagementComponent).componentInstance;
    fillRequiredFields(component);
    const pdf = new File(['pdf'], 'registration.pdf', { type: 'application/pdf' });
    const image = new File(['image'], 'office.png', { type: 'image/png' });
    const pdfInput = { files: [pdf], value: 'selected' } as unknown as HTMLInputElement;
    const imageInput = { files: [image], value: 'selected' } as unknown as HTMLInputElement;

    component.setDocument({ target: pdfInput } as unknown as Event, 'panCard');
    component.setDocument({ target: imageInput } as unknown as Event, 'otherDocuments');
    component.save();

    expect(pdfInput.value).toBe('');
    expect(imageInput.value).toBe('');
    expect(create).toHaveBeenCalledOnce();
    expect(create.mock.calls[0][0]).toMatchObject({
      countryId: 'country-1',
      stateId: 'state-1',
      districtId: 'district-1',
      presentAddress: '200 Example Avenue',
    });
    expect(create.mock.calls[0][1]).toEqual({
      panCard: pdf,
      aadhaarCard: null,
      otherDocuments: [image],
    });
  });

  it('rejects unsupported files and does not create the client', () => {
    const component = TestBed.createComponent(ClientManagementComponent).componentInstance;
    fillRequiredFields(component);
    const input = {
      files: [new File(['text'], 'notes.txt', { type: 'text/plain' })],
      value: 'selected',
    } as unknown as HTMLInputElement;

    component.setDocument({ target: input } as unknown as Event, 'otherDocuments');
    component.save();

    expect(create).not.toHaveBeenCalled();
  });

  it('rejects more than three other documents', () => {
    const component = TestBed.createComponent(ClientManagementComponent).componentInstance;
    fillRequiredFields(component);
    const files = Array.from(
      { length: 4 },
      (_, index) => new File(['image'], `document-${index}.jpg`, { type: 'image/jpeg' }),
    );
    const input = { files, value: 'selected' } as unknown as HTMLInputElement;

    component.setDocument({ target: input } as unknown as Event, 'otherDocuments');
    component.save();

    expect(create).not.toHaveBeenCalled();
  });

  it('saves an edited client from its inline row without opening the edit dialog', () => {
    const component = TestBed.createComponent(ClientManagementComponent).componentInstance;

    component.openEdit(client);
    component.save();

    expect(openDialog).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledWith('client-1', expect.objectContaining({
      companyName: 'Example Company',
      countryId: 'country-1',
      stateId: 'state-1',
      districtId: 'district-1',
    }));
  });
});
