import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

export interface DeleteConfirmationDialogData {
  title: string;
  question: string;
  recordName: string;
  impact: string;
}

@Component({
  selector: 'app-delete-confirmation-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatDialogModule, MatIconModule],
  template: `
    <section class="delete-confirmation-dialog" aria-labelledby="delete-confirmation-title">
      <span class="warning-icon" aria-hidden="true"><mat-icon>priority_high</mat-icon></span>
      <h2 id="delete-confirmation-title">{{ data.title }}</h2>
      <div class="warning-message">
        <p>{{ data.question }}</p>
        <p><strong>{{ data.recordName }}</strong> {{ data.impact }}</p>
      </div>
      <footer>
        <button class="btn cancel-button" type="button" (click)="close(false)">Cancel</button>
        <button class="btn confirm-button" type="button" (click)="close(true)">Confirm</button>
      </footer>
    </section>
  `,
  styles: [`
    :host {
      display: block;
      color: var(--text-on-brand);
    }

    .delete-confirmation-dialog {
      display: flex;
      box-sizing: border-box;
      flex-direction: column;
      align-items: center;
      background: var(--brand-primary);
      color: var(--text-on-brand);
      padding: 1.25rem 1.5rem 1rem;
      text-align: center;
    }

    .warning-icon {
      display: grid;
      width: 48px;
      height: 48px;
      flex: 0 0 auto;
      place-items: center;
      border-radius: 50%;
      background: #ffeb3b;
      color: #fff;
    }

    .warning-icon mat-icon {
      width: 28px;
      height: 28px;
      font-size: 28px;
    }

    h2 {
      margin: 0.7rem 0 0;
      color: var(--text-on-brand);
      font-size: 1.25rem;
      font-weight: 700;
      line-height: 1.25;
    }

    .warning-message {
      margin-top: 0.75rem;
      border-radius: var(--radius-card);
      padding: 0.75rem 1rem;
      background: var(--brand-hover);
      color: var(--text-on-brand);
    }

    .warning-message p {
      margin: 0;
      font-size: 0.9375rem;
      line-height: 1.5;
      overflow-wrap: anywhere;
    }

    .warning-message p + p {
      margin-top: 0.25rem;
      color: var(--text-on-brand);
      font-size: 0.8125rem;
    }

    .warning-message p + p strong {
      color: #fff;
      font-weight: 600;
    }

    footer {
      display: grid;
      width: 100%;
      grid-template-columns: repeat(2, minmax(160px, 190px));
      justify-content: center;
      gap: 0.75rem;
      margin-top: 0.875rem;
    }

    footer .btn {
      min-height: 38px !important;
      border-radius: 8px !important;
      padding: 0.45rem 0.75rem !important;
      font-size: 0.875rem !important;
      font-weight: 700 !important;
    }

    .cancel-button {
      border-color: #dc3545 !important;
      background: #dc3545 !important;
      color: #fff !important;
    }

    .confirm-button {
      border-color: #28a745 !important;
      background: #28a745 !important;
      color: #fff !important;
    }

    @media (max-width: 480px) {
      .delete-confirmation-dialog {
        padding: 1rem 0.75rem 0.75rem;
      }

      h2 {
        font-size: 1.125rem;
      }

      footer {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 0.75rem;
      }

      footer .btn {
        min-width: 0;
      }
    }
  `],
})
export class DeleteConfirmationDialogComponent {
  readonly data = inject<DeleteConfirmationDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<DeleteConfirmationDialogComponent, boolean>);

  close(confirmed: boolean): void {
    this.dialogRef.close(confirmed);
  }
}
