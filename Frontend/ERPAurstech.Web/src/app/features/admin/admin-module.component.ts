import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { catchError, map, of, switchMap } from 'rxjs';
import { AdminModulesService } from '../../core/admin-modules.service';
import { AdminModuleSummary, PermissionMatrix } from '../../core/admin-modules.models';
import { AppDatePipe } from '../../core/app-date.pipe';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';

@Component({
  selector: 'app-admin-module',
  imports: [AppDatePipe, MatButtonModule, MatIconModule, RouterLink, SearchableDropdownModule],
  templateUrl: './admin-module.component.html',
  styleUrl: './admin-module.component.scss',
})
export class AdminModuleComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly modules = inject(AdminModulesService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly loading = signal(true);
  protected readonly permissionMatrix = signal<PermissionMatrix | null>(null);
  protected readonly permissionLoadError = signal(false);
  protected readonly permissionSaveError = signal(false);
  protected readonly savingGrant = signal<string | null>(null);
  protected readonly roleNames = computed(() =>
    [...new Set(this.permissionMatrix()?.grants.map(grant => grant.role) ?? [])].sort(),
  );
  protected readonly summary = toSignal(
    this.route.paramMap.pipe(
      switchMap(params => {
        this.loading.set(true);
        return this.modules.getSummary(this.currentModuleKey(params)).pipe(
          catchError(() => of(null)),
          map(module => {
            this.loading.set(false);
            return module;
          }),
        );
      }),
    ),
  );

  constructor() {
    this.route.paramMap.pipe(
      switchMap(params => {
        if (this.currentModuleKey(params) !== 'user-role-management') {
          this.permissionMatrix.set(null);
          this.permissionLoadError.set(false);
          return of(null);
        }

        this.permissionLoadError.set(false);
        return this.modules.getPermissionMatrix().pipe(
          catchError(() => {
            this.permissionLoadError.set(true);
            return of(null);
          }),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(matrix => this.permissionMatrix.set(matrix));
  }

  protected openEmployeeCreate(): void {
    void this.router.navigate(['/crm/employees/new']);
  }

  protected readonly metricEntries = computed(() =>
    Object.entries(this.summary()?.metrics ?? {}).map(([key, value]) => ({ key, value })),
  );

  private currentModuleKey(params: ParamMap): string {
    return params.get('moduleKey') ??
      (this.route.snapshot.data['moduleKey'] as string | undefined) ??
      '';
  }

  protected grantFor(matrix: PermissionMatrix, role: string, permission: string): string {
    return matrix.grants.find(grant =>
      grant.role === role && grant.permission === permission,
    )?.grant ?? 'No';
  }

  protected saveGrant(role: string, permission: string, event: Event): void {
    const target = event.target;
    if (!(target instanceof HTMLSelectElement)) {
      return;
    }

    const grant = target.value;
    this.savingGrant.set(`${role}:${permission}`);
    this.permissionSaveError.set(false);
    this.modules.updatePermission(role, permission, grant).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => this.permissionMatrix.update(matrix => matrix
        ? {
            ...matrix,
            grants: matrix.grants.map(item =>
              item.role === role && item.permission === permission
                ? { ...item, grant }
                : item,
            ),
          }
        : matrix),
      error: () => {
        this.permissionSaveError.set(true);
        this.savingGrant.set(null);
      },
      complete: () => this.savingGrant.set(null),
    });
  }
}
