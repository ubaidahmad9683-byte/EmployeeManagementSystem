import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import {
  EmployeeCrmDashboard,
  EmployeeDirectoryResult,
  EmployeeDocument,
  EmployeeExportRecord,
  EmployeeProfile,
  EmployeeViewDetails,
  EmployeeWorkExperience,
  EmployeeCatalogName,
  EmployeeCatalogOption,
  EmployeePositionAssignment,
  EmployeeAddressDetails,
  CountryOption,
  DistrictOption,
  CreateEmployeeRecordRequest,
  EmployeeDuplicateCheckRequest,
  EmployeeDuplicateCheckResponse,
  SaveEmployeeWorkExperience,
  EmployeePassport,
  StateOption,
  SubDistrictOption,
  UpdateEmployeeProfileRequest,
} from './employee-crm.models';
import { SUPPRESS_API_ERROR_NOTIFICATION } from './api-error-context';

type ApiRecord = Record<string, unknown>;

function asApiRecord(value: unknown): ApiRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as ApiRecord
    : null;
}

function apiValue(record: ApiRecord, ...keys: string[]): unknown {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(record, key) && record[key] !== undefined) {
      return record[key];
    }
  }
  return undefined;
}

function apiText(record: ApiRecord, ...keys: string[]): string {
  const value = apiValue(record, ...keys);
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

function apiNullableText(record: ApiRecord, ...keys: string[]): string | null {
  const value = apiValue(record, ...keys);
  return value === null || value === undefined || value === ''
    ? null
    : typeof value === 'string' || typeof value === 'number'
      ? String(value)
      : null;
}

function apiDate(record: ApiRecord, ...keys: string[]): string | null {
  const value = apiValue(record, ...keys);
  if (value instanceof Date) return value.toISOString();
  return typeof value === 'string' && value ? value : null;
}

function apiNumber(record: ApiRecord, ...keys: string[]): number | null {
  const value = apiValue(record, ...keys);
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function apiBoolean(record: ApiRecord, ...keys: string[]): boolean {
  const value = apiValue(record, ...keys);
  return value === true || value === 1 || value === '1' || value === 'true';
}

function employeeAddress(record: ApiRecord, prefix: 'permanent' | 'present'): EmployeeProfile['permanentAddressDetails'] {
  const upperPrefix = prefix === 'permanent' ? 'Permanent' : 'Present';
  const nested = asApiRecord(apiValue(record, `${prefix}AddressDetails`, `${upperPrefix}AddressDetails`));
  const get = (camel: string, pascal: string): unknown => nested
    ? apiValue(nested, camel, pascal)
    : apiValue(record, `${upperPrefix}${pascal}`, `${prefix}${camel}`);
  const addressLine1 = get('addressLine1', 'AddressLine1');
  if (typeof addressLine1 !== 'string' || !addressLine1) return null;
  const line = (camel: string, pascal: string): string => {
    const value = get(camel, pascal);
    return typeof value === 'string' ? value : '';
  };
  const optionalLine = (camel: string, pascal: string): string | null => {
    const value = get(camel, pascal);
    return typeof value === 'string' && value ? value : null;
  };
  return {
    addressLine1,
    addressLine2: optionalLine('addressLine2', 'AddressLine2'),
    countryId: line('countryId', 'CountryId'),
    stateId: line('stateId', 'StateId'),
    city: line('city', 'City'),
    districtId: optionalLine('districtId', 'DistrictId'),
    pinCode: line('pinCode', 'PinCode'),
    landmark: optionalLine('landmark', 'Landmark'),
  };
}

function employeeDocument(value: unknown): EmployeeDocument | null {
  const row = asApiRecord(value);
  if (!row) return null;
  return {
    id: apiText(row, 'id', 'Id'),
    documentType: apiText(row, 'documentType', 'DocumentType'),
    originalFileName: apiText(row, 'originalFileName', 'OriginalFileName', 'FileName'),
    mediaType: apiText(row, 'mediaType', 'MediaType'),
    byteLength: apiNumber(row, 'byteLength', 'ByteLength') ?? 0,
    verificationStatus: apiText(row, 'verificationStatus', 'VerificationStatus'),
    malwareScanStatus: apiText(row, 'malwareScanStatus', 'MalwareScanStatus'),
    uploadedAt: apiDate(row, 'uploadedAt', 'UploadedAt') ?? '',
  };
}

function employeeProfile(value: unknown): EmployeeProfile {
  const row = asApiRecord(value);
  if (!row) throw new TypeError('Employee profile response must be an object.');
  const firstName = apiText(row, 'firstName', 'FirstName');
  const lastName = apiText(row, 'lastName', 'LastName');
  const fullName = apiText(row, 'fullName', 'FullName') || [firstName, lastName].filter(Boolean).join(' ');
  const rawUserId = apiNullableText(row, 'userId', 'UserId');
  const documentsValue = apiValue(row, 'documents', 'Documents');
  const documents = Array.isArray(documentsValue)
    ? documentsValue.map(employeeDocument).filter((document): document is EmployeeDocument => document !== null)
    : [];
  const rawSkills = apiValue(row, 'skills', 'Skills');
  const rawSkillIds = apiValue(row, 'skillIds', 'SkillIds');
  const skillIds = Array.isArray(rawSkillIds)
    ? rawSkillIds.filter((skillId): skillId is string => typeof skillId === 'string')
    : apiText(row, 'skillIdsCsv', 'SkillIdsCsv').split(',').filter(Boolean);
  const skills = Array.isArray(rawSkills)
    ? rawSkills.filter((skill): skill is string => typeof skill === 'string').join(', ')
    : apiNullableText(row, 'skills', 'Skills');

  return {
    id: apiText(row, 'id', 'Id'),
    employeeCode: apiText(row, 'employeeCode', 'EmployeeCode'),
    firstName,
    lastName,
    fullName,
    email: apiText(row, 'email', 'Email'),
    mobileNumber: apiText(row, 'mobileNumber', 'MobileNumber'),
    employmentStatus: apiText(row, 'employmentStatus', 'EmploymentStatus'),
    registrationStatus: apiText(row, 'registrationStatus', 'RegistrationStatus'),
    joiningDate: apiDate(row, 'joiningDate', 'JoiningDate'),
    createdAt: apiDate(row, 'createdAt', 'CreatedAt') ?? '',
    createdByUserId: apiNullableText(row, 'createdByUserId', 'CreatedByUserId'),
    version: apiText(row, 'version', 'Version'),
    positionId: apiText(row, 'positionId', 'PositionId'),
    positionName: apiText(row, 'positionName', 'PositionName'),
    hasLinkedAccount: apiBoolean(row, 'hasLinkedAccount', 'HasLinkedAccount') || Boolean(rawUserId),
    panNumber: null,
    aadhaarNumber: null,
    panLastFour: apiNullableText(row, 'panLastFour', 'PanLastFour'),
    aadhaarLastFour: apiNullableText(row, 'aadhaarLastFour', 'AadhaarLastFour'),
    dateOfBirth: apiDate(row, 'dateOfBirth', 'DateOfBirth'),
    gender: apiNullableText(row, 'gender', 'Gender'),
    permanentAddress: apiNullableText(row, 'permanentAddress', 'PermanentAddress'),
    currentAddress: apiNullableText(row, 'currentAddress', 'CurrentAddress', 'presentAddress'),
    permanentAddressDetails: employeeAddress(row, 'permanent'),
    presentAddressDetails: employeeAddress(row, 'present'),
    isPresentAddressSameAsPermanent: apiBoolean(
      row,
      'isPresentAddressSameAsPermanent',
      'IsPresentAddressSameAsPermanent',
    ),
    totalExperienceYears: apiNumber(row, 'totalExperienceYears', 'TotalExperienceYears'),
    cityLocation: apiNullableText(row, 'cityLocation', 'CityLocation'),
    qualificationId: apiNullableText(row, 'qualificationId', 'QualificationId'),
    highestQualification: apiNullableText(row, 'highestQualification', 'HighestQualification'),
    skills,
    skillIds,
    designationId: apiNullableText(row, 'designationId', 'DesignationId'),
    designation: apiNullableText(row, 'designation', 'Designation'),
    departmentId: apiNullableText(row, 'departmentId', 'DepartmentId'),
    department: apiNullableText(row, 'department', 'Department'),
    employeeSource: apiNullableText(row, 'employeeSource', 'EmployeeSource'),
    countryId: apiNullableText(row, 'countryId', 'CountryId'),
    countryName: apiNullableText(row, 'countryName', 'CountryName'),
    stateId: apiNullableText(row, 'stateId', 'StateId'),
    stateName: apiNullableText(row, 'stateName', 'StateName'),
    districtId: apiNullableText(row, 'districtId', 'DistrictId'),
    districtName: apiNullableText(row, 'districtName', 'DistrictName'),
    updatedAt: apiDate(row, 'updatedAt', 'UpdatedAt'),
    documents,
    history: [],
  };
}

function workExperienceSkills(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((skill): skill is string => typeof skill === 'string');
  if (typeof value !== 'string' || !value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.filter((skill): skill is string => typeof skill === 'string');
  } catch {
    return value.split(',').map(skill => skill.trim()).filter(Boolean);
  }
  return [];
}

function employeeWorkExperience(value: unknown): EmployeeWorkExperience {
  const row = asApiRecord(value);
  if (!row) throw new TypeError('Employee work experience response must be an object.');
  return {
    id: apiText(row, 'id', 'Id'),
    companyName: apiText(row, 'companyName', 'EmployerName', 'CompanyName'),
    jobTitle: apiText(row, 'jobTitle', 'JobTitle', 'Designation'),
    employmentType: apiNullableText(row, 'employmentType', 'EmploymentType'),
    workLocation: apiNullableText(row, 'workLocation', 'WorkLocation', 'Location'),
    workMode: apiNullableText(row, 'workMode', 'WorkMode'),
    startDate: apiDate(row, 'startDate', 'StartDate'),
    endDate: apiDate(row, 'endDate', 'EndDate'),
    currentlyWorkingHere: apiBoolean(row, 'currentlyWorkingHere', 'CurrentlyWorkingHere', 'currentlyWorking'),
    skillsAndTechnologies: workExperienceSkills(
      apiValue(row, 'skillsAndTechnologies', 'SkillsAndTechnologiesJson', 'Skills'),
    ),
    jobResponsibilities: apiNullableText(row, 'jobResponsibilities', 'Description', 'Responsibilities'),
    projectDescription: apiNullableText(row, 'projectDescription', 'ProjectDescription'),
    noticePeriod: apiNullableText(row, 'noticePeriod', 'NoticePeriod'),
    reasonForLeaving: apiNullableText(row, 'reasonForLeaving', 'ReasonForLeaving'),
  };
}

function employeePassport(value: unknown): EmployeePassport | null {
  if (value === null || value === undefined) return null;
  const row = asApiRecord(value);
  if (!row) throw new TypeError('Employee passport response must be an object or null.');
  const documentFileName = apiNullableText(row, 'documentFileName', 'DocumentFileName');
  return {
    employeeId: apiText(row, 'employeeId', 'EmployeeId'),
    passportNumber: apiText(row, 'passportNumber', 'PassportNumber'),
    passportType: apiText(row, 'passportType', 'PassportType'),
    issueDate: apiText(row, 'issueDate', 'IssueDate'),
    expiryDate: apiText(row, 'expiryDate', 'ExpiryDate'),
    placeOfIssue: apiText(row, 'placeOfIssue', 'PlaceOfIssue'),
    issuingCountry: apiText(row, 'issuingCountry', 'IssuingCountry'),
    nationality: apiText(row, 'nationality', 'Nationality'),
    documentFileName,
    documentMediaType: apiNullableText(row, 'documentMediaType', 'DocumentMediaType'),
    documentSize: apiNumber(row, 'documentSize', 'DocumentSize'),
    hasDocument: apiBoolean(row, 'hasDocument', 'HasDocument') || Boolean(documentFileName),
  };
}

@Injectable({ providedIn: 'root' })
export class EmployeeCrmService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/crm';
  private readonly geographyUrl = '/api/v1/geography';
  private readonly employeeCatalogUrl = '/api/v1/employee-catalogs';

  getPassport(employeeId: string): Observable<EmployeePassport | null> {
    return this.http.get<unknown>(
      `${this.baseUrl}/employees/${encodeURIComponent(employeeId)}/passport`,
      {
        context: new HttpContext().set(SUPPRESS_API_ERROR_NOTIFICATION, true),
      },
    ).pipe(map(employeePassport));
  }

  savePassport(employeeId: string, passport: Omit<EmployeePassport, 'employeeId' | 'documentFileName' | 'documentMediaType' | 'documentSize' | 'hasDocument'> & { document: File | null }): Observable<EmployeePassport> {
    const formData = new FormData();
    formData.append('passportNumber', passport.passportNumber);
    formData.append('passportType', passport.passportType);
    formData.append('issueDate', passport.issueDate);
    formData.append('expiryDate', passport.expiryDate);
    formData.append('placeOfIssue', passport.placeOfIssue);
    formData.append('issuingCountry', passport.issuingCountry);
    formData.append('nationality', passport.nationality);
    if (passport.document) {
      formData.append('document', passport.document);
    }
    return this.http.post<EmployeePassport>(
      `${this.baseUrl}/employees/${encodeURIComponent(employeeId)}/passport`,
      formData,
    );
  }

  deletePassport(employeeId: string): Observable<void> {
    return this.http.delete<void>(
      `${this.baseUrl}/employees/${encodeURIComponent(employeeId)}/passport`,
    );
  }

  getEmployeeCatalog(catalog: EmployeeCatalogName): Observable<EmployeeCatalogOption[]> {
    return this.http.get<EmployeeCatalogOption[]>(this.catalogEndpoint(catalog));
  }

  getPositions(): Observable<EmployeeCatalogOption[]> {
    return this.http.get<EmployeeCatalogOption[]>(`${this.employeeCatalogUrl}/positions`);
  }

  getEmployeesByPosition(positionId: string): Observable<EmployeePositionAssignment[]> {
    return this.http.get<EmployeePositionAssignment[]>(
      `${this.employeeCatalogUrl}/positions/${encodeURIComponent(positionId)}/employees`,
    );
  }

  createEmployeeCatalogOption(
    catalog: EmployeeCatalogName,
    name: string,
  ): Observable<EmployeeCatalogOption> {
    return this.http.post<EmployeeCatalogOption>(
      this.catalogEndpoint(catalog),
      { name },
    );
  }

  updateEmployeeCatalogOption(
    catalog: EmployeeCatalogName,
    id: string,
    name: string,
  ): Observable<EmployeeCatalogOption> {
    return this.http.put<EmployeeCatalogOption>(
      `${this.catalogEndpoint(catalog)}/${encodeURIComponent(id)}`,
      { name },
    );
  }

  deleteEmployeeCatalogOption(
    catalog: EmployeeCatalogName,
    id: string,
  ): Observable<void> {
    return this.http.delete<void>(
      `${this.catalogEndpoint(catalog)}/${encodeURIComponent(id)}`,
    );
  }

  private catalogEndpoint(catalog: EmployeeCatalogName): string {
    return catalog === 'skills'
      ? '/api/v1/skills'
      : `${this.employeeCatalogUrl}/${catalog}`;
  }

  getCountries(): Observable<CountryOption[]> {
    return this.http.get<CountryOption[]>(`${this.geographyUrl}/countries`);
  }

  getStates(countryId: string): Observable<StateOption[]> {
    return this.http.get<StateOption[]>(
      `${this.geographyUrl}/countries/${countryId}/states`,
    );
  }

  getDistricts(stateId: string): Observable<DistrictOption[]> {
    return this.http.get<DistrictOption[]>(
      `${this.geographyUrl}/states/${stateId}/districts`,
    );
  }

  getSubDistricts(districtId: string): Observable<SubDistrictOption[]> {
    return this.http.get<SubDistrictOption[]>(
      `${this.geographyUrl}/districts/${districtId}/sub-districts`,
    );
  }

  createCountry(name: string): Observable<CountryOption> {
    return this.http.post<CountryOption>(`${this.geographyUrl}/countries`, { name });
  }

  updateCountry(countryId: string, name: string): Observable<CountryOption> {
    return this.http.put<CountryOption>(
      `${this.geographyUrl}/countries/${encodeURIComponent(countryId)}`,
      { name },
    );
  }

  deleteCountry(countryId: string): Observable<void> {
    return this.http.delete<void>(
      `${this.geographyUrl}/countries/${encodeURIComponent(countryId)}`,
    );
  }

  createState(countryId: string, name: string): Observable<StateOption> {
    return this.http.post<StateOption>(
      `${this.geographyUrl}/countries/${encodeURIComponent(countryId)}/states`,
      { name },
    );
  }

  updateState(stateId: string, name: string): Observable<StateOption> {
    return this.http.put<StateOption>(
      `${this.geographyUrl}/states/${encodeURIComponent(stateId)}`,
      { name },
    );
  }

  deleteState(stateId: string): Observable<void> {
    return this.http.delete<void>(
      `${this.geographyUrl}/states/${encodeURIComponent(stateId)}`,
    );
  }

  createDistrict(stateId: string, name: string): Observable<DistrictOption> {
    return this.http.post<DistrictOption>(
      `${this.geographyUrl}/states/${encodeURIComponent(stateId)}/districts`,
      { name },
    );
  }

  updateDistrict(districtId: string, name: string): Observable<DistrictOption> {
    return this.http.put<DistrictOption>(
      `${this.geographyUrl}/districts/${encodeURIComponent(districtId)}`,
      { name },
    );
  }

  deleteDistrict(districtId: string): Observable<void> {
    return this.http.delete<void>(
      `${this.geographyUrl}/districts/${encodeURIComponent(districtId)}`,
    );
  }

  createSubDistrict(districtId: string, name: string): Observable<SubDistrictOption> {
    return this.http.post<SubDistrictOption>(
      `${this.geographyUrl}/districts/${encodeURIComponent(districtId)}/sub-districts`,
      { name },
    );
  }

  updateSubDistrict(subDistrictId: string, name: string): Observable<SubDistrictOption> {
    return this.http.put<SubDistrictOption>(
      `${this.geographyUrl}/sub-districts/${encodeURIComponent(subDistrictId)}`,
      { name },
    );
  }

  deleteSubDistrict(subDistrictId: string): Observable<void> {
    return this.http.delete<void>(
      `${this.geographyUrl}/sub-districts/${encodeURIComponent(subDistrictId)}`,
    );
  }

  getDashboard(): Observable<EmployeeCrmDashboard> {
    return this.http.get<EmployeeCrmDashboard>(`${this.baseUrl}/dashboard`);
  }

  searchEmployees(
    search: string,
    employmentStatus: string,
    page: number,
    pageSize: number,
  ): Observable<EmployeeDirectoryResult> {
    let params = new HttpParams().set('page', page).set('pageSize', pageSize);
    if (search.trim()) {
      params = params.set('search', search.trim());
    }
    if (employmentStatus) {
      params = params.set('employmentStatus', employmentStatus);
    }
    return this.http.get<EmployeeDirectoryResult>(`${this.baseUrl}/employees`, { params });
  }

  viewEmployee(employeeId: string): Observable<EmployeeViewDetails> {
    return this.http.get<EmployeeViewDetails>(
      `${this.baseUrl}/employees/${encodeURIComponent(employeeId)}/view`,
    );
  }

  deleteEmployee(employeeId: string): Observable<void> {
    return this.http.delete<void>(
      `${this.baseUrl}/employees/${encodeURIComponent(employeeId)}`,
    );
  }

  exportEmployees(search: string, employmentStatus = ''): Observable<EmployeeExportRecord[]> {
    let params = new HttpParams();
    if (search.trim()) {
      params = params.set('search', search.trim());
    }
    if (employmentStatus) {
      params = params.set('employmentStatus', employmentStatus);
    }
    return this.http.get<EmployeeExportRecord[]>(
      `${this.baseUrl}/employees/export`,
      { params },
    );
  }

  getEmployee(employeeId: string): Observable<EmployeeProfile> {
    return this.http.get<unknown>(
      `${this.baseUrl}/employees/${encodeURIComponent(employeeId)}`,
    ).pipe(map(employeeProfile));
  }

  checkEmployeeDuplicates(
    request: EmployeeDuplicateCheckRequest,
    employeeId?: string,
  ): Observable<EmployeeDuplicateCheckResponse> {
    const endpoint = employeeId
      ? `${this.baseUrl}/employees/${encodeURIComponent(employeeId)}/duplicate-check`
      : `${this.baseUrl}/employees/duplicate-check`;
    return this.http.post<EmployeeDuplicateCheckResponse>(endpoint, request);
  }

  inviteEmployeeAccount(employeeId: string): Observable<{ temporaryPassword: string | null }> {
    return this.http.post<{ temporaryPassword: string | null }>(
      `${this.baseUrl}/employees/${encodeURIComponent(employeeId)}/account-invitations`,
      {},
    );
  }

  createEmployee(request: CreateEmployeeRecordRequest): Observable<EmployeeProfile> {
    const formData = new FormData();
    formData.append('firstName', request.firstName);
    formData.append('lastName', request.lastName);
    formData.append('email', request.email);
    formData.append('mobileNumber', request.mobileNumber);
    formData.append('panNumber', request.panNumber);
    formData.append('aadhaarNumber', request.aadhaarNumber);
    formData.append('positionId', request.positionId);

    const optionalFields = [
      ['dateOfBirth', request.dateOfBirth],
      ['gender', request.gender],
      ['cityLocation', request.cityLocation],
      ['currentAddress', request.currentAddress],
      ['qualificationId', request.qualificationId],
      ['designationId', request.designationId],
      ['departmentId', request.departmentId],
      ['employeeSource', request.employeeSource],
      ['countryId', request.countryId],
      ['stateId', request.stateId],
      ['districtId', request.districtId],
      ['totalExperienceYears', request.totalExperienceYears?.toString() ?? null],
    ] as const;
    for (const [name, value] of optionalFields) {
      if (value) {
        formData.append(name, value);
      }
    }
    this.appendAddress(formData, 'permanentAddressDetails', request.permanentAddressDetails);
    if (request.presentAddressDetails) {
      this.appendAddress(formData, 'presentAddressDetails', request.presentAddressDetails);
    }
    formData.append(
      'isPresentAddressSameAsPermanent',
      String(request.isPresentAddressSameAsPermanent),
    );
    request.skillIds.forEach((skillId) => {
      formData.append('skillIds', String(skillId));
    });

    if (request.resume) {
      formData.append('resume', request.resume);
    }
    if (request.profilePhotograph) {
      formData.append('profilePhotograph', request.profilePhotograph);
    }
    if (request.aadhaarCardPhoto) {
      formData.append('aadhaarCardPhoto', request.aadhaarCardPhoto);
    }
    if (request.panCardPhoto) {
      formData.append('panCardPhoto', request.panCardPhoto);
    }

    request.workExperiences.forEach((experience, index) => {
      const prefix = `workExperiences[${index}]`;
      formData.append(`${prefix}.companyName`, experience.companyName);
      formData.append(`${prefix}.designation`, experience.designation);
      formData.append(`${prefix}.employmentType`, experience.employmentType);
      formData.append(`${prefix}.location`, experience.location);
      formData.append(`${prefix}.workMode`, experience.workMode);
      formData.append(`${prefix}.startDate`, experience.startDate);
      if (experience.endDate) {
        formData.append(`${prefix}.endDate`, experience.endDate);
      }
      formData.append(`${prefix}.currentlyWorking`, String(experience.currentlyWorking));
      formData.append(`${prefix}.skills`, experience.skills);
      formData.append(`${prefix}.responsibilities`, experience.responsibilities);
      formData.append(
        `${prefix}.experienceCertificateType`,
        experience.experienceCertificateType,
      );
      if (experience.experienceCertificate) {
        formData.append(
          `${prefix}.experienceCertificate`,
          experience.experienceCertificate,
        );
      }
    });

    return this.http.post<EmployeeProfile>(`${this.baseUrl}/employees`, formData);
  }

  private appendAddress(
    formData: FormData,
    prefix: string,
    address: EmployeeAddressDetails,
  ): void {
    formData.append(`${prefix}.addressLine1`, address.addressLine1);
    formData.append(`${prefix}.countryId`, address.countryId);
    formData.append(`${prefix}.stateId`, address.stateId);
    formData.append(`${prefix}.city`, address.city);
    formData.append(`${prefix}.pinCode`, address.pinCode);
    if (address.addressLine2) {
      formData.append(`${prefix}.addressLine2`, address.addressLine2);
    }
    if (address.districtId) {
      formData.append(`${prefix}.districtId`, address.districtId);
    }
    if (address.landmark) {
      formData.append(`${prefix}.landmark`, address.landmark);
    }
  }

  updateEmployee(
    employeeId: string,
    request: UpdateEmployeeProfileRequest,
  ): Observable<EmployeeProfile> {
    return this.http.put<EmployeeProfile>(
      `${this.baseUrl}/employees/${employeeId}`,
      request,
    );
  }

  getWorkExperiences(employeeId: string): Observable<EmployeeWorkExperience[]> {
    return this.http.get<unknown>(
      `${this.baseUrl}/employees/${employeeId}/work-experiences`,
    ).pipe(map(value => {
      if (!Array.isArray(value)) {
        throw new TypeError('Employee work experience response must be an array.');
      }
      return value.map(employeeWorkExperience);
    }));
  }

  getEmployeeDocument(employeeId: string, documentId: string): Observable<Blob> {
    return this.http.get(
      `${this.baseUrl}/employees/${encodeURIComponent(employeeId)}/documents/${encodeURIComponent(documentId)}`,
      { responseType: 'blob' },
    );
  }

  replaceEmployeeDocuments(
    employeeId: string,
    resume: File | null,
    profilePhotograph: File | null,
  ): Observable<void> {
    const formData = new FormData();
    if (resume) {
      formData.append('resume', resume);
    }
    if (profilePhotograph) {
      formData.append('profilePhotograph', profilePhotograph);
    }
    return this.http.put<void>(
      `${this.baseUrl}/employees/${encodeURIComponent(employeeId)}/documents`,
      formData,
    );
  }

  saveWorkExperiences(
    employeeId: string,
    experiences: SaveEmployeeWorkExperience[],
  ): Observable<EmployeeWorkExperience[]> {
    return this.http.put<EmployeeWorkExperience[]>(
      `${this.baseUrl}/employees/${employeeId}/work-experiences`,
      { experiences },
    );
  }
}
