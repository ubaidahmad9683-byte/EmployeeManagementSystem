import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { DatePipe } from '@angular/common';
import { EmployeeViewDetails } from '../../core/employee-crm.models';
import { EmployeeCrmService } from '../../core/employee-crm.service';

export interface EmployeeViewDialogData {
  employeeId: string;
}

export type EmployeeViewDialogAction = 'edit' | 'delete';

@Component({
  selector: 'app-employee-view-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, MatButtonModule, MatDialogModule, MatIconModule],
  templateUrl: './employee-view-dialog.component.html',
  styleUrl: './employee-view-dialog.component.scss',
})
export class EmployeeViewDialogComponent implements OnInit {
  readonly data = inject<EmployeeViewDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<EmployeeViewDialogComponent, EmployeeViewDialogAction>>(MatDialogRef);
  private readonly crm = inject(EmployeeCrmService);
  private readonly destroyRef = inject(DestroyRef);

  readonly details = signal<EmployeeViewDetails | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal(false);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.crm.viewEmployee(this.data.employeeId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: details => {
          this.details.set(details);
          this.loading.set(false);
        },
        error: () => {
          this.loadError.set(true);
          this.loading.set(false);
        },
      });
  }

  close(): void {
    this.dialogRef.close();
  }

  edit(): void {
    this.dialogRef.close('edit');
  }

  delete(): void {
    this.dialogRef.close('delete');
  }
}
