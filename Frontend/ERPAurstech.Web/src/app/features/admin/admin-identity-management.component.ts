import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  FormControl,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { debounceTime, finalize } from 'rxjs';
import { PermissionMatrix } from '../../core/admin-modules.models';
import {
  AdminRole,
  AdminUser,
  CreateAdminUser,
  UpdateAdminUser,
} from '../../core/admin-identity.models';
import { AdminIdentityService } from '../../core/admin-identity.service';
import { DeleteConfirmationDialogComponent } from '../../core/delete-confirmation-dialog.component';
import { AppDatePipe } from '../../core/app-date.pipe';
import { NotificationService } from '../../core/notification.service';

const passwordConfirmationValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null =>
  control.get('password')?.value === control.get('confirmPassword')?.value
    ? null
    : { passwordMismatch: true };

@Component({
  selector: 'app-admin-identity-management',
  standalone: true,
  imports: [
    AppDatePipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatSelectModule,
    SearchableDropdownModule,
    MatSnackBarModule,
    MatSortModule,
    MatTableModule,
    MatTabsModule,
  ],
  templateUrl: './admin-identity-management.component.html',
  styleUrl: './admin-identity-management.component.scss',
})
export class AdminIdentityManagementComponent {
  private readonly identity = inject(AdminIdentityService);
  private readonly dialog = inject(MatDialog);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly searchControl = new FormControl('', { nonNullable: true });
  protected readonly roleFilter = new FormControl('', { nonNullable: true });
  protected readonly users = signal<AdminUser[]>([]);
  protected readonly roles = signal<AdminRole[]>([]);
  protected readonly permissionMatrix = signal<PermissionMatrix | null>(null);
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = signal(25);
  protected readonly totalUsers = signal(0);
  protected readonly usersLoading = signal(false);
  protected readonly userError = signal(false);
  protected readonly roleError = signal(false);
  protected readonly permissionError = signal(false);
  protected readonly savingGrant = signal<string | null>(null);
  protected readonly userColumns = ['user', 'roles', 'createdAt', 'active', 'actions'];
  protected readonly roleColumns = ['name', 'type', 'users', 'permissions', 'actions'];
  protected readonly roleNames = computed(() => this.roles().map(role => role.name));
  private sortBy = 'email';
  private sortDirection = 'asc';

  constructor() {
    this.loadUsers();
    this.loadRoles();
    this.loadPermissionMatrix();
    this.searchControl.valueChanges.pipe(
      debounceTime(250),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.pageIndex.set(0);
      this.loadUsers();
    });
    this.roleFilter.valueChanges.pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.pageIndex.set(0);
      this.loadUsers();
    });
  }

  protected onSort(sort: Sort): void {
    if (!sort.direction) return;
    this.sortBy = sort.active;
    this.sortDirection = sort.direction;
    this.pageIndex.set(0);
    this.loadUsers();
  }

  protected onPage(event: PageEvent): void {
    this.pageIndex.set(event.pageIndex);
    this.pageSize.set(event.pageSize);
    this.loadUsers();
  }

  protected openUserDialog(user?: AdminUser): void {
    const ref = this.dialog.open(AdminUserDialogComponent, {
      width: '480px',
      maxWidth: '94vw',
      height: '390px',
      maxHeight: '82vh',
      panelClass: 'identity-user-dialog',
      data: { user: user ?? null, roles: this.roles() },
    });
    ref.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(
      (request: CreateAdminUser | UpdateAdminUser | undefined) => {
        if (!request) return;
        const save = 'email' in request
          ? this.identity.createUser(request)
          : user
            ? this.identity.updateUser(user.id, request)
            : null;
        if (!save) return;
        save.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: () => {
            this.notifications.success(user ? 'User updated.' : 'User created.', 3000);
            this.loadUsers();
          },
          error: () => this.notifications.error('The user could not be saved.', 4000),
        });
      },
    );
  }

  protected toggleUser(user: AdminUser): void {
    const verb = user.isActive ? 'Deactivate' : 'Activate';
    this.confirm(verb, `${verb} ${user.email}?`).subscribe(confirmed => {
      if (!confirmed) return;
      this.identity.setUserActive(user.id, !user.isActive)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: () => {
            this.notifications.success(`User ${user.isActive ? 'deactivated' : 'activated'}.`, 3000);
            this.loadUsers();
          },
          error: () => this.notifications.error('The user status could not be changed.', 4000),
        });
    });
  }

  protected onUserActiveChange(user: AdminUser, event: Event): void {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    target.checked = user.isActive;
    this.toggleUser(user);
  }

  protected openRoleDialog(role?: AdminRole): void {
    const ref = this.dialog.open(AdminRoleDialogComponent, {
      width: 'min(440px, 94vw)',
      data: { role: role ?? null },
    });
    ref.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(
      (name: string | undefined) => {
        if (!name) return;
        const save = role
          ? this.identity.updateRole(role.id, { name })
          : this.identity.createRole({ name });
        save.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: () => {
            this.notifications.success(role ? 'Role renamed.' : 'Role created.', 3000);
            this.loadRoles();
            this.loadPermissionMatrix();
          },
          error: () => this.notifications.error('The role could not be saved.', 4000),
        });
      },
    );
  }

  protected deleteRole(role: AdminRole): void {
    this.dialog.open(DeleteConfirmationDialogComponent, {
      width: 'min(440px, calc(100vw - 32px))',
      maxWidth: 'calc(100vw - 32px)',
      autoFocus: false,
      panelClass: 'app-delete-confirmation-panel',
      data: {
        title: 'Delete Role?',
        question: 'Are you sure you want to delete this role?',
        recordName: role.name,
        impact: 'will be removed from User & Role Management. Only unused roles can be deleted.',
      },
    }).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      if (confirmed !== true) return;
      this.identity.deleteRole(role.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.notifications.success('Role deleted.', 3000);
          this.loadRoles();
          this.loadPermissionMatrix();
        },
        error: () => this.notifications.error('The role could not be deleted.', 4000),
      });
    });
  }

  protected grantFor(matrix: PermissionMatrix, role: string, permission: string): string {
    return matrix.grants.find(grant =>
      grant.role === role && grant.permission === permission,
    )?.grant ?? 'No';
  }

  protected saveGrant(role: string, permission: string, grant: string): void {
    const key = `${role}:${permission}`;
    this.savingGrant.set(key);
    this.identity.updatePermission(role, permission, grant)
      .pipe(
        finalize(() => this.savingGrant.set(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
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
          this.notifications.error('The permission change was not saved.', 4000);
          this.loadPermissionMatrix();
        },
      });
  }

  private loadUsers(): void {
    this.usersLoading.set(true);
    this.userError.set(false);
    this.identity.searchUsers({
      page: this.pageIndex() + 1,
      pageSize: this.pageSize(),
      search: this.searchControl.value.trim(),
      role: this.roleFilter.value,
      sortBy: this.sortBy,
      sortDirection: this.sortDirection,
    }).pipe(
      finalize(() => this.usersLoading.set(false)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: response => {
        this.users.set(response.items);
        this.totalUsers.set(response.totalCount);
      },
      error: () => this.userError.set(true),
    });
  }

  private loadRoles(): void {
    this.roleError.set(false);
    this.identity.getRoles().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: roles => this.roles.set(roles),
      error: () => this.roleError.set(true),
    });
  }

  private loadPermissionMatrix(): void {
    this.permissionError.set(false);
    this.identity.getPermissionMatrix().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: matrix => this.permissionMatrix.set(matrix),
      error: () => this.permissionError.set(true),
    });
  }

  private confirm(title: string, message: string) {
    return this.dialog.open(IdentityConfirmDialogComponent, {
      width: 'min(420px, 92vw)',
      data: { title, message },
    }).afterClosed();
  }
}

