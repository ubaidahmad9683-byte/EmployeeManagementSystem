import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AdminClientsService } from '../../core/admin-clients.service';
import { NotificationService } from '../../core/notification.service';
import { ClientManagementComponent } from './client-management.component';

describe('ClientManagementComponent', () => {
  const create = vi.fn((_request: unknown, _documents: readonly File[]) => of({
    client: {},
    temporaryPassword: 'Temporary-Pass123!',
  }));
  const search = vi.fn(() => of([]));

  beforeEach(async () => {
    create.mockClear();
    search.mockClear();
    await TestBed.configureTestingModule({
      imports: [ClientManagementComponent],
      providers: [
        provideRouter([]),
        {
          provide: AdminClientsService,
          useValue: { create, search },
        },
        { provide: NotificationService, useValue: { success: vi.fn() } },
        { provide: MatDialog, useValue: { open: vi.fn() } },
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

  it('submits multiple selected PDF and image documents with the new client', () => {
    const component = TestBed.createComponent(ClientManagementComponent).componentInstance;
    component.form.patchValue({
      companyName: 'Example Company',
      contactPersonName: 'Alex Example',
      mobileNumber: '+919876543210',
      email: 'alex@example.test',
      companyAddress: '100 Example Street',
      businessCategory: 'IT Services',
    });
    const pdf = new File(['pdf'], 'registration.pdf', { type: 'application/pdf' });
    const image = new File(['image'], 'office.png', { type: 'image/png' });
    const pdfInput = { files: [pdf], value: 'selected' } as unknown as HTMLInputElement;
    const imageInput = { files: [image], value: 'selected' } as unknown as HTMLInputElement;

    component.setFiles({ target: pdfInput } as unknown as Event);
    component.setFiles({ target: imageInput } as unknown as Event);
    component.save();

    expect(pdfInput.value).toBe('');
    expect(imageInput.value).toBe('');
    expect(create).toHaveBeenCalledOnce();
    expect(create.mock.calls[0][1]).toEqual([pdf, image]);
  });

  it('rejects unsupported files and does not create the client', () => {
    const component = TestBed.createComponent(ClientManagementComponent).componentInstance;
    component.form.patchValue({
      companyName: 'Example Company',
      contactPersonName: 'Alex Example',
      mobileNumber: '+919876543210',
      email: 'alex@example.test',
      companyAddress: '100 Example Street',
      businessCategory: 'IT Services',
    });
    const input = {
      files: [new File(['text'], 'notes.txt', { type: 'text/plain' })],
      value: 'selected',
    } as unknown as HTMLInputElement;

    component.setFiles({ target: input } as unknown as Event);
    component.save();

    expect(create).not.toHaveBeenCalled();
  });

  it('rejects a selection above the five-document limit', () => {
    const component = TestBed.createComponent(ClientManagementComponent).componentInstance;
    component.form.patchValue({
      companyName: 'Example Company',
      contactPersonName: 'Alex Example',
      mobileNumber: '+919876543210',
      email: 'alex@example.test',
      companyAddress: '100 Example Street',
      businessCategory: 'IT Services',
    });
    const files = Array.from(
      { length: 6 },
      (_, index) => new File(['image'], `document-${index}.jpg`, { type: 'image/jpeg' }),
    );
    const input = { files, value: 'selected' } as unknown as HTMLInputElement;

    component.setFiles({ target: input } as unknown as Event);
    component.save();

    expect(create).not.toHaveBeenCalled();
  });
});
