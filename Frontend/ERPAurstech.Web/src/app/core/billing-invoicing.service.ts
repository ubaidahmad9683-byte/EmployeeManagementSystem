import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';

export interface BillingDashboard {
  draftBillings: number;
  awaitingApproval: number;
  approvedBillings: number;
  issuedInvoices: number;
  overdueInvoices: number;
  paidInvoices: number;
  partiallyPaidInvoices: number;
  pendingInvoices: number;
  outstandingByCurrency: Record<string, number>;
  sellerStateCode: string;
}

export interface BillingClientOption {
  id: string;
  companyName: string;
  companyAddress: string;
  gstNumber: string | null;
}

export interface BillingProjectOption {
  id: string;
  projectCode: string;
  projectName: string;
  clientId: string;
}

export interface BillingTaxRule {
  id: string;
  code: string;
  name: string;
  centralTaxPercentage: number;
  stateTaxPercentage: number;
  integratedTaxPercentage: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  isActive: boolean;
}

export interface BillingLineInput {
  lineType: 'Manpower' | 'Additional';
  jobRole: string | null;
  employeeCount: number | null;
  workingDays: number | null;
  description: string;
  quantity: number;
  unit: string;
  unitRate: number;
}

export interface BillingLine {
  id: string;
  lineType: 'Manpower' | 'Additional';
  jobRole: string | null;
  employeeCount: number | null;
  workingDays: number | null;
  description: string;
  quantity: number;
  unit: string;
  unitRate: number;
  discountAmount: number;
  lineAmount: number;
}

export interface BillingDraftInput {
  clientId: string;
  periodStart: string;
  periodEnd: string;
  billingDate: string;
  currencyCode: string;
  serviceDetails: string;
  serviceDescription: string;
  placeOfSupply: string;
  discountType: 'Percentage' | 'Fixed';
  discountValue: number;
  taxRuleId: string | null;
  lines: BillingLineInput[];
  projectId?: string | null;
  employeeId?: string | null;
  manpowerRequirementId?: string | null;
}

export interface BillingSummary {
  id: string;
  billingNumber: string;
  clientId: string;
  clientName: string;
  clientLocation: string;
  periodStart: string;
  periodEnd: string;
  billingDate: string;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  grandTotal: number;
  currencyCode: string;
  status: string;
}

export interface BillingDetail extends BillingSummary {
  serviceDetails: string;
  serviceDescription: string;
  placeOfSupply: string;
  discountType: 'Percentage' | 'Fixed';
  discountValue: number;
  taxRuleId: string | null;
  taxRuleName: string | null;
  createdAt: string;
  lines: BillingLine[];
}

export interface InvoiceLineInput {
  serviceName: string;
  description: string;
  quantity: number;
  unit: string;
  unitRate: number;
  discountAmount: number;
  taxRuleId: string | null;
}

export interface InvoiceDraftInput {
  billingRecordId: string;
  invoiceDate: string;
  dueDate: string;
  currencyCode: string;
  placeOfSupply: string;
  invoiceType: string;
  taxRuleId: string | null;
  lines: InvoiceLineInput[] | null;
}

export interface InvoiceLine {
  id: string;
  serviceName: string;
  description: string;
  quantity: number;
  unit: string;
  unitRate: number;
  discountAmount: number;
  taxRuleId: string | null;
  taxRuleName: string | null;
  taxRate: number;
  lineSubtotal: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTax: number;
  lineTotal: number;
}

export interface InvoicePayment {
  id: string;
  amount: number;
  paymentDate: string;
  method: string | null;
  referenceNumber: string | null;
  notes: string | null;
}

export interface InvoiceSummary {
  id: string;
  invoiceNumber: string;
  clientId: string;
  clientName: string;
  billingRecordId: string | null;
  billingNumber: string | null;
  invoiceDate: string;
  dueDate: string;
  currencyCode: string;
  totalAmount: number;
  paidAmount: number;
  balanceAmount: number;
  status: string;
}