@Component({
  selector: 'app-admin-user-dialog',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    SearchableDropdownModule,
  ],
  templateUrl: './admin-user-dialog.component.html',
})
export class AdminUserDialogComponent {
  protected readonly data = inject<{ user: AdminUser | null; roles: AdminRole[] }>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<AdminUserDialogComponent>);
  private readonly fb = inject(FormBuilder);
  protected readonly selectableRoles = this.data.roles.filter(role =>
    !['Client', 'Employee'].includes(role.name) || this.data.user?.roles.includes(role.name),
  );
  protected readonly form = this.fb.group({
    email: this.fb.nonNullable.control(
      this.data.user?.email ?? '',
      [Validators.required, Validators.email, Validators.maxLength(256)],
    ),
    password: this.fb.nonNullable.control(
      '',
      this.data.user ? [] : [Validators.required, Validators.minLength(12), Validators.maxLength(128)],
    ),
    confirmPassword: this.fb.nonNullable.control(
      '',
      this.data.user ? [] : [Validators.required],
    ),
    phoneNumber: this.fb.nonNullable.control(this.data.user?.phoneNumber ?? '', Validators.maxLength(32)),
    roles: this.fb.nonNullable.control<string[]>(this.data.user?.roles ?? [], Validators.required),
  }, {
    validators: this.data.user ? [] : [passwordConfirmationValidator],
  });

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();
    if (this.data.user) {
      const request: UpdateAdminUser = {
        phoneNumber: value.phoneNumber.trim() || null,
        roles: value.roles,
      };
      this.dialogRef.close(request);
      return;
    }

    const request: CreateAdminUser = {
      email: value.email.trim(),
      password: value.password,
      phoneNumber: value.phoneNumber.trim() || null,
      roles: value.roles,
    };
    this.dialogRef.close(request);
  }
}

@Component({
  selector: 'app-admin-role-dialog',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
  ],
  templateUrl: './admin-role-dialog.component.html',
})
export class AdminRoleDialogComponent {
  protected readonly data = inject<{ role: AdminRole | null }>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<AdminRoleDialogComponent>);
  private readonly fb = inject(FormBuilder);
  protected readonly form = this.fb.nonNullable.group({
    name: [
      this.data.role?.name ?? '',
      [
        Validators.required,
        Validators.maxLength(64),
        Validators.pattern(/^[A-Za-z0-9][A-Za-z0-9 _-]*$/),
      ],
    ],
  });

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.dialogRef.close(this.form.controls.name.value.trim());
  }
}

@Component({
  selector: 'app-identity-confirm-dialog',
  standalone: true,
  imports: [MatButtonModule, MatDialogModule, MatIconModule],
  templateUrl: './identity-confirm-dialog.component.html',
})
export class IdentityConfirmDialogComponent {
  protected readonly data = inject<{ title: string; message: string }>(MAT_DIALOG_DATA);
}
