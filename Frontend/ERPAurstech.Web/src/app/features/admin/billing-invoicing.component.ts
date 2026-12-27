import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, TemplateRef, ViewChild, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import {
  BillingClientOption,
  BillingDashboard,
  BillingProjectOption,
  BillingSummary,
  BillingTaxRule,
  InvoiceDetail,
  InvoiceDraftInput,
  InvoiceLineInput,
  InvoiceSummary,
  ManpowerOption,
} from '../../core/billing-invoicing.service';
import { BillingInvoicingService } from '../../core/billing-invoicing.service';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { EmployeeSummary } from '../../core/employee-crm.models';
import { AppDateInputComponent } from '../../core/app-date-input.component';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';

interface InvoiceEditorLine {
  serviceName: string;
  description: string;
  quantity: number;
  unitRate: number;
}

@Component({
  selector: 'app-billing-invoicing',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatDialogModule, MatIconModule, AppDateInputComponent, SearchableDropdownModule],
  templateUrl: './billing-invoicing.component.html',
  styleUrl: './billing-invoicing.component.scss',
})
export class BillingInvoicingComponent implements OnInit {
  @ViewChild('createBillingDialog') private createBillingDialog!: TemplateRef<unknown>;
  @ViewChild('generateInvoiceDialog') private generateInvoiceDialog!: TemplateRef<unknown>;

