import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { Router } from '@angular/router';

@Component({
  selector: 'app-session-expired-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatDialogModule, MatIconModule],
  templateUrl: './session-expired-dialog.component.html',
  styleUrl: './session-expired-dialog.component.scss',
})
export class SessionExpiredDialogComponent {
  private readonly dialogRef = inject(MatDialogRef<SessionExpiredDialogComponent>);
  private readonly router = inject(Router);

  loginAgain(): void {
    this.dialogRef.close();
    void this.router.navigate(['/login']);
  }
}
