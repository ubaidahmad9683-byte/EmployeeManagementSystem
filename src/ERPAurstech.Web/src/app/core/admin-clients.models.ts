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
  userId: string;
  companyName: string;
  contactPersonName: string;
  mobileNumber: string;
  email: string;
  companyAddress: string;
  gstNumber?: string;
  businessCategory?: string;
  registrationStatus: string;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
  documents: AdminClientDocument[];
}

export interface CreateAdminClientResponse {
  client: AdminClient;
  temporaryPassword: string;
}

export interface AdminClientHistory {
  action: string;
  changes?: string;
  actorUserId?: string;
  occurredAt: string;
}