  private readonly api = inject(BillingInvoicingService);
  private readonly employeeApi = inject(EmployeeCrmService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  private createBillingDialogRef: MatDialogRef<unknown> | null = null;
  private generateInvoiceDialogRef: MatDialogRef<unknown> | null = null;

  readonly clients = signal<BillingClientOption[]>([]);
  readonly approvedBillings = signal<BillingSummary[]>([]);
  readonly billingProjects = signal<BillingProjectOption[]>([]);
  readonly invoices = signal<InvoiceSummary[]>([]);
  readonly taxRules = signal<BillingTaxRule[]>([]);
  readonly employees = signal<EmployeeSummary[]>([]);
  readonly manpowerOptions = signal<ManpowerOption[]>([]);
  readonly dashboard = signal<BillingDashboard | null>(null);
  readonly totalBillingAmount = signal(0);
  readonly paidInvoiceAmount = signal(0);
  readonly pendingInvoiceAmount = signal(0);
  readonly overdueInvoiceAmount = signal(0);
  readonly selectedInvoice = signal<InvoiceDetail | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly loadingBillingProjects = signal(false);
  readonly billingProjectsLoadFailed = signal(false);
  readonly error = signal('');
  readonly showGenerateInvoice = signal(false);
  readonly showCreateBilling = signal(false);
  readonly totalCount = signal(0);
  readonly page = signal(1);
  private billingProjectRequestId = 0;

  search = '';
  clientId = '';
  status = '';
  fromDate = '';
  toDate = '';
  selectedBillingId = '';
  invoiceDate = this.today();
  dueDate = '';
  paymentTermsDays = 15;
  lines: InvoiceEditorLine[] = [this.emptyLine()];
  billingClientId = '';
  billingProjectId = '';
  billingPeriodStart = '';
  billingPeriodEnd = '';
  billingDate = this.today();
  billingCurrencyCode = 'INR';
  billingServiceDescription = '';
  billingDiscountType: 'Percentage' | 'Fixed' = 'Fixed';
  billingDiscountValue = 0;
  billingTaxRuleId = '';
  billingEmployeeId = '';
  billingManpowerRequirementId = '';
  billingJobRole = '';
  billingEmployeeCount = 1;
  billingWorkingDays = 1;
  billingQuantity = 1;
  billingUnit = 'Unit';
  billingUnitRate = 0;
  readonly pageSize = 8;

  ngOnInit(): void {
    this.updateDueDate();
    this.loadOptions();
    this.loadInvoices();
    this.loadSummaryAmounts();
  }

  private loadSummaryAmounts(): void {
    this.api.getBillings(1, 1000, '', '', '', 'newest')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: result => this.totalBillingAmount.set(
          result.items.reduce((sum, billing) => sum + Number(billing.grandTotal || 0), 0),
        ),
      });
    this.api.getInvoices(1, 1000, '', '', '', 'invoiceDate')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: result => {
          const items = result.items;
          this.paidInvoiceAmount.set(items
            .filter(invoice => invoice.status === 'Paid')
            .reduce((sum, invoice) => sum + Number(invoice.totalAmount || 0), 0));
          this.pendingInvoiceAmount.set(items
            .filter(invoice => ['Pending', 'Generated', 'Sent', 'Partially Paid'].includes(invoice.status))
            .reduce((sum, invoice) => sum + Number(invoice.balanceAmount ?? invoice.totalAmount ?? 0), 0));
          this.overdueInvoiceAmount.set(items
            .filter(invoice => invoice.status === 'Overdue')
            .reduce((sum, invoice) => sum + Number(invoice.balanceAmount ?? invoice.totalAmount ?? 0), 0));
        },
      });
  }

  get totalAmount(): number {
    return this.lines.reduce((sum, line) => sum + Number(line.quantity || 0) * Number(line.unitRate || 0), 0);
  }

  loadOptions(): void {
    this.api.getDashboard().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: dashboard => this.dashboard.set(dashboard),
      error: () => this.dashboard.set(null),
    });
    this.api.getClients().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: clients => this.clients.set(clients.map(client => this.normalizeClient(client))),
      error: error => this.setError(error, 'Client options could not be loaded.'),
    });
    this.api.getTaxRules(true).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: rules => this.taxRules.set(rules),
      error: () => this.taxRules.set([]),
    });
    this.employeeApi.searchEmployees('', '', 1, 100).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => this.employees.set(result.items || []),
      error: () => this.employees.set([]),
    });
    this.api.getManpowerOptions().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: items => this.manpowerOptions.set(items),
      error: () => this.manpowerOptions.set([]),
    });
    this.api.getBillings(1, 100, '', '', '', 'newest')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: result => this.approvedBillings.set(
          result.items.filter(billing => billing.status !== 'Cancelled'),
        ),
        error: error => this.setError(error, 'Billing records could not be loaded.'),
      });
  }

  loadInvoices(page = 1): void {
    this.loading.set(true);
    this.error.set('');
    this.api.getInvoices(
      page, this.pageSize, this.search, this.status, this.clientId, 'newest', this.fromDate, this.toDate,
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => {
        this.invoices.set(result.items);
        this.totalCount.set(result.totalCount);
        this.page.set(result.page);
        this.loading.set(false);
      },
      error: error => {
        this.loading.set(false);
        this.setError(error, 'Invoices could not be loaded.');
      },
    });
  }

  resetFilters(): void {
    this.search = '';
    this.clientId = '';
    this.status = '';
    this.fromDate = '';
    this.toDate = '';
    this.loadInvoices(1);
  }

  openGenerateInvoice(): void {
    if (this.generateInvoiceDialogRef) return;
    this.showGenerateInvoice.set(true);
    this.showCreateBilling.set(false);
    this.error.set('');
    this.generateInvoiceDialogRef = this.dialog.open(this.generateInvoiceDialog, {
      ariaLabelledBy: 'generate-invoice-dialog-title',
      panelClass: 'create-billing-dialog-panel',
      width: 'min(1100px, 96vw)',
      maxWidth: '96vw',
      maxHeight: '92vh',
      autoFocus: false,
    });
    const dialogRef = this.generateInvoiceDialogRef;
    dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.generateInvoiceDialogRef === dialogRef) this.generateInvoiceDialogRef = null;
      this.showGenerateInvoice.set(false);
    });
  }

  openCreateBilling(): void {
    if (this.createBillingDialogRef) return;
    this.showCreateBilling.set(true);
    this.showGenerateInvoice.set(false);
    this.error.set('');
    this.createBillingDialogRef = this.dialog.open(this.createBillingDialog, {
      ariaLabelledBy: 'create-billing-dialog-title',
      panelClass: 'create-billing-dialog-panel',
      width: 'min(1100px, 96vw)',
      maxWidth: '96vw',
      maxHeight: '92vh',
      autoFocus: false,
    });
    const dialogRef = this.createBillingDialogRef;
    dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.createBillingDialogRef === dialogRef) this.createBillingDialogRef = null;
      this.showCreateBilling.set(false);
    });
  }

  onBillingClientChange(clientId: string): void {
    this.billingClientId = clientId;
    this.billingProjectId = '';
    this.billingProjects.set([]);
    this.loadingBillingProjects.set(false);
    this.billingProjectsLoadFailed.set(false);
    this.error.set('');

    const requestId = ++this.billingProjectRequestId;
    if (!clientId) return;

    this.loadingBillingProjects.set(true);
    this.api.getProjectsForClient(clientId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: projects => {
        if (requestId !== this.billingProjectRequestId) return;
        this.billingProjects.set(projects);
        this.billingProjectsLoadFailed.set(false);
        if (projects.length === 1) this.billingProjectId = projects[0].id;
        this.loadingBillingProjects.set(false);
      },
      error: error => {
        if (requestId !== this.billingProjectRequestId) return;
        this.loadingBillingProjects.set(false);
        this.billingProjectsLoadFailed.set(true);
        this.setError(error, 'Projects for the selected client could not be loaded.');
      },
    });
  }

  closeBillingForms(): void {
    this.createBillingDialogRef?.close();
    this.createBillingDialogRef = null;
    this.generateInvoiceDialogRef?.close();
    this.generateInvoiceDialogRef = null;
    this.showCreateBilling.set(false);
    this.showGenerateInvoice.set(false);
  }

  resetBillingForm(): void {
    this.billingProjectRequestId++;
    this.billingClientId = '';
    this.billingProjectId = '';
    this.billingProjects.set([]);
    this.loadingBillingProjects.set(false);
    this.billingProjectsLoadFailed.set(false);
    this.billingPeriodStart = '';
    this.billingPeriodEnd = '';
    this.billingDate = this.today();
    this.billingCurrencyCode = 'INR';
    this.billingServiceDescription = '';
    this.billingDiscountType = 'Fixed';
    this.billingDiscountValue = 0;
    this.billingTaxRuleId = '';
    this.billingEmployeeId = '';
    this.billingManpowerRequirementId = '';
    this.billingJobRole = '';
    this.billingEmployeeCount = 1;
    this.billingWorkingDays = 1;
    this.billingQuantity = 1;
    this.billingUnit = 'Unit';
    this.billingUnitRate = 0;
    this.error.set('');
  }

  get billingSubtotal(): number {
    return Number(this.billingQuantity || 0) * Number(this.billingUnitRate || 0);
  }

  get billingDiscountAmount(): number {
    if (this.billingDiscountType === 'Percentage') {
      return this.billingSubtotal * Math.min(100, Math.max(0, Number(this.billingDiscountValue || 0))) / 100;
    }
    return Math.min(this.billingSubtotal, Math.max(0, Number(this.billingDiscountValue || 0)));
  }

  get billingTaxAmount(): number {
    const rule = this.taxRules().find(item => item.id === this.billingTaxRuleId);
    if (!rule) return 0;
    const taxable = this.billingSubtotal - this.billingDiscountAmount;
    const rate = Number(rule.integratedTaxPercentage || 0)
      || Number(rule.centralTaxPercentage || 0) + Number(rule.stateTaxPercentage || 0);
    return taxable * rate / 100;
  }

  get billingGrandTotal(): number {
    return this.billingSubtotal - this.billingDiscountAmount + this.billingTaxAmount;
  }

  saveBilling(): void {
    if (
      !this.billingClientId ||
      !this.billingPeriodStart ||
      !this.billingPeriodEnd ||
      this.billingPeriodEnd < this.billingPeriodStart ||
      !this.billingDate ||
      !this.billingServiceDescription.trim() ||
      this.billingQuantity <= 0 ||
      this.billingUnitRate < 0
    ) {
      this.error.set('Complete the required billing fields, dates, description, quantity, and rate.');
      return;
    }

    const client = this.clients().find(item => item.id === this.billingClientId);
    const selectedProject = this.billingProjects().find(project =>
      project.id === this.billingProjectId && project.clientId === this.billingClientId,
    );
    if (this.billingProjectId && !selectedProject) {
      this.error.set('Select a project belonging to the selected client.');
      return;
    }
    const manpower = this.manpowerOptions().find(item => item.id === this.billingManpowerRequirementId);
    const employee = this.employees().find(item => item.id === this.billingEmployeeId);
    const serviceDescription = [
      selectedProject ? `Project: ${selectedProject.projectName}` : '',
      manpower ? `Manpower: ${manpower.title}` : '',
      employee ? `Employee: ${employee.fullName}` : '',
      this.billingJobRole ? `Role: ${this.billingJobRole}` : '',
      this.billingServiceDescription.trim(),
    ].filter(Boolean).join(' | ');

    this.saving.set(true);
    this.error.set('');
    this.api.createBilling({
      clientId: this.billingClientId,
      periodStart: this.billingPeriodStart,
      periodEnd: this.billingPeriodEnd,
      billingDate: this.billingDate,
      currencyCode: this.billingCurrencyCode || 'INR',
      serviceDetails: selectedProject?.projectName || 'Billing services',
      serviceDescription,
      placeOfSupply: client?.companyAddress || '',
      discountType: this.billingDiscountType,
      discountValue: Number(this.billingDiscountValue || 0),
      taxRuleId: this.billingTaxRuleId || null,
      projectId: selectedProject?.id || null,
      employeeId: this.billingEmployeeId || null,
      manpowerRequirementId: this.billingManpowerRequirementId || null,
      lines: [{
        lineType: this.billingEmployeeId || this.billingManpowerRequirementId ? 'Manpower' : 'Additional',
        jobRole: this.billingJobRole || null,
        employeeCount: this.billingEmployeeCount > 0 ? Number(this.billingEmployeeCount) : null,
        workingDays: this.billingWorkingDays > 0 ? Number(this.billingWorkingDays) : null,
        description: this.billingServiceDescription.trim(),
        quantity: Number(this.billingQuantity),
        unit: this.billingUnit || 'Unit',
        unitRate: Number(this.billingUnitRate),
      }],
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saving.set(false);
        this.createBillingDialogRef?.close();
        this.createBillingDialogRef = null;
        this.showCreateBilling.set(false);
        this.resetBillingForm();
        this.loadOptions();
        this.loadInvoices(1);
      },
      error: error => {
        this.saving.set(false);
        this.setError(error, 'The billing record could not be saved.');
      },
    });
  }

  generateInvoice(generate = false): void {
    this.createInvoice(generate);
  }

  createInvoice(generate = false): void {
    const billing = this.approvedBillings().find(item => item.id === this.selectedBillingId);
    const validLines = this.lines.filter(line =>
      line.serviceName.trim() && line.description.trim() && line.quantity > 0 && line.unitRate >= 0,
    );
    if (!billing || !this.invoiceDate || !this.dueDate || this.dueDate < this.invoiceDate || !validLines.length) {
      this.error.set('Select an approved billing, valid dates, and at least one complete invoice item.');
      return;
    }

    const client = this.clients().find(item => item.id === billing.clientId);
    const input: InvoiceDraftInput = {
      billingRecordId: billing.id,
      invoiceDate: this.invoiceDate,
      dueDate: this.dueDate,
      currencyCode: billing.currencyCode || 'INR',
      placeOfSupply: billing.clientLocation || '',
      invoiceType: 'Tax Invoice',
      taxRuleId: null,
      lines: validLines.map<InvoiceLineInput>(line => ({
        serviceName: line.serviceName.trim(),
        description: line.description.trim(),
        quantity: Number(line.quantity),
        unit: 'Unit',
        unitRate: Number(line.unitRate),
        discountAmount: 0,
        taxRuleId: null,
      })),
    };
    if (!client) {
      this.error.set('The selected billing record is not linked to a registered client.');
      return;
    }

    this.saving.set(true);
    this.error.set('');
    this.api.createInvoice(input).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: invoice => {
        this.saving.set(false);
        this.generateInvoiceDialogRef?.close();
        this.generateInvoiceDialogRef = null;
        this.showGenerateInvoice.set(false);
        this.selectedBillingId = '';
        this.lines = [this.emptyLine()];
        this.loadInvoices(1);
        if (generate) {
          this.api.invoiceAction(invoice.id, 'generate').pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: generated => {
              this.openInvoice(generated.id);
              this.loadInvoices(1);
            },
            error: error => this.setError(error, 'The invoice could not be generated.'),
          });
        } else {
          this.openInvoice(invoice.id);
        }
      },
      error: error => {
        this.saving.set(false);
        this.setError(error, 'The invoice could not be saved.');
      },
    });
  }

  addLine(): void {
    this.lines = [...this.lines, this.emptyLine()];
  }

  removeLine(index: number): void {
    if (this.lines.length > 1) this.lines = this.lines.filter((_, lineIndex) => lineIndex !== index);
  }

  openInvoice(id: string): void {
    this.error.set('');
    this.api.getInvoice(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: invoice => this.selectedInvoice.set(this.normalizeInvoice(invoice)),
      error: error => this.setError(error, 'Invoice details could not be loaded.'),
    });
  }

  downloadInvoice(invoice: InvoiceSummary): void {
    this.api.downloadInvoice(invoice.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: file => this.saveBlob(file, `${invoice.invoiceNumber}.pdf`),
      error: error => this.setError(error, 'The invoice PDF could not be downloaded.'),
    });
  }

  printInvoice(invoiceId?: string): void {
    if (!invoiceId) {
      window.print();
      return;
    }
    this.api.getInvoice(invoiceId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: invoice => {
        this.selectedInvoice.set(this.normalizeInvoice(invoice));
        requestAnimationFrame(() => window.print());
      },
      error: error => this.setError(error, 'Invoice details could not be loaded for printing.'),
    });
  }

  statusClass(status: string): string {
    return status.toLowerCase().replace(/\s+/g, '-');
  }

  clientName(clientId: string): string {
    return this.clients().find(client => client.id === clientId)?.companyName || 'Client';
  }

  money(amount: number, currency = 'INR'): string {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: currency || 'INR',
      maximumFractionDigits: 2,
    }).format(Number(amount) || 0);
  }

  formatDate(value: string): string {
    if (!value) return '—';
    const date = new Date(`${value.slice(0, 10)}T00:00:00`);
    return Number.isNaN(date.valueOf()) ? value : new Intl.DateTimeFormat('en-GB').format(date);
  }

  updateDueDate(): void {
    if (!this.invoiceDate) return;
    const due = new Date(`${this.invoiceDate}T00:00:00`);
    due.setDate(due.getDate() + Math.max(0, Number(this.paymentTermsDays) || 0));
    this.dueDate = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}-${String(due.getDate()).padStart(2, '0')}`;
  }

  firstPage(): boolean { return this.page() <= 1; }
  lastPage(): boolean { return this.page() * this.pageSize >= this.totalCount(); }

  private emptyLine(): InvoiceEditorLine {
    return { serviceName: '', description: '', quantity: 1, unitRate: 0 };
  }

  private today(): string {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private normalizeClient(client: BillingClientOption): BillingClientOption {
    const fields = this.fields(client);
    return {
      id: String(fields['id'] || ''),
      companyName: String(fields['companyname'] || ''),
      companyAddress: String(fields['companyaddress'] || fields['address'] || ''),
      gstNumber: fields['gstnumber'] ? String(fields['gstnumber']) : null,
    };
  }

  private normalizeInvoice(invoice: InvoiceDetail): InvoiceDetail {
    const fields = this.fields(invoice);
    return {
      ...invoice,
      id: String(fields['id'] || ''),
      invoiceNumber: String(fields['invoicenumber'] || ''),
      clientId: String(fields['clientid'] || ''),
      clientName: String(fields['clientname'] || ''),
      billingRecordId: fields['billingrecordid'] ? String(fields['billingrecordid']) : null,
      billingNumber: fields['billingnumber'] ? String(fields['billingnumber']) : null,
      invoiceDate: String(fields['invoicedate'] || ''),
      dueDate: String(fields['duedate'] || ''),
      currencyCode: String(fields['currencycode'] || 'INR'),
      subtotal: Number(fields['subtotal'] || 0),
      discountTotal: Number(fields['discounttotal'] || 0),
      cgstAmount: Number(fields['cgstamount'] || 0),
      sgstAmount: Number(fields['sgstamount'] || 0),
      igstAmount: Number(fields['igstamount'] || 0),
      totalAmount: Number(fields['totalamount'] || 0),
      paidAmount: Number(fields['paidamount'] || 0),
      balanceAmount: Number(fields['balanceamount'] || fields['totalamount'] || 0),
      status: String(fields['status'] || 'Draft'),
      placeOfSupply: String(fields['placeofsupply'] || ''),
      clientAddress: String(fields['clientaddresssnapshot'] || ''),
      clientGstNumber: fields['clientgstnumbersnapshot'] ? String(fields['clientgstnumbersnapshot']) : null,
      amountInWords: String(fields['amountinwords'] || ''),
      lines: Array.isArray(fields['lines']) ? fields['lines'] as InvoiceDetail['lines'] : [],
      payments: Array.isArray(fields['payments']) ? fields['payments'] as InvoiceDetail['payments'] : [],
    };
  }

  private fields(value: object): Record<string, unknown> {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key.toLowerCase(), item]));
  }

  private saveBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  private setError(error: unknown, fallback: string): void {
    const response = error as { error?: { detail?: string; title?: string; message?: string }; message?: string };
    this.error.set(
      response.error?.detail || response.error?.title || response.error?.message || response.message || fallback,
    );
  }
}
