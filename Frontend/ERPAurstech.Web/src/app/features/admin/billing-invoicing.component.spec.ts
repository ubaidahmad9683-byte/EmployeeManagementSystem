import { TestBed } from '@angular/core/testing';
import { NEVER, of } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';
import { BillingInvoicingService, BillingProjectOption } from '../../core/billing-invoicing.service';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { BillingInvoicingComponent } from './billing-invoicing.component';

describe('BillingInvoicingComponent', () => {
  const billingApi = {
    getDashboard: vi.fn(() => of(null)),
    getClients: vi.fn(() => of([])),
    getProjectsForClient: vi.fn((_clientId: string) => of([] as BillingProjectOption[])),
    getBillings: vi.fn(() => of({ items: [], page: 1, pageSize: 100, totalCount: 0 })),
    getInvoices: vi.fn(() => of({ items: [], page: 1, pageSize: 8, totalCount: 0 })),
    getTaxRules: vi.fn(() => of([])),
    getManpowerOptions: vi.fn(() => of([])),
  };
  const employeeApi = {
    searchEmployees: vi.fn(() => of({ items: [], page: 1, pageSize: 100, totalCount: 0 })),
  };
  const dialog = {
    open: vi.fn(() => ({ afterClosed: () => NEVER })),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [BillingInvoicingComponent],
      providers: [
        { provide: BillingInvoicingService, useValue: billingApi },
        { provide: EmployeeCrmService, useValue: employeeApi },
        { provide: MatDialog, useValue: dialog },
      ],
    }).compileComponents();
  });

  it('renders the invoice workspace and filter controls', () => {
    const fixture = TestBed.createComponent(BillingInvoicingComponent);
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Billing & Invoicing');
    expect(text).toContain('Generate Invoice');
    expect(text).toContain('Create Billing');
    expect(text).toContain('Invoice Status');
    expect(text).toContain('No invoices match these filters.');
  });

  it('opens the Generate Invoice form in a modal dialog', () => {
    const fixture = TestBed.createComponent(BillingInvoicingComponent);
    fixture.detectChanges();

    fixture.nativeElement.querySelector('.page-actions button')?.click();

    expect(dialog.open).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        ariaLabelledBy: 'generate-invoice-dialog-title',
        panelClass: 'create-billing-dialog-panel',
      }),
    );
    fixture.destroy();
  });

  it('fetches projects for the selected client and auto-selects a single result', () => {
    billingApi.getProjectsForClient.mockReturnValueOnce(of([
      { id: 'project-1', clientId: 'client-1', projectCode: 'PRJ-001', projectName: 'ERP Upgrade' },
    ]));
    const fixture = TestBed.createComponent(BillingInvoicingComponent);
    const component = fixture.componentInstance;

    component.onBillingClientChange('client-1');

    expect(billingApi.getProjectsForClient).toHaveBeenCalledWith('client-1');
    expect(component.billingProjectId).toBe('project-1');
    expect(component.billingProjects()).toHaveLength(1);
    component.onBillingClientChange('client-2');
    expect(component.billingProjectId).toBe('');
    expect(component.billingProjects()).toHaveLength(0);
    fixture.destroy();
  });

  it('calculates item totals and keeps one editable line', () => {
    const component = TestBed.createComponent(BillingInvoicingComponent).componentInstance;
    component.lines = [
      { serviceName: 'Development', description: 'Web service', quantity: 2, unitRate: 1250 },
      { serviceName: 'Support', description: 'Annual support', quantity: 1, unitRate: 500 },
    ];
    expect(component.totalAmount).toBe(3000);
    component.removeLine(0);
    component.removeLine(0);
    expect(component.lines).toHaveLength(1);
  });

  it('initializes the invoice date using the local calendar date', () => {
    const component = TestBed.createComponent(BillingInvoicingComponent).componentInstance;
    const today = new Date();
    const expected = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    expect(component.invoiceDate).toBe(expected);
  });
});