export interface InvoiceDetail extends InvoiceSummary {
  clientAddress: string;
  clientGstNumber: string | null;
  periodStart: string;
  periodEnd: string;
  placeOfSupply: string;
  invoiceType: string;
  taxRuleId: string | null;
  subtotal: number;
  discountTotal: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  taxTotal: number;
  amountInWords: string;
  taxRuleName: string | null;
  lines: InvoiceLine[];
  payments: InvoicePayment[];
}

export interface OutstandingItem {
  invoiceId: string;
  invoiceNumber: string;
  clientId: string;
  clientName: string;
  dueDate: string;
  currencyCode: string;
  invoiceAmount: number;
  paidAmount: number;
  balanceAmount: number;
  status: string;
}

export interface PagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
}

export interface ManpowerOption {
  id: string;
  title: string;
  clientName: string | null;
  location: string | null;
  status: string;
}

export interface PaymentInput {
  amount: number;
  paymentDate: string;
  method: 'Cash' | 'Bank Transfer' | 'UPI' | 'Cheque' | 'Other';
  referenceNumber: string;
  remarks: string;
}

export interface PaymentResult {
  id: string;
  invoiceId: string;
  amount: number;
  paymentDate: string;
  method: string;
  referenceNumber: string | null;
  remarks: string | null;
  balanceAmount: number;
  invoiceStatus: string;
}

export interface InvoiceAuditEvent {
  id: string;
  actorUserId: string | null;
  action: string;
  entityName: string;
  entityId: string;
  occurredAt: string;
  correlationId: string | null;
  changes: string | null;
}

export interface RevenueTrendEntry {
  year: number;
  month: number;
  currencyCode: string;
  invoicedTotal: number;
  paymentsReceived: number;
}

