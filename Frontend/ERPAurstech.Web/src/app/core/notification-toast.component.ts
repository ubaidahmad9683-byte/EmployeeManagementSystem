import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MAT_SNACK_BAR_DATA, MatSnackBarRef } from '@angular/material/snack-bar';
import { MatIconModule } from '@angular/material/icon';

export type NotificationKind = 'success' | 'error' | 'warning';

export interface NotificationToastData {
  kind: NotificationKind;
  message: string;
}

@Component({
  selector: 'app-notification-toast',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  templateUrl: './notification-toast.component.html',
  styleUrl: './notification-toast.component.scss',
})
export class NotificationToastComponent {
  readonly data = inject<NotificationToastData>(MAT_SNACK_BAR_DATA);
  private readonly snackBarRef = inject(MatSnackBarRef<NotificationToastComponent>);

  protected get title(): string {
    return this.data.kind.toUpperCase();
  }

  protected get icon(): string {
    switch (this.data.kind) {
      case 'success': return 'check';
      case 'error': return 'close';
      case 'warning': return 'warning_amber';
    }
  }

  protected dismiss(): void {
    this.snackBarRef.dismiss();
  }
}
