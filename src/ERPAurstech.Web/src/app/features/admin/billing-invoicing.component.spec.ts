import { ActivatedRoute, convertToParamMap, ParamMap } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, of } from 'rxjs';
import { BillingInvoicingService } from '../../core/billing-invoicing.service';
import { NotificationService } from '../../core/notification.service';
import { PermissionsService } from '../../core/permissions.service';
import { BillingInvoicingComponent } from './billing-invoicing.component';

describe('BillingInvoicingComponent', () => {
  let routeQueryParams: BehaviorSubject<ParamMap>;
  const taxRule = {
    id: 'tax-rule',
    code: 'FINANCE-APPROVED',
    name: 'Configured tax',
    centralTaxPercentage: 5,
    stateTaxPercentage: 5,
    integratedTaxPercentage: 12,
    effectiveFrom: '2026-01-01',
    effectiveTo: null,
    isActive: true,
  };
  const api = {
    getDashboard: vi.fn(() => of({
      draftBillings: 0,
      awaitingApproval: 0,
      approvedBillings: 0,
      issuedInvoices: 0,
      overdueInvoices: 0,
      paidInvoices: 0,
      partiallyPaidInvoices: 0,
      pendingInvoices: 0,
      outstandingByCurrency: {},
      sellerStateCode: 'KA',
    })),
    getClients: vi.fn(() => of([])),
    getTaxRules: vi.fn(() => of([taxRule])),
    getBillings: vi.fn(() => of({ items: [], page: 1, pageSize: 10, totalCount: 0 })),
    downloadBilling: vi.fn(() => of(new Blob())),
    getInvoices: vi.fn(() => of({ items: [], page: 1, pageSize: 10, totalCount: 0 })),
    getOutstanding: vi.fn(() => of({ items: [], page: 1, pageSize: 10, totalCount: 0 })),
  };

  beforeEach(async () => {
    routeQueryParams = new BehaviorSubject(convertToParamMap({}));
    await TestBed.configureTestingModule({
      imports: [BillingInvoicingComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { queryParamMap: routeQueryParams.asObservable() } },
        { provide: BillingInvoicingService, useValue: api },
        { provide: PermissionsService, useValue: { allows: () => true, load: () => of(undefined) } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } },
      ],
    }).compileComponents();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('calculates invoice discounts and configured intra/inter-state tax without hardcoded rates', () => {
    const fixture = TestBed.createComponent(BillingInvoicingComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.taxRules.set([taxRule]);
    component.dashboard.set({
      draftBillings: 0,
      awaitingApproval: 0,
      approvedBillings: 0,
      issuedInvoices: 0,
      overdueInvoices: 0,
      paidInvoices: 0,
      partiallyPaidInvoices: 0,
      pendingInvoices: 0,
      outstandingByCurrency: {},
      sellerStateCode: 'KA',
    });
    component.invoiceForm.patchValue({ placeOfSupply: 'KA' });
    component.invoiceLines.at(0).patchValue({
      quantity: 1,
      unitRate: 100,
      discountAmount: 10,
      taxRuleId: taxRule.id,
    });

    expect(component.invoiceTotals()).toEqual({
      subtotal: 100,
      discount: 10,
      taxable: 90,
      cgst: 4.5,
      sgst: 4.5,
      igst: 0,
      total: 99,
    });

    component.invoiceForm.patchValue({ placeOfSupply: 'TN' });
    expect(component.invoiceTotals()).toEqual({
      subtotal: 100,
      discount: 10,
      taxable: 90,
      cgst: 0,
      sgst: 0,
      igst: 10.8,
      total: 100.8,
    });
  });

  it('calculates manpower line totals and percentage discounts', () => {
    const fixture = TestBed.createComponent(BillingInvoicingComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.manpowerLines.at(0).patchValue({
      employeeCount: 2,
      workingDays: 10,
      unitRate: 125,
    });
    component.additionalLines.at(0).patchValue({ quantity: 0, unitRate: 0 });
    component.billingForm.patchValue({ discountType: 'Percentage', discountValue: 10 });

    expect(component.billingSubtotal()).toBe(2500);
    expect(component.billingDiscount()).toBe(250);
  });

  it('requires nonblank service type and rejects reversed billing, invoice, and tax dates', () => {
    const component = TestBed.createComponent(BillingInvoicingComponent).componentInstance;
    const serviceDetails = component.billingForm.controls.serviceDetails;

    expect(serviceDetails.invalid).toBe(true);
    serviceDetails.setValue('   ');
    expect(serviceDetails.invalid).toBe(true);
    serviceDetails.setValue('Security services');
    expect(serviceDetails.valid).toBe(true);

    component.billingForm.patchValue({ periodStart: '2026-03-10', periodEnd: '2026-03-09' });
    expect(component.billingForm.hasError('dateRange')).toBe(true);
    component.billingForm.patchValue({ periodEnd: '2026-03-10' });
    expect(component.billingForm.hasError('dateRange')).toBe(false);

    component.invoiceForm.patchValue({ invoiceDate: '2026-03-10', dueDate: '2026-03-09' });
    expect(component.invoiceForm.hasError('dateRange')).toBe(true);

    component.taxRuleForm.patchValue({ effectiveFrom: '2026-03-10', effectiveTo: '2026-03-09' });
    expect(component.taxRuleForm.hasError('dateRange')).toBe(true);
  });

  it('renders billing and invoice editors as dedicated workspace pages with live summaries', () => {
    const fixture = TestBed.createComponent(BillingInvoicingComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    component.openNewBilling();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.workspace-editor')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.billing-layout')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.billing-summary')?.textContent).toContain('Grand total');
    expect(fixture.nativeElement.querySelector('.workspace-editor .dialog-backdrop')).toBeNull();

    component.editorMode.set('invoice');
    component.tab.set('create-invoice');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.invoice-layout')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.invoice-summary')?.textContent).toContain('Taxable amount');
    expect(fixture.nativeElement.querySelector('.dialog-backdrop')).toBeNull();
  });

  it('closes an existing editor when invoice creation has no approved billings', () => {
    const fixture = TestBed.createComponent(BillingInvoicingComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    component.openNewBilling();
    component.openNewInvoice();

    expect(component.editorMode()).toBeNull();
    expect(component.tab()).toBe('invoices');
  });

  it('opens the billing section selected by the dashboard link', () => {
    const fixture = TestBed.createComponent(BillingInvoicingComponent);
    fixture.detectChanges();

    routeQueryParams.next(convertToParamMap({ tab: 'invoices' }));
    expect(fixture.componentInstance.tab()).toBe('invoices');

    routeQueryParams.next(convertToParamMap({ tab: 'outstanding' }));
    expect(fixture.componentInstance.tab()).toBe('outstanding');
  });

  it('offers PDF download from billing details', () => {
    const fixture = TestBed.createComponent(BillingInvoicingComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const downloadSpy = vi.spyOn(component, 'downloadBillingPdf').mockImplementation(() => {});
    component.selectedBilling.set({
      id: 'billing-id',
      billingNumber: 'BILL-2026-001',
      clientId: 'client-id',
      clientName: 'Example Client',
      clientLocation: 'Mumbai',
      periodStart: '2026-11-01',
      periodEnd: '2026-11-30',
      billingDate: '2026-12-01',
      subtotal: 1000,
      discountAmount: 0,
      taxAmount: 0,
      grandTotal: 1000,
      currencyCode: 'INR',
      status: 'Draft',
      serviceDetails: 'Security services',
      serviceDescription: 'Monthly staffing',
      placeOfSupply: 'Mumbai',
      discountType: 'Fixed',
      discountValue: 0,
      taxRuleId: null,
      taxRuleName: null,
      createdAt: '2026-12-01T00:00:00Z',
      lines: [],
    });
    fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll(
      '.billing-detail-dialog .dialog-actions button',
    ) as NodeListOf<HTMLButtonElement>;
    const downloadPdfButton = Array.from(buttons)
      .find(button => button.textContent?.includes('Download PDF'));

    expect(downloadPdfButton).toBeDefined();
    downloadPdfButton?.click();
    expect(downloadSpy).toHaveBeenCalledWith('billing-id');
  });
});
