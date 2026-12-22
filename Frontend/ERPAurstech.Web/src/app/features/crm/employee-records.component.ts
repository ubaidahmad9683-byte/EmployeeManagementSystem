import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { catchError, debounceTime, distinctUntilChanged, finalize, map, of, Subject, switchMap } from 'rxjs';
import { EmployeeDirectoryResult, EmployeeSummary } from '../../core/employee-crm.models';
import { EmployeeCrmService } from '../../core/employee-crm.service';

type EmployeeSearchResponse =
  | { result: EmployeeDirectoryResult; error: false }
  | { result: null; error: true };

@Component({
  selector: 'app-employee-records',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, RouterLink],
  templateUrl: './employee-records.component.html',
  styleUrl: './employee-records.component.scss',
})
export class EmployeeRecordsComponent implements OnInit {
  private readonly crm = inject(EmployeeCrmService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly requests = new Subject<{ search: string; page: number }>();
  private readonly searchChanges = new Subject<string>();
  private readonly pageSize = 10;

  readonly employees = signal<EmployeeSummary[]>([]);
  readonly search = signal('');
  readonly page = signal(1);
  readonly totalCount = signal(0);
  readonly loading = signal(false);
  readonly loadError = signal(false);
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.totalCount() / this.pageSize)));
  readonly firstRecord = computed(() => this.totalCount() === 0 ? 0 : (this.page() - 1) * this.pageSize + 1);
  readonly lastRecord = computed(() => Math.min(this.page() * this.pageSize, this.totalCount()));

  ngOnInit(): void {
    this.requests.pipe(
      switchMap(({ search, page }) => {
        this.loading.set(true);
        this.loadError.set(false);
        return this.crm.searchEmployees(search, '', page, this.pageSize).pipe(
          map((result): EmployeeSearchResponse => ({ result, error: false })),
          catchError(() => of<EmployeeSearchResponse>({ result: null, error: true })),
          finalize(() => this.loading.set(false)),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(({ result, error }) => {
      this.loadError.set(error);
      this.employees.set(result?.items ?? []);
      this.totalCount.set(result?.totalCount ?? 0);
    });

    this.searchChanges.pipe(
      debounceTime(250),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.page.set(1);
      this.requestEmployees();
    });

    this.requestEmployees();
  }

  onSearchInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.search.set(input.value);
    this.searchChanges.next(input.value);
  }

  changePage(page: number): void {
    if (page < 1 || page > this.pageCount() || page === this.page()) {
      return;
    }

    this.page.set(page);
    this.requestEmployees();
  }

  reload(): void {
    this.requestEmployees();
  }

  protected openEmployeeCreate(): void {
    void this.router.navigate(['/crm/employees/new']);
  }

  statusClass(status: string): string {
    return `record-status record-status-${status.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  }

  private requestEmployees(): void {
    this.requests.next({ search: this.search(), page: this.page() });
  }
}
