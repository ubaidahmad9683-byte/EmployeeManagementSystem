import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { PublicEmployeeApplicationSubmission } from './public-employee-application.models';

@Injectable({ providedIn: 'root' })
export class PublicEmployeeApplicationService {
  private readonly http = inject(HttpClient);

  submit(body: FormData): Observable<PublicEmployeeApplicationSubmission> {
    return this.http.post<PublicEmployeeApplicationSubmission>(
      '/api/v1/public-employee-applications',
      body,
    );
  }
}
