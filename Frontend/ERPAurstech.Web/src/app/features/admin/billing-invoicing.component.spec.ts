import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { BillingInvoicingService } from '../../core/billing-invoicing.service';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { BillingInvoicingComponent } from './billing-invoicing.component';

describe('BillingInvoicingComponent', () => {
  const billingApi = {
    getClients: vi.fn(() => of([])),
    getBillings: vi.fn(() => of({ items: [], page: 1, pageSize: 100, totalCount: 0 })),
    getInvoices: vi.fn(() => of({ items: [], page: 1, pageSize: 8, totalCount: 0 })),
    getTaxRules: vi.fn(() => of([])),
    getManpowerOptions: vi.fn(() => of([])),
  };
  const employeeApi = {
    searchEmployees: vi.fn(() => of({ items: [], page: 1, pageSize: 100, totalCount: 0 })),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [BillingInvoicingComponent],
      providers: [
        { provide: BillingInvoicingService, useValue: billingApi },
        { provide: EmployeeCrmService, useValue: employeeApi },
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
