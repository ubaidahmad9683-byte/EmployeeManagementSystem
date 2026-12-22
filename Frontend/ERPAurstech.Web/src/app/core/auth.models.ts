export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  accessToken: string | null;
  expiresAtUtc: string;
  roles: string[];
  requiresPasswordSetup: boolean;
  setupToken: string | null;
}

export interface ClientOtpFlowResponse {
  flowId: string;
  message: string;
  maskedEmail: string | null;
  maskedMobile: string | null;
  expiresAtUtc: string | null;
}

export interface VerifyClientOtpRequest {
  flowId: string;
  emailOtp: string;
  mobileOtp: string;
}

export interface ClientOtpVerificationResponse {
  verified: boolean;
  message: string;
  resetToken: string | null;
}

export interface SetClientPasswordRequest {
  flowId: string;
  newPassword: string;
  confirmNewPassword: string;
  resetToken?: string;
}

export interface PasswordResetRequestResponse {
  message: string;
}

export interface CompletePasswordResetRequest {
  email: string;
  token: string;
  newPassword: string;
}

export interface RegisterClientRequest {
  companyName: string;
  contactPersonName: string;
  mobileNumber: string;
  email: string;
  password: string;
  companyAddress: string;
  gstNumber: string | null;
  businessCategory: string | null;
}

export interface SaveClientDraftRequest {
  email: string;
  password: string;
  companyName: string;
  contactPersonName: string;
  mobileNumber: string;
  companyAddress: string;
  gstNumber: string;
  businessCategory: string;
}

export interface ClientDraftResponse {
  clientCode: string;
  companyName: string;
  contactPersonName: string;
  mobileNumber: string;
  email: string;
  companyAddress: string;
  gstNumber: string | null;
  businessCategory: string | null;
  documents: ClientRegistrationDocument[];
}

export interface ClientRegistrationResponse {
  clientId: string;
  clientCode: string;
  registrationStatus: string;
}

export interface ClientRegistrationDocument {
  documentType: string;
  fileName: string;
  byteLength: number;
  verificationStatus: string;
  uploadedAt: string;
}

export interface ClientRegistrationStatusResponse {
  clientCode: string;
  companyName: string;
  registrationStatus: string;
  submittedAt: string;
  updatedAt: string | null;
  documents: ClientRegistrationDocument[];
  reviewNotes: string | null;
  history: ClientRegistrationHistory[];
}

export interface ClientRegistrationHistory {
  action: string;
  occurredAt: string;
  remarks: string | null;
}

export interface PendingClientRegistration {
  clientId: string;
  clientCode: string;
  companyName: string;
  contactPersonName: string;
  email: string;
  mobileNumber: string;
  companyAddress: string;
  gstNumber: string | null;
  businessCategory: string | null;
  registrationStatus: string;
  submittedAt: string;
  documents: ClientReviewDocument[];
}

export interface ClientReviewDocument {
  attachmentId: string;
  documentType: string;
  fileName: string;
  mediaType: string;
  byteLength: number;
  verificationStatus: string;
  malwareScanStatus: string;
  uploadedAt: string;
}

export interface ClientDraftResumeRequest {
  email: string;
  password: string;
}

export interface ClientApprovalResponse {
  clientId: string;
  clientCode: string;
  registrationStatus: string;
}

export interface UserNotificationResponse {
  id: string;
  type: string;
  title: string;
  message: string;
  targetUrl: string | null;
  createdAt: string;
  readAt: string | null;
}

export interface RegisterEmployeeRequest {
  fullName: string;
  dateOfBirth: string | null;
  gender: string | null;
  mobileNumber: string;
  email: string;
  panNumber: string;
  aadhaarNumber: string;
  password: string;
  permanentAddress: string | null;
  currentAddress: string | null;
  totalExperienceYears: number | null;
  workExperiences: EmployeeWorkExperienceRegistration[];
}

export interface EmployeeWorkExperienceRegistration {
  companyName: string;
  designation: string;
  employmentType: string;
  location: string;
  startDate: string;
  endDate: string | null;
  currentlyWorking: boolean;
  skills: string | null;
  responsibilities: string | null;
}

export interface EmployeeRegistrationResponse {
  employeeId: string;
  employeeCode: string;
  registrationStatus: string;
}

export interface ClientDashboardResponse {
  clientId: string;
  clientCode: string;
  companyName: string;
  contactPersonName: string;
  registrationStatus: string;
  activeServices: number;
  pendingRequirements: number;
  manpowerAssignments: number;
  completedActivities: number;
  outstandingAmount: number;
  generatedInvoices: number;
  lastUpdatedAt: string | null;
}