@Injectable({ providedIn: 'root' })
export class BillingInvoicingService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/admin';

  getDashboard(): Observable<BillingDashboard> {
    return this.http.get<BillingDashboard>(`${this.baseUrl}/billing/dashboard`);
  }

  getClients(): Observable<BillingClientOption[]> {
    return this.http.get<BillingClientOption[]>(`${this.baseUrl}/billing/clients`);
  }

  getProjectsForClient(clientId: string): Observable<BillingProjectOption[]> {
    return this.http.get<BillingProjectOption[]>(`${this.baseUrl}/projects`, {
      params: { clientId },
    });
  }

  getManpowerOptions(): Observable<ManpowerOption[]> {
    return this.http.get<ManpowerOption[] | PagedResult<ManpowerOption>>(
      `${this.baseUrl}/manpower`,
    ).pipe(map(value => Array.isArray(value) ? value : value.items));
  }

  getTaxRules(activeOnly = true): Observable<BillingTaxRule[]> {
    return this.http.get<BillingTaxRule[]>(`${this.baseUrl}/billing/tax-rules`, {
      params: { activeOnly },
    });
  }

  createTaxRule(input: Omit<BillingTaxRule, 'id'>): Observable<BillingTaxRule> {
    return this.http.post<BillingTaxRule>(`${this.baseUrl}/billing/tax-rules`, input);
  }

  updateTaxRule(id: string, input: Omit<BillingTaxRule, 'id'>): Observable<BillingTaxRule> {
    return this.http.put<BillingTaxRule>(`${this.baseUrl}/billing/tax-rules/${encodeURIComponent(id)}`, input);
  }

  getBillings(
    page: number,
    pageSize: number,
    search: string,
    status: string,
    clientId: string,
    sortBy: string,
  ): Observable<PagedResult<BillingSummary>> {
    return this.http.get<PagedResult<BillingSummary>>(`${this.baseUrl}/billing`, {
      params: this.buildListParams(page, pageSize, search, status, clientId, sortBy),
    });
  }

  getBilling(id: string): Observable<BillingDetail> {
    return this.http.get<BillingDetail>(`${this.baseUrl}/billing/${encodeURIComponent(id)}`);
  }

  createBilling(input: BillingDraftInput): Observable<BillingDetail> {
    return this.http.post<BillingDetail>(`${this.baseUrl}/billing`, input);
  }

  updateBilling(id: string, input: BillingDraftInput): Observable<BillingDetail> {
    return this.http.put<BillingDetail>(`${this.baseUrl}/billing/${encodeURIComponent(id)}`, input);
  }

  billingAction(id: string, action: 'submit' | 'approve' | 'cancel'): Observable<BillingDetail> {
    return this.http.post<BillingDetail>(
      `${this.baseUrl}/billing/${encodeURIComponent(id)}/actions/${action}`,
      {},
    );
  }

  downloadBilling(billingId: string): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/billing/${encodeURIComponent(billingId)}/pdf`, {
      responseType: 'blob',
    });
  }

  getInvoices(
    page: number,
    pageSize: number,
    search: string,
    status: string,
    clientId: string,
    sortBy: string,
    fromDate = '',
    toDate = '',
  ): Observable<PagedResult<InvoiceSummary>> {
    let params = this.buildListParams(page, pageSize, search, status, clientId, sortBy);
    if (fromDate) params = params.set('fromDate', fromDate);
    if (toDate) params = params.set('toDate', toDate);
    return this.http.get<PagedResult<InvoiceSummary>>(`${this.baseUrl}/invoices`, {
      params,
    });
  }

  getInvoice(id: string): Observable<InvoiceDetail> {
    return this.http.get<InvoiceDetail>(`${this.baseUrl}/invoices/${encodeURIComponent(id)}`);
  }

  createInvoice(input: InvoiceDraftInput): Observable<InvoiceDetail> {
    return this.http.post<InvoiceDetail>(`${this.baseUrl}/invoices`, input);
  }

  updateInvoice(id: string, input: InvoiceDraftInput): Observable<InvoiceDetail> {
    return this.http.put<InvoiceDetail>(`${this.baseUrl}/invoices/${encodeURIComponent(id)}`, input);
  }

  invoiceAction(id: string, action: 'generate' | 'send' | 'cancel'): Observable<InvoiceDetail> {
    return this.http.post<InvoiceDetail>(
      `${this.baseUrl}/invoices/${encodeURIComponent(id)}/actions/${action}`,
      {},
    );
  }

  getPayments(invoiceId: string): Observable<InvoicePayment[]> {
    return this.http.get<InvoicePayment[]>(
      `${this.baseUrl}/invoices/${encodeURIComponent(invoiceId)}/payments`,
    );
  }

  getInvoiceHistory(invoiceId: string): Observable<InvoiceAuditEvent[]> {
    return this.http.get<InvoiceAuditEvent[]>(
      `${this.baseUrl}/invoices/${encodeURIComponent(invoiceId)}/history`,
    );
  }

  recordPayment(invoiceId: string, input: PaymentInput): Observable<PaymentResult> {
    return this.http.post<PaymentResult>(
      `${this.baseUrl}/invoices/${encodeURIComponent(invoiceId)}/payments`,
      input,
    );
  }

  getOutstanding(page: number, pageSize: number, search: string): Observable<PagedResult<OutstandingItem>> {
    let params = new HttpParams().set('page', page).set('pageSize', pageSize);
    if (search.trim()) params = params.set('search', search.trim());
    return this.http.get<PagedResult<OutstandingItem>>(`${this.baseUrl}/reports/outstanding`, { params });
  }

  getRevenueTrend(months = 12, year?: number): Observable<RevenueTrendEntry[]> {
    let params = new HttpParams().set('months', months);
    if (year) params = params.set('year', year);
    return this.http.get<RevenueTrendEntry[]>(`${this.baseUrl}/reports/revenue-trend`, { params });
  }

  downloadInvoice(invoiceId: string): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/invoices/${encodeURIComponent(invoiceId)}/pdf`, {
      responseType: 'blob',
    });
  }

  downloadPaymentReceipt(invoiceId: string, paymentId: string): Observable<Blob> {
    return this.http.get(
      `${this.baseUrl}/invoices/${encodeURIComponent(invoiceId)}/payments/${encodeURIComponent(paymentId)}/receipt`,
      { responseType: 'blob' },
    );
  }

  private buildListParams(
    page: number,
    pageSize: number,
    search: string,
    status: string,
    clientId: string,
    sortBy: string,
  ): HttpParams {
    let params = new HttpParams().set('page', page).set('pageSize', pageSize).set('sortBy', sortBy);
    if (search.trim()) params = params.set('search', search.trim());
    if (status) params = params.set('status', status);
    if (clientId) params = params.set('clientId', clientId);
    return params;
  }
}
