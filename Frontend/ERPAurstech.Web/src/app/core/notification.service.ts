import { Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { NotificationKind, NotificationToastComponent } from './notification-toast.component';

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly snackBar = inject(MatSnackBar);

  success(message: string, duration = 4000): void {
    this.show('success', message, duration);
  }

  error(message: string, duration = 5000): void {
    this.show('error', message, duration);
  }

  warning(message: string, duration = 5000): void {
    this.show('warning', message, duration);
  }

  private show(kind: NotificationKind, message: string, duration: number): void {
    this.snackBar.openFromComponent(NotificationToastComponent, {
      data: { kind, message },
      duration,
      horizontalPosition: 'center',
      verticalPosition: 'top',
      politeness: kind === 'error' ? 'assertive' : 'polite',
      panelClass: ['app-notification-panel'],
    });
  }
}
