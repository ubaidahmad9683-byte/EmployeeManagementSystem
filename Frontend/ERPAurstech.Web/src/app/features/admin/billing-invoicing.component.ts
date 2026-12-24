import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import {
  BillingClientOption,
  BillingSummary,
  InvoiceDetail,
  InvoiceDraftInput,
  InvoiceLineInput,
  InvoiceSummary,
} from '../../core/billing-invoicing.service';
import { BillingInvoicingService } from '../../core/billing-invoicing.service';

interface InvoiceEditorLine {
  serviceName: string;
  description: string;
  quantity: number;
  unitRate: number;
}

@Component({
  selector: 'app-billing-invoicing',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule],
  templateUrl: './billing-invoicing.component.html',
  styleUrl: './billing-invoicing.component.scss',
})
export class BillingInvoicingComponent implements OnInit {
  private readonly api = inject(BillingInvoicingService);
  private readonly destroyRef = inject(DestroyRef);

  readonly clients = signal<BillingClientOption[]>([]);
  readonly approvedBillings = signal<BillingSummary[]>([]);
  readonly invoices = signal<InvoiceSummary[]>([]);
  readonly selectedInvoice = signal<InvoiceDetail | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly showForm = signal(true);
  readonly totalCount = signal(0);
  readonly page = signal(1);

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
  readonly pageSize = 8;

  ngOnInit(): void {
    this.updateDueDate();
    this.loadOptions();
    this.loadInvoices();
  }

  get totalAmount(): number {
    return this.lines.reduce((sum, line) => sum + Number(line.quantity || 0) * Number(line.unitRate || 0), 0);
  }

  loadOptions(): void {
    this.api.getClients().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: clients => this.clients.set(clients.map(client => this.normalizeClient(client))),
      error: error => this.setError(error, 'Client options could not be loaded.'),
    });
    this.api.getBillings(1, 100, '', '', '', 'newest')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: result => this.approvedBillings.set(result.items.filter(billing => billing.status === 'Approved')),
        error: error => this.setError(error, 'Approved billing records could not be loaded.'),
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

  createInvoice(): void {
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
      next: () => {
        this.saving.set(false);
        this.showForm.set(false);
        this.selectedBillingId = '';
        this.lines = [this.emptyLine()];
        this.loadInvoices(1);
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
