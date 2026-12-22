export interface ClientProfile {
  clientId: string;
  clientCode: string;
  companyName: string;
  contactPersonName: string;
  mobileNumber: string;
  email: string;
  companyAddress: string;
  gstNumber: string | null;
  businessCategory: string | null;
  registrationStatus: string;
  updatedAt: string | null;
}

export interface ClientProfileUpdate {
  contactPersonName: string;
  mobileNumber: string;
  companyAddress: string;
}

export interface ClientRequirement {
  id: string;
  jobRole: string;
  description: string | null;
  requiredCount: number;
  requiredExperienceYears: number | null;
  workLocation: string;
  joiningDate: string | null;
  shiftDetails: string | null;
  status: string;
  submittedAt: string;
}

export interface ClientRequirementRequest {
  jobRole: string;
  description: string | null;
  requiredCount: number;
  requiredExperienceYears: number | null;
  workLocation: string;
  joiningDate: string | null;
  shiftDetails: string | null;
}

export interface ClientInvoice {
  invoiceId: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  currencyCode: string;
  totalAmount: number;
  paidAmount: number;
  status: string;
}

export interface ClientBilling {
  id: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  createdAt: string;
}

export interface ClientSafetySlip {
  safetySlipId: string;
  postTitle: string;
  postDetails: string | null;
  slipNumber: string;
  documentDate: string;
  approvalStatus: string;
  createdAt: string;
  documentAvailable: boolean;
}

export interface ClientPerformanceDetail {
  performanceSheetId: string;
  parameterName: string;
  rating: number;
  comments: string | null;
}

export interface ClientPerformance {
  id: string;
  employeeId: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  managerComments: string | null;
  createdAt: string;
  details: ClientPerformanceDetail[];
}

export interface ClientReferral {
  id: string;
  category: string;
  referredName: string;
  referredContact: string | null;
  details: string | null;
  status: string;
  submittedAt: string;
  reviewedAt: string | null;
}

export interface ClientReferralRequest {
  category: string;
  referredName: string;
  referredContact: string | null;
  details: string | null;
}
