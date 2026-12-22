export interface PublicClientEnquiryRequirement {
  id: string;
  category: string;
  otherCategory: string | null;
  quantity: number;
  workingShift: string;
  workingHours: number;
  salaryRange: string;
  experienceRequirement: string;
}

export interface PublicClientEnquiry {
  id: string;
  companyType: string;
  otherCompanyType: string | null;
  companyName: string;
  location: string;
  contactPersonName: string;
  contactPersonPosition: string;
  contactNumber: string;
  email: string;
  requirementAvailable: boolean;
  submittedAt: string;
  requirements: PublicClientEnquiryRequirement[];
  hasAadhaarCardPhoto: boolean;
  hasPanCardPhoto: boolean;
}

export interface PublicEmployeeApplication {
  id: string;
  fullName: string;
  dateOfBirth: string;
  gender: string;
  contactNumber: string;
  email: string;
  address: string;
  qualification: string;
  experienceType: string;
  experienceYears: number | null;
  experienceMonths: number | null;
  recentSalary: number | null;
  expectedSalary: number | null;
  submittedAt: string;
  interestedIn: string[];
  preferredLocations: string[];
  resumeFileName: string | null;
  hasAadhaarCardPhoto: boolean;
  hasPanCardPhoto: boolean;
}

export interface PublicSubmissionPage<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
}
