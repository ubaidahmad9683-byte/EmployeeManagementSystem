export interface EmployeeCrmChartPoint {
  label: string;
  count: number;
}

export interface EmployeeCrmAnalytics {
  statusDistribution: EmployeeCrmChartPoint[];
  monthlyJoiningTrend: EmployeeCrmChartPoint[];
  departmentDistribution: EmployeeCrmChartPoint[];
  clientDeployment: EmployeeCrmChartPoint[];
  locationDistribution: EmployeeCrmChartPoint[];
  experienceDistribution: EmployeeCrmChartPoint[];
  skillAvailability: EmployeeCrmChartPoint[];
  genderDistribution: EmployeeCrmChartPoint[];
  employeeAttrition: EmployeeCrmChartPoint[];
}

export interface EmployeeHrActionCenter {
  pendingActions: number;
  employeeApproval: number;
  documentVerification: number;
  profileCompletion: number;
  joiningFormalities: number;
}

export interface EmployeeCrmDashboard {
  totalEmployees: number;
  activeEmployees: number;
  pendingRegistrations: number;
  onLeaveEmployees: number;
  newJoiners: number;
  pendingDocuments: number;
  incompleteProfiles: number;
  deployedEmployees: number;
  availableEmployees: number;
  pendingJoining: number;
  registrationSubmitted: number;
  underHrReview: number;
  documentVerification: number;
  approvedRegistrations: number;
  joiningCompleted: number;
  analytics: EmployeeCrmAnalytics;
  actionCenter: EmployeeHrActionCenter;
}

export type EmployeeCrmMetric = keyof Omit<EmployeeCrmDashboard, 'analytics' | 'actionCenter'>;

export interface EmployeeSummary {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  mobileNumber: string;
  employmentStatus: string;
  registrationStatus: string;
  joiningDate: string | null;
  createdAt: string;
  createdByUserId: string | null;
  version: string;
  positionId?: string;
  positionName?: string;
}

