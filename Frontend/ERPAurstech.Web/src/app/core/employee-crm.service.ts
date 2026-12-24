import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import {
  EmployeeCrmDashboard,
  EmployeeDirectoryResult,
  EmployeeProfile,
  EmployeeWorkExperience,
  EmployeeCatalogName,
  EmployeeCatalogOption,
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

@Injectable({ providedIn: 'root' })
export class EmployeeCrmService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/crm';
  private readonly geographyUrl = '/api/v1/geography';
  private readonly employeeCatalogUrl = '/api/v1/employee-catalogs';

  getPassport(employeeId: string): Observable<EmployeePassport | null> {
    return this.http.get<EmployeePassport>(
      `${this.baseUrl}/employees/${encodeURIComponent(employeeId)}/passport`,
    );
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

  getEmployee(employeeId: string): Observable<EmployeeProfile> {
    return this.http.get<EmployeeProfile>(`${this.baseUrl}/employees/${employeeId}`);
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
    formData.append('fullName', request.fullName);
    formData.append('email', request.email);
    formData.append('mobileNumber', request.mobileNumber);
    formData.append('panNumber', request.panNumber);
    formData.append('aadhaarNumber', request.aadhaarNumber);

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
    return this.http.get<EmployeeWorkExperience[]>(
      `${this.baseUrl}/employees/${employeeId}/work-experiences`,
    );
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
