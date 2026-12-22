export interface ClientEnquiryRequirementRequest {
  category: string;
  otherCategory: string | null;
  quantity: number;
  workingShift: string;
  workingHours: number;
  salaryRange: string;
  experienceRequirement: string;
}

export interface ClientEnquiryRequest {
  companyType: string;
  otherCompanyType: string | null;
  companyName: string;
  location: string;
  contactPersonName: string;
  contactPersonPosition: string;
  contactNumber: string;
  email: string;
  requirementAvailable: boolean;
  requirements: ClientEnquiryRequirementRequest[];
}

export interface ClientEnquirySubmission {
  enquiryId: string;
  submittedAt: string;
  requirementsSaved: number;
}