export interface EmployeeDirectoryResult {
  items: EmployeeSummary[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface CountryOption {
  id: string;
  name: string;
}

export interface StateOption {
  id: string;
  countryId: string;
  name: string;
}

export interface DistrictOption {
  id: string;
  stateId: string;
  name: string;
}

export interface SubDistrictOption {
  id: string;
  districtId: string;
  name: string;
}

export interface EmployeeAddressDetails {
  addressLine1: string;
  addressLine2: string | null;
  countryId: string;
  stateId: string;
  city: string;
  districtId: string | null;
  pinCode: string;
  landmark: string | null;
}

export interface EmployeeCatalogOption {
  id: string;
  name: string;
}

export interface EmployeePositionAssignment {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  employmentStatus: string;
}

export interface EmployeeDuplicateCheckRequest {
  email: string | null;
  mobileNumber: string | null;
  panNumber: string | null;
  aadhaarNumber: string | null;
}

export interface EmployeeDuplicateCheckResponse {
  email: boolean;
  mobileNumber: boolean;
  panNumber: boolean;
  aadhaarNumber: boolean;
}

export type EmployeeCatalogName =
  | 'designations'
  | 'departments'
  | 'qualifications'
  | 'companies'
  | 'skills';

export interface CreateEmployeeRecordRequest {
  firstName: string;
  lastName: string;
  email: string;
  mobileNumber: string;
  panNumber: string;
  aadhaarNumber: string;
  dateOfBirth: string | null;
  gender: string;
  cityLocation: string;
  currentAddress: string;
  permanentAddressDetails: EmployeeAddressDetails;
  presentAddressDetails: EmployeeAddressDetails | null;
  isPresentAddressSameAsPermanent: boolean;
  qualificationId: string | null;
  totalExperienceYears: number | null;
  skillIds: string[];
  positionId: string;
  designationId: string | null;
  departmentId: string | null;
  employeeSource: string;
  countryId: string | null;
  stateId: string | null;
  districtId: string | null;
  resume: File | null;
  profilePhotograph: File | null;
  aadhaarCardPhoto: File | null;
  panCardPhoto: File | null;
  workExperiences: CreateEmployeeWorkExperienceRequest[];
}

export interface CreateEmployeeWorkExperienceRequest {
  companyName: string;
  designation: string;
  employmentType: string;
  location: string;
  workMode: string;
  startDate: string;
  endDate: string | null;
  currentlyWorking: boolean;
  skills: string;
  responsibilities: string;
  experienceCertificateType: 'Experience Letter' | 'Relieving Letter';
  experienceCertificate: File | null;
}

export interface EmployeeDocument {
  id: string;
  documentType: string;
  originalFileName: string;
  mediaType: string;
  byteLength: number;
  verificationStatus: string;
  malwareScanStatus: string;
  uploadedAt: string;
}

export interface EmployeeProfileHistory {
  id: string;
  changedByUserId: string;
  changedAt: string;
  changeSummary: string;
  previousValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
}

export interface EmployeeProfile extends EmployeeSummary {
  hasLinkedAccount: boolean;
  panNumber: string | null;
  aadhaarNumber: string | null;
  panLastFour: string | null;
  aadhaarLastFour: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  permanentAddress: string | null;
  currentAddress: string | null;
  permanentAddressDetails: EmployeeAddressDetails | null;
  presentAddressDetails: EmployeeAddressDetails | null;
  isPresentAddressSameAsPermanent: boolean;
  totalExperienceYears: number | null;
  cityLocation: string | null;
  qualificationId: string | null;
  highestQualification: string | null;
  skills: string | null;
  skillIds: string[];
  positionId?: string;
  positionName?: string;
  designationId: string | null;
  designation: string | null;
  departmentId: string | null;
  department: string | null;
  employeeSource: string | null;
  countryId: string | null;
  countryName: string | null;
  stateId: string | null;
  stateName: string | null;
  districtId: string | null;
  districtName: string | null;
  updatedAt: string | null;
  joiningDate: string | null;
  documents: EmployeeDocument[];
  history: EmployeeProfileHistory[];
}

export interface EmployeeEmergencyContact {
  id: string;
  contactName: string;
  relationship: string | null;
  mobileNumber: string;
}

export interface EmployeeViewDetails {
  employee: EmployeeProfile;
  workExperiences: EmployeeWorkExperience[];
  emergencyContacts: EmployeeEmergencyContact[];
  panLastFour: string | null;
  aadhaarLastFour: string | null;
}

export interface EmployeeExportRecord {
  employeeId: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  email: string;
  mobileNumber: string;
  dateOfBirth: string | null;
  gender: string | null;
  position: string | null;
  department: string | null;
  designation: string | null;
  qualification: string | null;
  joiningDate: string | null;
  employmentStatus: string;
  registrationStatus: string;
  totalExperienceYears: number | null;
  cityLocation: string | null;
  employeeSource: string | null;
  permanentAddress: string | null;
  presentAddress: string | null;
}

export interface EmployeePassport {
  employeeId: string;
  passportNumber: string;
  passportType: string;
  issueDate: string;
  expiryDate: string;
  placeOfIssue: string;
  issuingCountry: string;
  nationality: string;
  documentFileName: string | null;
  documentMediaType: string | null;
  documentSize: number | null;
  hasDocument: boolean;
}

export interface EmployeeWorkExperience {
  id: string;
  companyName: string;
  jobTitle: string;
  employmentType: string | null;
  workLocation: string | null;
  workMode: string | null;
  startDate: string | null;
  endDate: string | null;
  currentlyWorkingHere: boolean;
  skillsAndTechnologies: string[];
  jobResponsibilities: string | null;
  projectDescription: string | null;
  noticePeriod: string | null;
  reasonForLeaving: string | null;
}

export interface SaveEmployeeWorkExperience {
  id: string | null;
  companyName: string;
  jobTitle: string;
  employmentType: string;
  workLocation: string;
  workMode: string;
  startDate: string;
  endDate: string | null;
  currentlyWorkingHere: boolean;
  skillsAndTechnologies: string[];
  jobResponsibilities: string;
  projectDescription: string | null;
  noticePeriod: string;
  reasonForLeaving: string | null;
}

export interface UpdateEmployeeProfileRequest {
  firstName: string;
  lastName: string;
  dateOfBirth: string | null;
  gender: string | null;
  panNumber: string;
  aadhaarNumber: string;
  workExperiences: SaveEmployeeWorkExperience[];
  mobileNumber: string;
  email: string;
  permanentAddress: string | null;
  currentAddress: string | null;
  permanentAddressDetails: EmployeeAddressDetails | null;
  presentAddressDetails: EmployeeAddressDetails | null;
  isPresentAddressSameAsPermanent: boolean;
  totalExperienceYears: number | null;
  cityLocation: string | null;
  qualificationId: string | null;
  skillIds: string[];
  positionId: string;
  designationId: string | null;
  departmentId: string | null;
  employeeSource: string | null;
  employmentStatus: string;
  registrationStatus: string;
  joiningDate: string | null;
  version: string;
}
