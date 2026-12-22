import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { AbstractControl, FormArray, FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { BillingInvoicingService, BillingClientOption, BillingDashboard, BillingDetail, BillingDraftInput, BillingSummary, BillingTaxRule, InvoiceDetail, InvoiceDraftInput, InvoiceLineInput, InvoiceSummary, OutstandingItem, PaymentInput } from '../../core/billing-invoicing.service';
import { AppDateInputComponent } from '../../core/app-date-input.component';
import { NotificationService } from '../../core/notification.service';
import { PermissionsService } from '../../core/permissions.service';

type BillingTab = 'dashboard' | 'create-billing' | 'billing' | 'create-invoice' | 'invoices' | 'payments' | 'outstanding' | 'tax-rules';
type EditorMode = 'billing' | 'invoice' | 'tax-rule' | null;

function dateRangeValidator(startControl: string, endControl: string): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const start = control.get(startControl)?.value;
    const end = control.get(endControl)?.value;
    return typeof start === 'string' && typeof end === 'string' && start && end && end < start
      ? { dateRange: true }
      : null;
  };
}

@Component({
  selector: 'app-billing-invoicing',
  imports: [FormsModule, ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, AppDateInputComponent],
  templateUrl: './billing-invoicing.component.html',
  styleUrl: './billing-invoicing.component.scss',
})
export class BillingInvoicingComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(BillingInvoicingService);
  private readonly permissions = inject(PermissionsService);
  private readonly notifications = inject(NotificationService);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly loadError = signal('');
  readonly tab = signal<BillingTab>('dashboard');
  readonly dashboard = signal<BillingDashboard | null>(null);
  readonly clients = signal<BillingClientOption[]>([]);
  readonly taxRules = signal<BillingTaxRule[]>([]);
  readonly invoiceBillings = signal<BillingSummary[]>([]);
  readonly billings = signal<BillingSummary[]>([]);
  readonly invoices = signal<InvoiceSummary[]>([]);
  readonly outstanding = signal<OutstandingItem[]>([]);
  readonly selectedBilling = signal<BillingDetail | null>(null);
  readonly selectedInvoice = signal<InvoiceDetail | null>(null);
  readonly editorMode = signal<EditorMode>(null);
  readonly editingBillingId = signal<string | null>(null);
  readonly editingInvoiceId = signal<string | null>(null);

  readonly pageSize = 10;
  billingPage = 1;
  invoicePage = 1;
  outstandingPage = 1;
  billingSearch = '';
  invoiceSearch = '';
  outstandingSearch = '';
  billingStatus = '';
  invoiceStatus = '';
  billingClientId = '';
  invoiceClientId = '';
  billingSort = 'newest';
  invoiceSort = 'newest';
  private billingCount = 0;
  private invoiceCount = 0;
  private outstandingCount = 0;

  readonly billingForm = this.fb.group({
    clientId: ['', Validators.required],
    periodStart: ['', Validators.required],
    periodEnd: ['', Validators.required],
    billingDate: [this.today(), Validators.required],
    currencyCode: ['INR', [Validators.required, Validators.minLength(3), Validators.maxLength(3)]],
    serviceDetails: ['', [Validators.required, Validators.pattern(/\S/)]],
    serviceDescription: [''],
    placeOfSupply: ['', Validators.required],
    discountType: ['Fixed', Validators.required],
    discountValue: [0, [Validators.required, Validators.min(0)]],
    taxRuleId: [''],
    manpowerLines: this.fb.array([this.createManpowerLine()]),
    additionalLines: this.fb.array([this.createAdditionalLine()]),
  }, { validators: dateRangeValidator('periodStart', 'periodEnd') });

  readonly invoiceForm = this.fb.group({
    billingRecordId: ['', Validators.required],
    invoiceDate: [this.today(), Validators.required],
    dueDate: ['', Validators.required],
    periodStart: [''],
    periodEnd: [''],
    currencyCode: ['INR', [Validators.required, Validators.minLength(3), Validators.maxLength(3)]],
    placeOfSupply: ['', Validators.required],
    invoiceType: ['', Validators.required],
    taxRuleId: [''],
    lines: this.fb.array([this.createInvoiceLine()]),
  }, { validators: dateRangeValidator('invoiceDate', 'dueDate') });

  readonly paymentForm = this.fb.group({
    amount: [0, [Validators.required, Validators.min(0.01)]],
    paymentDate: [this.today(), Validators.required],
    method: ['Bank Transfer', Validators.required],
    referenceNumber: [''],
    remarks: [''],
  });

  readonly taxRuleForm = this.fb.group({
    code: ['', Validators.required],
    name: ['', Validators.required],
    centralTaxPercentage: [0, [Validators.required, Validators.min(0), Validators.max(100)]],
    stateTaxPercentage: [0, [Validators.required, Validators.min(0), Validators.max(100)]],
    integratedTaxPercentage: [0, [Validators.required, Validators.min(0), Validators.max(100)]],
    effectiveFrom: [this.today(), Validators.required],
    effectiveTo: [''],
    isActive: [true],
  }, { validators: dateRangeValidator('effectiveFrom', 'effectiveTo') });

  get manpowerLines(): FormArray<FormGroup> { return this.billingForm.controls.manpowerLines as FormArray<FormGroup>; }
  get additionalLines(): FormArray<FormGroup> { return this.billingForm.controls.additionalLines as FormArray<FormGroup>; }
  get invoiceLines(): FormArray<FormGroup> { return this.invoiceForm.controls.lines as FormArray<FormGroup>; }
  readonly recentBillings = () => this.billings().slice(0, 5);
  readonly recentInvoices = () => this.invoices().slice(0, 5);
  readonly approvedBillings = () => this.invoiceBillings();
  readonly availableTaxRules = () => this.taxRules().filter(rule => rule.isActive);
  readonly billingTotal = () => this.billingCount;
  readonly invoiceTotal = () => this.invoiceCount;
  readonly outstandingTotal = () => this.outstandingCount;

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const requestedTab = params.get('tab');
      if (requestedTab === 'dashboard' || requestedTab === 'invoices' || requestedTab === 'outstanding') {
        this.tab.set(requestedTab);
      }
    });
    this.permissions.load().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      error: error => this.handleError(error, 'Could not load billing permissions.'),
    });
    this.loadInitialData();
  }

  can(permission: string): boolean {
    return this.permissions.allows(permission);
  }

  setTab(tab: BillingTab): void {
    if (tab === 'create-billing') { this.openNewBilling(); return; }
    if (tab === 'create-invoice') { this.openNewInvoice(); return; }
    this.tab.set(tab);
    this.editorMode.set(null);
    this.selectedBilling.set(null);
    this.selectedInvoice.set(null);
    if (tab === 'billing') this.loadBillings(1);
    if (tab === 'invoices' || tab === 'payments') this.loadInvoices(1);
    if (tab === 'outstanding') this.loadOutstanding(1);
    if (tab === 'tax-rules') this.loadTaxRules();
  }

  loadInitialData(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.api.getDashboard().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: value => this.dashboard.set(value),
      error: error => this.handleError(error, 'Could not load billing dashboard.'),
      complete: () => this.loading.set(false),
    });
    this.api.getClients().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: value => this.clients.set(value),
      error: error => this.handleError(error, 'Could not load clients.'),
    });
    this.loadBillings(1);
    this.loadInvoices(1);
    this.loadTaxRules();
    this.loadOutstanding(1);
  }

  loadBillings(page: number): void {
    this.billingPage = page;
    this.api.getBillings(page, this.pageSize, this.billingSearch, this.billingStatus, this.billingClientId, this.billingSort)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: result => { this.billings.set(Array.isArray(result?.items) ? result.items : []); this.billingCount = result?.totalCount ?? 0; },
        error: error => this.handleError(error, 'Could not load billing history.'),
      });
  }

  loadInvoices(page: number): void {
    this.invoicePage = page;
    this.api.getInvoices(page, this.pageSize, this.invoiceSearch, this.invoiceStatus, this.invoiceClientId, this.invoiceSort)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: result => { this.invoices.set(Array.isArray(result?.items) ? result.items : []); this.invoiceCount = result?.totalCount ?? 0; },
        error: error => this.handleError(error, 'Could not load invoices.'),
      });
  }

  loadOutstanding(page: number): void {
    this.outstandingPage = page;
    this.api.getOutstanding(page, this.pageSize, this.outstandingSearch)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: result => { this.outstanding.set(result.items); this.outstandingCount = result.totalCount; },
        error: error => this.handleError(error, 'Could not load outstanding balances.'),
      });
  }

  private loadTaxRules(): void {
    this.api.getTaxRules(false).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: value => this.taxRules.set(value),
      error: error => this.handleError(error, 'Could not load tax configuration.'),
    });
  }

  openNewBilling(): void {
    this.selectedBilling.set(null);
    this.selectedInvoice.set(null);
    this.editingBillingId.set(null);
    this.billingForm.reset({
      clientId: '', periodStart: '', periodEnd: '', billingDate: this.today(), currencyCode: 'INR',
      serviceDetails: '', serviceDescription: '', placeOfSupply: '', discountType: 'Fixed',
      discountValue: 0, taxRuleId: '',
    });
    this.resetLines(this.manpowerLines);
    this.resetLines(this.additionalLines);
    this.tab.set('create-billing');
    this.editorMode.set('billing');
  }

  editBilling(id: string): void {
    this.api.getBilling(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: billing => {
        this.selectedBilling.set(null);
        this.editingBillingId.set(id);
        this.billingForm.patchValue({
          clientId: billing.clientId, periodStart: billing.periodStart, periodEnd: billing.periodEnd,
          billingDate: billing.billingDate, currencyCode: billing.currencyCode, serviceDetails: billing.serviceDetails,
          serviceDescription: billing.serviceDescription, placeOfSupply: billing.placeOfSupply,
          discountType: billing.discountType, discountValue: billing.discountValue,
          taxRuleId: billing.taxRuleId || '',
        });
        this.resetLines(this.manpowerLines);
        this.resetLines(this.additionalLines);
        for (const line of billing.lines) {
          if (line.lineType === 'Manpower') this.manpowerLines.push(this.createManpowerLine(line.jobRole || '', line.employeeCount || 1, line.workingDays || 1, line.unitRate));
          else this.additionalLines.push(this.createAdditionalLine(line.description, line.quantity, line.unit, line.unitRate));
        }
        this.tab.set('create-billing');
        this.editorMode.set('billing');
      },
      error: error => this.handleError(error, 'Could not load this billing record.'),
    });
  }

  saveBilling(submit = false): void {
    if (this.billingForm.invalid) { this.billingForm.markAllAsTouched(); return; }
    if (!this.manpowerLines.length && !this.additionalLines.length) {
      this.notifications.error('Add at least one manpower or additional charge line.');
      return;
    }
    const raw = this.billingForm.getRawValue();
    const discountValue = Number(raw.discountValue || 0);
    if ((raw.discountType === 'Percentage' && discountValue > 100) || discountValue > this.billingSubtotal()) {
      this.notifications.error('Discount must be within 0–100% or no more than the billing subtotal.');
      return;
    }
    const input: BillingDraftInput = {
      clientId: raw.clientId!,
      periodStart: raw.periodStart!,
      periodEnd: raw.periodEnd!,
      billingDate: raw.billingDate!,
      currencyCode: raw.currencyCode!.trim().toUpperCase(),
      serviceDetails: raw.serviceDetails?.trim() || '',
      serviceDescription: raw.serviceDescription || '',
      placeOfSupply: raw.placeOfSupply!.trim(),
      discountType: raw.discountType as 'Percentage' | 'Fixed',
      discountValue,
      taxRuleId: raw.taxRuleId || null,
      lines: [
        ...raw.manpowerLines!.map(line => ({
          lineType: 'Manpower' as const, jobRole: line['jobRole'] || null,
          employeeCount: Number(line['employeeCount']), workingDays: Number(line['workingDays']),
          description: String(line['jobRole'] || '').trim(), quantity: 0, unit: 'employee-day',
          unitRate: Number(line['unitRate']),
        })),
        ...raw.additionalLines!.map(line => ({
          lineType: 'Additional' as const, jobRole: null, employeeCount: null, workingDays: null,
          description: String(line['description'] || '').trim(), quantity: Number(line['quantity']),
          unit: String(line['unit'] || 'unit').trim(), unitRate: Number(line['unitRate']),
        })),
      ],
    };
    const request = this.editingBillingId()
      ? this.api.updateBilling(this.editingBillingId()!, input)
      : this.api.createBilling(input);
    this.runSaving(request, billing => {
      if (submit) {
        this.api.billingAction(billing.id, 'submit').pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: updated => { this.notifications.success('Billing submitted for approval.'); this.afterBillingSave(updated); },
          error: error => this.handleError(error, 'Billing was saved but could not be submitted.'),
        });
      } else {
        this.notifications.success('Billing draft saved.');
        this.afterBillingSave(billing);
      }
    });
  }

  saveAndSubmitBilling(): void { this.saveBilling(true); }

  billingAction(id: string, action: 'submit' | 'approve' | 'cancel'): void {
    this.api.billingAction(id, action).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: billing => { this.notifications.success(action === 'approve' ? 'Billing approved.' : action === 'submit' ? 'Billing submitted for approval.' : 'Billing cancelled.'); this.afterBillingSave(billing); },
      error: error => this.handleError(error, 'Could not update billing status.'),
    });
  }

  openNewInvoice(billingId = ''): void {
    this.editorMode.set(null);
    this.selectedBilling.set(null);
    this.selectedInvoice.set(null);
    this.tab.set('create-invoice');
    if (!billingId) {
      this.api.getBillings(1, 100, '', 'Approved', '', 'newest').pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: result => {
          this.invoiceBillings.set(result.items);
          if (!result.items.length) {
            this.notifications.warning('Approve a billing record before creating an invoice.');
            this.tab.set('invoices');
            return;
          }
          this.prepareInvoiceEditor('');
        },
        error: error => this.handleError(error, 'Could not load approved billing records.'),
      });
      return;
    }
    this.prepareInvoiceEditor(billingId);
  }

  private prepareInvoiceEditor(billingId: string): void {
    this.selectedBilling.set(null);
    this.selectedInvoice.set(null);
    this.editingInvoiceId.set(null);
    this.invoiceForm.reset({
      billingRecordId: billingId, invoiceDate: this.today(), dueDate: '', periodStart: '', periodEnd: '', currencyCode: 'INR',
      placeOfSupply: '', invoiceType: '', taxRuleId: '',
    });
    this.resetLines(this.invoiceLines, this.createInvoiceLine());
    this.tab.set('create-invoice');
    this.editorMode.set('invoice');
    if (billingId) this.loadApprovedBillingForInvoice(billingId);
  }

  private loadApprovedBillingForInvoice(id: string): void {
    this.api.getBilling(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: billing => this.applyBillingToInvoice(billing),
      error: error => this.handleError(error, 'Could not load the approved billing details.'),
    });
  }

  onInvoiceBillingChange(): void {
    const id = this.invoiceForm.controls.billingRecordId.value;
    if (id) this.loadApprovedBillingForInvoice(id);
  }

  private applyBillingToInvoice(billing: BillingDetail): void {
    if (!this.invoiceBillings().some(item => item.id === billing.id)) {
      this.invoiceBillings.set([...this.invoiceBillings(), billing]);
    }
    this.invoiceForm.patchValue({
      billingRecordId: billing.id, currencyCode: billing.currencyCode, placeOfSupply: billing.placeOfSupply,
      periodStart: billing.periodStart, periodEnd: billing.periodEnd, taxRuleId: billing.taxRuleId || '',
    });
    this.resetLines(this.invoiceLines);
    for (const line of billing.lines) {
      this.invoiceLines.push(this.createInvoiceLine(
        line.jobRole || line.description, line.description, line.quantity, line.unit, line.unitRate, line.discountAmount,
        billing.taxRuleId || '',
      ));
    }
    if (!billing.lines.length) this.invoiceLines.push(this.createInvoiceLine());
  }

  saveInvoice(): void {
    if (this.invoiceForm.invalid) { this.invoiceForm.markAllAsTouched(); return; }
    const raw = this.invoiceForm.getRawValue();
    if (raw.dueDate! < raw.invoiceDate!) {
      this.notifications.error('Due date cannot be earlier than invoice date.');
      return;
    }
    if (raw.lines!.some(line =>
      Number(line['discountAmount'] || 0) >
      Number(line['quantity'] || 0) * Number(line['unitRate'] || 0))) {
      this.notifications.error('An invoice line discount cannot exceed its line subtotal.');
      return;
    }
    const input: InvoiceDraftInput = {
      billingRecordId: raw.billingRecordId!,
      invoiceDate: raw.invoiceDate!,
      dueDate: raw.dueDate!,
      currencyCode: raw.currencyCode!.trim().toUpperCase(),
      placeOfSupply: raw.placeOfSupply!.trim(),
      invoiceType: raw.invoiceType!,
      taxRuleId: raw.taxRuleId || null,
      lines: raw.lines!.map(line => ({
        serviceName: String(line['serviceName'] || '').trim(),
        description: String(line['description'] || '').trim(),
        quantity: Number(line['quantity']),
        unit: String(line['unit'] || 'unit').trim(),
        unitRate: Number(line['unitRate']),
        discountAmount: Number(line['discountAmount'] || 0),
        taxRuleId: line['taxRuleId'] || null,
      })),
    };
    const request = this.editingInvoiceId()
      ? this.api.updateInvoice(this.editingInvoiceId()!, input)
      : this.api.createInvoice(input);
    this.runSaving(request, invoice => {
      this.notifications.success('Invoice draft saved.');
      this.editorMode.set(null);
      this.selectedInvoice.set(invoice);
      this.tab.set('invoices');
      this.loadInvoices(this.invoicePage);
      this.loadInitialDashboard();
    });
  }

  editInvoice(id: string): void {
    this.api.getInvoice(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: invoice => {
        this.selectedInvoice.set(null);
        this.editingInvoiceId.set(id);
        this.invoiceForm.patchValue({
          billingRecordId: invoice.billingRecordId || '', invoiceDate: invoice.invoiceDate,
          dueDate: invoice.dueDate, periodStart: invoice.periodStart, periodEnd: invoice.periodEnd,
          currencyCode: invoice.currencyCode,
          placeOfSupply: invoice.placeOfSupply, invoiceType: invoice.invoiceType,
          taxRuleId: invoice.taxRuleId || '',
        });
        this.resetLines(this.invoiceLines);
        for (const line of invoice.lines) this.invoiceLines.push(this.createInvoiceLine(
          line.serviceName, line.description, line.quantity, line.unit, line.unitRate, line.discountAmount,
          line.taxRuleId || '',
        ));
        this.tab.set('create-invoice');
        this.editorMode.set('invoice');
      },
      error: error => this.handleError(error, 'Could not load this invoice draft.'),
    });
  }

  invoiceAction(id: string, action: 'generate' | 'send' | 'cancel'): void {
    this.api.invoiceAction(id, action).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: invoice => {
        this.notifications.success(action === 'generate' ? 'Invoice generated.' : action === 'send' ? 'Invoice marked as sent.' : 'Invoice cancelled.');
        this.selectedInvoice.set(invoice);
        this.loadInvoices(this.invoicePage);
        this.loadInitialDashboard();
      },
      error: error => this.handleError(error, 'Could not update invoice status.'),
    });
  }

  selectBilling(id: string): void {
    this.api.getBilling(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: value => this.selectedBilling.set(value),
      error: error => this.handleError(error, 'Could not load billing details.'),
    });
  }

  selectInvoice(id: string): void {
    this.api.getInvoice(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: value => this.selectedInvoice.set(value),
      error: error => this.handleError(error, 'Could not load invoice details.'),
    });
  }

  openPayment(invoiceId: string): void {
    this.selectInvoiceForPayments(invoiceId);
  }

  selectInvoiceForPayments(id: string): void {
    this.tab.set('payments');
    this.selectedInvoice.set(null);
    this.api.getInvoice(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: invoice => {
        this.selectedInvoice.set(invoice);
        this.paymentForm.reset({ amount: invoice.balanceAmount, paymentDate: this.today(), method: 'Bank Transfer', referenceNumber: '', remarks: '' });
      },
      error: error => this.handleError(error, 'Could not load invoice payment details.'),
    });
  }

  savePayment(): void {
    const invoice = this.selectedInvoice();
    if (!invoice || this.paymentForm.invalid) { this.paymentForm.markAllAsTouched(); return; }
    const raw = this.paymentForm.getRawValue();
    if (Number(raw.amount) > invoice.balanceAmount) {
      this.notifications.error('Payment amount cannot exceed the outstanding balance.');
      return;
    }
    const input: PaymentInput = {
      amount: Number(raw.amount),
      paymentDate: `${raw.paymentDate}T00:00:00Z`,
      method: raw.method as PaymentInput['method'],
      referenceNumber: raw.referenceNumber?.trim() || '',
      remarks: raw.remarks?.trim() || '',
    };
    this.runSaving(this.api.recordPayment(invoice.id, input), result => {
      this.notifications.success('Payment recorded.');
      this.api.getInvoice(invoice.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: updated => {
          this.selectedInvoice.set(updated);
          this.paymentForm.reset({ amount: updated.balanceAmount, paymentDate: this.today(), method: 'Bank Transfer', referenceNumber: '', remarks: '' });
        },
        error: error => this.handleError(error, 'Payment was recorded, but refreshed invoice details could not be loaded.'),
      });
      this.loadInvoices(this.invoicePage);
      this.loadOutstanding(this.outstandingPage);
      this.loadInitialDashboard();
      if (result.balanceAmount <= 0) this.notifications.success('Invoice is fully paid.');
    });
  }

  previewInvoice(id: string): void {
    this.api.downloadInvoice(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: file => {
        const url = URL.createObjectURL(file);
        const opened = window.open(url, '_blank', 'noopener');
        if (!opened) this.notifications.warning('Allow pop-ups to preview this invoice PDF.');
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      },
      error: error => this.handleError(error, 'Could not preview invoice PDF.'),
    });
  }

  downloadBillingPdf(id: string): void {
    this.api.downloadBilling(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: file => {
        const url = URL.createObjectURL(file);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `${this.selectedBilling()?.billingNumber || 'billing'}.pdf`;
        anchor.click();
        URL.revokeObjectURL(url);
      },
      error: error => this.handleError(error, 'Could not download billing PDF.'),
    });
  }

  downloadInvoice(id: string): void {
    this.api.downloadInvoice(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: file => {
        const url = URL.createObjectURL(file);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `${this.selectedInvoice()?.invoiceNumber || 'invoice'}.pdf`;
        anchor.click();
        URL.revokeObjectURL(url);
      },
      error: error => this.handleError(error, 'Could not download invoice PDF.'),
    });
  }

  printInvoice(id: string): void {
    this.api.downloadInvoice(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: file => {
        const url = URL.createObjectURL(file);
        const opened = window.open(url, '_blank');
        if (!opened) {
          URL.revokeObjectURL(url);
          this.notifications.warning('Allow pop-ups to print this invoice PDF.');
          return;
        }
        window.setTimeout(() => {
          opened.focus();
          opened.print();
          URL.revokeObjectURL(url);
        }, 1200);
      },
      error: error => this.handleError(error, 'Could not print invoice PDF.'),
    });
  }

  openTaxRule(rule?: BillingTaxRule): void {
    this.selectedBilling.set(null);
    this.selectedInvoice.set(null);
    this.taxRuleForm.reset(rule ? {
      code: rule.code, name: rule.name, centralTaxPercentage: rule.centralTaxPercentage,
      stateTaxPercentage: rule.stateTaxPercentage, integratedTaxPercentage: rule.integratedTaxPercentage,
      effectiveFrom: rule.effectiveFrom, effectiveTo: rule.effectiveTo || '', isActive: rule.isActive,
    } : {
      code: '', name: '', centralTaxPercentage: 0, stateTaxPercentage: 0,
      integratedTaxPercentage: 0, effectiveFrom: this.today(), effectiveTo: '', isActive: true,
    });
    this.editingTaxRuleId = rule?.id || null;
    this.tab.set('tax-rules');
    this.editorMode.set('tax-rule');
  }

  editingTaxRuleId: string | null = null;

  saveTaxRule(): void {
    if (this.taxRuleForm.invalid) { this.taxRuleForm.markAllAsTouched(); return; }
    const raw = this.taxRuleForm.getRawValue();
    const input = {
      code: raw.code!.trim().toUpperCase(), name: raw.name!.trim(),
      centralTaxPercentage: Number(raw.centralTaxPercentage),
      stateTaxPercentage: Number(raw.stateTaxPercentage),
      integratedTaxPercentage: Number(raw.integratedTaxPercentage),
      effectiveFrom: raw.effectiveFrom!,
      effectiveTo: raw.effectiveTo || null,
      isActive: Boolean(raw.isActive),
    };
    const request = this.editingTaxRuleId
      ? this.api.updateTaxRule(this.editingTaxRuleId, input)
      : this.api.createTaxRule(input);
    this.runSaving(request, () => {
      this.notifications.success('Tax rule saved.');
      this.editorMode.set(null);
      this.editingTaxRuleId = null;
      this.tab.set('tax-rules');
      this.loadTaxRules();
    });
  }

  selectedClient(): BillingClientOption | undefined {
    return this.clients().find(client => client.id === this.billingForm.controls.clientId.value);
  }

  invoiceClientName(): string {
    const id = this.invoiceForm.controls.billingRecordId.value;
    const billing = this.invoiceBillings().find(item => item.id === id);
    return billing?.clientName || '';
  }

  selectedInvoiceClient(): BillingClientOption | undefined {
    const billingId = this.invoiceForm.controls.billingRecordId.value;
    const billing = this.invoiceBillings().find(item => item.id === billingId);
    return this.clients().find(client => client.id === billing?.clientId);
  }

  billingCurrency(): string { return this.billingForm.controls.currencyCode.value || 'INR'; }
  invoiceCurrency(): string { return this.invoiceForm.controls.currencyCode.value || 'INR'; }

  manpowerSubtotal(): number {
    return this.money(this.manpowerLines.controls.reduce((total, line) => total + this.manpowerLineAmount(line), 0));
  }

  additionalSubtotal(): number {
    return this.money(this.additionalLines.controls.reduce((total, line) => total + this.additionalLineAmount(line), 0));
  }

  billingSubtotal(): number {
    return this.money(this.manpowerSubtotal() + this.additionalSubtotal());
  }

  billingDiscount(): number {
    const raw = Number(this.billingForm.controls.discountValue.value || 0);
    return this.money(Math.min(this.billingSubtotal(), this.billingForm.controls.discountType.value === 'Percentage'
      ? this.billingSubtotal() * Math.min(raw, 100) / 100 : Math.max(0, raw)));
  }

  billingTax(): number {
    const ruleId = this.billingForm.controls.taxRuleId.value;
    const rule = this.taxRules().find(item => item.id === ruleId);
    const rates = this.resolveTaxRates(rule, this.billingForm.controls.placeOfSupply.value || '');
    const amounts = [
      ...this.manpowerLines.controls.map(line => this.manpowerLineAmount(line)),
      ...this.additionalLines.controls.map(line => this.additionalLineAmount(line)),
    ];
    let remainingDiscount = this.billingDiscount();
    let remainingSubtotal = this.billingSubtotal();
    let tax = 0;
    amounts.forEach((amount, index) => {
      const allocated = index === amounts.length - 1
        ? remainingDiscount
        : remainingSubtotal === 0
          ? 0
          : Math.min(amount, this.money(remainingDiscount * amount / remainingSubtotal));
      remainingDiscount = this.money(remainingDiscount - allocated);
      remainingSubtotal = this.money(remainingSubtotal - amount);
      const taxable = this.money(amount - allocated);
      tax += this.calculateTaxComponents(taxable, rates).tax;
    });
    return this.money(tax);
  }

  billingTaxRate(): number {
    const ruleId = this.billingForm.controls.taxRuleId.value;
    const rule = this.taxRules().find(item => item.id === ruleId);
    const rates = this.resolveTaxRates(rule, this.billingForm.controls.placeOfSupply.value || '');
    return Math.round((rates.cgst + rates.sgst + rates.igst) * 10000) / 10000;
  }

  manpowerLineAmount(line: FormGroup): number {
    const raw = line.getRawValue();
    return this.money(Math.max(0, Number(raw.employeeCount || 0) * Number(raw.workingDays || 0) * Number(raw.unitRate || 0)));
  }

  additionalLineAmount(line: FormGroup): number {
    const raw = line.getRawValue();
    return this.money(Math.max(0, Number(raw.quantity || 0) * Number(raw.unitRate || 0)));
  }

  invoiceLineTotal(line: FormGroup): number {
    return this.calculateInvoiceLine(line).total;
  }

  invoiceLineTaxRate(line: FormGroup): number {
    const raw = line.getRawValue();
    const rule = this.taxRules().find(item => item.id === raw.taxRuleId);
    const rates = this.resolveTaxRates(rule, this.invoiceForm.controls.placeOfSupply.value || '');
    return Math.round((rates.cgst + rates.sgst + rates.igst) * 10000) / 10000;
  }

  invoiceLineTax(line: FormGroup): number {
    return this.calculateInvoiceLine(line).tax;
  }

  invoiceTotals(): { subtotal: number; discount: number; taxable: number; cgst: number; sgst: number; igst: number; total: number } {
    let subtotal = 0, discount = 0, cgst = 0, sgst = 0, igst = 0;
    for (const line of this.invoiceLines.controls) {
      const calculated = this.calculateInvoiceLine(line);
      subtotal += calculated.subtotal;
      discount += calculated.discount;
      cgst += calculated.cgst;
      sgst += calculated.sgst;
      igst += calculated.igst;
    }
    subtotal = this.money(subtotal); discount = this.money(discount); cgst = this.money(cgst); sgst = this.money(sgst); igst = this.money(igst);
    const taxable = this.money(subtotal - discount);
    return { subtotal, discount, taxable, cgst, sgst, igst, total: this.money(taxable + cgst + sgst + igst) };
  }

  private calculateInvoiceLine(line: FormGroup): {
    subtotal: number; discount: number; cgst: number; sgst: number; igst: number; tax: number; total: number;
  } {
    const raw = line.getRawValue();
    const subtotal = this.money(Math.max(0, Number(raw['quantity'] || 0) * Number(raw['unitRate'] || 0)));
    const discount = this.money(Math.max(0, Number(raw['discountAmount'] || 0)));
    const taxable = this.money(subtotal - discount);
    const rule = this.taxRules().find(item => item.id === raw['taxRuleId']);
    const rates = this.resolveTaxRates(rule, this.invoiceForm.controls.placeOfSupply.value || '');
    const components = this.calculateTaxComponents(taxable, rates);
    return {
      subtotal,
      discount,
      cgst: components.cgst,
      sgst: components.sgst,
      igst: components.igst,
      tax: components.tax,
      total: this.money(taxable + components.tax),
    };
  }

  private calculateTaxComponents(
    taxable: number,
    rates: { cgst: number; sgst: number; igst: number },
  ): { cgst: number; sgst: number; igst: number; tax: number } {
    const cgst = this.money(taxable * rates.cgst / 100);
    const sgst = this.money(taxable * rates.sgst / 100);
    const igst = this.money(taxable * rates.igst / 100);
    return { cgst, sgst, igst, tax: this.money(cgst + sgst + igst) };
  }

  private resolveTaxRates(rule: BillingTaxRule | undefined, placeOfSupply: string): { cgst: number; sgst: number; igst: number } {
    if (!rule) return { cgst: 0, sgst: 0, igst: 0 };
    const sellerState = this.dashboard()?.sellerStateCode?.trim().toLocaleUpperCase();
    const sameState = !!sellerState && sellerState === placeOfSupply.trim().toLocaleUpperCase();
    return sameState
      ? { cgst: rule.centralTaxPercentage, sgst: rule.stateTaxPercentage, igst: 0 }
      : { cgst: 0, sgst: 0, igst: rule.integratedTaxPercentage };
  }

  applyInvoiceDefaultTaxRule(): void {
    const id = this.invoiceForm.controls.taxRuleId.value || '';
    for (const line of this.invoiceLines.controls) line.patchValue({ taxRuleId: id });
  }

  moneyEntries(values: Record<string, number>): { currency: string; amount: number }[] {
    return Object.entries(values).map(([currency, amount]) => ({ currency, amount }));
  }

  formatMoney(value: number, currency = 'INR'): string {
    return `${Number(value || 0).toFixed(2)} ${currency}`;
  }

  statusClass(status: string): string {
    if (status === 'Approved' || status === 'Paid' || status === 'Generated') return 'status-approved';
    if (status === 'Overdue' || status === 'Cancelled') return 'status-danger';
    if (status === 'Submitted for Approval' || status === 'Partially Paid' || status === 'Sent') return 'status-pending';
    return 'status-neutral';
  }

  billingPageSummary(): string { return this.pageSummary(this.billingPage, this.billingCount); }
  invoicePageSummary(): string { return this.pageSummary(this.invoicePage, this.invoiceCount); }
  outstandingPageSummary(): string { return this.pageSummary(this.outstandingPage, this.outstandingCount); }

  closeEditor(): void {
    const destination: BillingTab = this.editorMode() === 'billing' ? 'billing'
      : this.editorMode() === 'invoice' ? 'invoices' : 'tax-rules';
    this.editingTaxRuleId = null;
    this.setTab(destination);
  }

  editorTitle(): string {
    if (this.editorMode() === 'billing') return this.editingBillingId() ? 'Edit Billing' : 'Create Billing';
    if (this.editorMode() === 'invoice') return this.editingInvoiceId() ? 'Edit Invoice' : 'Create Invoice';
    if (this.editorMode() === 'tax-rule') return this.editingTaxRuleId ? 'Edit tax rule' : 'Create tax rule';
    return '';
  }

  private createManpowerLine(jobRole = '', employeeCount = 1, workingDays = 1, unitRate = 0): FormGroup {
    return this.fb.group({
      jobRole: [jobRole, Validators.required],
      employeeCount: [employeeCount, [Validators.required, Validators.min(1)]],
      workingDays: [workingDays, [Validators.required, Validators.min(0.01)]],
      unitRate: [unitRate, [Validators.required, Validators.min(0)]],
    });
  }

  private createAdditionalLine(description = '', quantity = 1, unit = 'unit', unitRate = 0): FormGroup {
    return this.fb.group({
      description: [description, Validators.required],
      quantity: [quantity, [Validators.required, Validators.min(0.01)]],
      unit: [unit, Validators.required],
      unitRate: [unitRate, [Validators.required, Validators.min(0)]],
    });
  }

  private createInvoiceLine(serviceName = '', description = '', quantity = 1, unit = 'unit', unitRate = 0, discountAmount = 0, taxRuleId = ''): FormGroup {
    return this.fb.group({
      serviceName: [serviceName, Validators.required],
      description: [description, Validators.required],
      quantity: [quantity, [Validators.required, Validators.min(0.01)]],
      unit: [unit, Validators.required],
      unitRate: [unitRate, [Validators.required, Validators.min(0)]],
      discountAmount: [discountAmount, [Validators.required, Validators.min(0)]],
      taxRuleId: [taxRuleId],
    });
  }

  addManpowerLine(): void { this.manpowerLines.push(this.createManpowerLine()); }
  addAdditionalLine(): void { this.additionalLines.push(this.createAdditionalLine()); }
  addInvoiceLine(): void { this.invoiceLines.push(this.createInvoiceLine()); }
  removeLine(array: FormArray, index: number): void { array.removeAt(index); }

  private resetLines(array: FormArray, line?: FormGroup): void {
    while (array.length) array.removeAt(array.length - 1);
    if (line) array.push(line);
  }

  private loadInitialDashboard(): void {
    this.api.getDashboard().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: value => this.dashboard.set(value),
      error: error => this.handleError(error, 'Could not refresh billing dashboard.'),
    });
  }

  private afterBillingSave(billing: BillingDetail): void {
    this.editorMode.set(null);
    this.selectedBilling.set(billing);
    this.tab.set('billing');
    this.loadBillings(this.billingPage);
    this.loadInitialDashboard();
  }

  private runSaving<T>(request: import('rxjs').Observable<T>, onSuccess: (value: T) => void): void {
    this.saving.set(true);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: value => { this.saving.set(false); onSuccess(value); },
      error: error => { this.saving.set(false); this.handleError(error, 'The operation could not be completed.'); },
    });
  }

  private handleError(error: { error?: { detail?: string; title?: string }; message?: string }, fallback: string): void {
    this.loading.set(false);
    const message = error?.error?.detail || error?.error?.title || error?.message || fallback;
    this.loadError.set(message);
    this.notifications.error(message);
  }

  private pageSummary(page: number, total: number): string {
    if (!total) return 'Showing 0 records';
    return `Showing ${(page - 1) * this.pageSize + 1}–${Math.min(page * this.pageSize, total)} of ${total}`;
  }

  private money(value: number): number { return Math.round((value + Number.EPSILON) * 100) / 100; }
  private today(): string { return new Date().toISOString().slice(0, 10); }
}
