import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { map, Observable, tap } from 'rxjs';

interface CurrentPermissionsResponse {
  permissions: string[];
}

@Injectable({ providedIn: 'root' })
export class PermissionsService {
  private readonly http = inject(HttpClient);
  private readonly granted = signal<ReadonlySet<string>>(new Set());
  private readonly loadedState = signal(false);

  readonly loaded = this.loadedState.asReadonly();

  load(): Observable<void> {
    return this.http.get<CurrentPermissionsResponse>('/api/v1/permissions/me').pipe(
      tap(response => {
        this.granted.set(new Set(response.permissions));
        this.loadedState.set(true);
      }),
      map(() => undefined),
    );
  }

  allows(permission: string): boolean {
    return this.granted().has(permission);
  }
}
