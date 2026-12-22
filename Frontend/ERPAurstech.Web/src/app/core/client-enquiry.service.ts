import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ClientEnquiryRequest, ClientEnquirySubmission } from './client-enquiry.models';

@Injectable({ providedIn: 'root' })
export class ClientEnquiryService {
  private readonly http = inject(HttpClient);

  submit(body: FormData | ClientEnquiryRequest): Observable<ClientEnquirySubmission> {
    if (body instanceof FormData) {
      return this.http.post<ClientEnquirySubmission>('/api/v1/client-enquiries', body);
    }

    const form = new FormData();
    form.append('CompanyType', body.companyType);
    if (body.otherCompanyType) form.append('OtherCompanyType', body.otherCompanyType);
    form.append('CompanyName', body.companyName);
    form.append('Location', body.location);
    form.append('ContactPersonName', body.contactPersonName);
    form.append('ContactPersonPosition', body.contactPersonPosition);
    form.append('ContactNumber', body.contactNumber);
    form.append('Email', body.email);
    form.append('RequirementAvailable', String(body.requirementAvailable));
    form.append('RequirementsJson', JSON.stringify(body.requirements));
    return this.http.post<ClientEnquirySubmission>('/api/v1/client-enquiries', form);
  }
}
