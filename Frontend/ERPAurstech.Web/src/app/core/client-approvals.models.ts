export interface ClientApprovalDashboard {
  totalApplications?: number;
  pendingApprovals?: number;
  underReview?: number;
  documentsPending?: number;
  clarificationRequired?: number;
  approvedClients?: number;
  rejectedApplications?: number;
  inactiveClients?: number;
  recentActivities: ClientApprovalHistory[];
}

export interface ClientApprovalPage {
  items: ClientApprovalApplication[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface ClientApprovalApplication {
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
  registeredAt: string;
  createdAt?: string;
  updatedAt: string | null;
  assignedReviewerUserId: string | null;
  assignedReviewerName: string | null;
  assignedReviewerEmail: string | null;
  documents: ClientApprovalDocument[];
}

export interface ClientApprovalDocument {
  attachmentId: string;
  documentType: string;
  fileName: string;
  mediaType: string;
  byteLength: number;
  verificationStatus: string;
  verifiedByUserId: string | null;
  verifiedByName: string | null;
  verifiedAt: string | null;
  remarks: string | null;
  malwareScanStatus: string;
  uploadedAt: string;
}

export interface ClientApprovalReviewer {
  userId: string | null;
  employeeCode: string;
  displayName: string;
  email: string | null;
  hasActiveAccount: boolean;
  canBeAssigned: boolean;
}

export interface ClientApprovalHistory {
  action: string;
  actorName: string | null;
  occurredAt: string;
  remarks: string | null;
}

export interface ClientApprovalFilters {
  search?: string;
  status?: string;
  businessCategory?: string;
  reviewerUserId?: string;
  documentStatus?: string;
  registeredFrom?: string;
  registeredTo?: string;
  sortBy?: string;
  sortDescending?: boolean;
  page?: number;
  pageSize?: number;
}
