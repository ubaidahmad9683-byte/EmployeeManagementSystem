export interface AdminClientDocument {
  attachmentId: string;
  documentType: string;
  fileName: string;
  mediaType: string;
  byteLength: number;
  verificationStatus: string;
  malwareScanStatus: string;
  uploadedAt: string;
}

export interface AdminClient {
  id: string;
  clientCode: string;
  userId: string | null;
  companyName: string;
  contactPersonName: string;
  mobileNumber: string;
  email: string;
  companyAddress: string;
  presentAddress: string | null;
  countryId: string | null;
  stateId: string | null;
  districtId: string | null;
  countryName?: string | null;
  stateName?: string | null;
  districtName?: string | null;
  gstNumber?: string;
  businessCategory?: string;
  registrationStatus: string;
  assignedReviewerUserId?: string | null;
  assignedReviewerName?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
  documents: AdminClientDocument[];
}

export interface AdminClientRequest {
  companyName: string;
  contactPersonName: string;
  mobileNumber: string;
  email: string;
  companyAddress: string;
  presentAddress: string;
  countryId: string;
  stateId: string;
  districtId: string;
  gstNumber: string;
  businessCategory: string;
}

export interface AdminClientDocumentUploads {
  panCard: File | null;
  aadhaarCard: File | null;
  otherDocuments: readonly File[];
}

export interface CreateAdminClientResponse {
  client: AdminClient;
}

export interface AdminClientHistory {
  action: string;
  changes?: string;
  actorUserId?: string;
  occurredAt: string;
}
