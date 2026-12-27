import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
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
    <section
      class="delete-confirmation-dialog"
      aria-labelledby="delete-confirmation-title"
      aria-describedby="delete-confirmation-question delete-confirmation-impact"
    >
      <header class="dialog-header">
        <span class="warning-icon" aria-hidden="true"><mat-icon>delete_outline</mat-icon></span>
        <div>
          <p class="dialog-eyebrow">Confirm deletion</p>
          <h2 id="delete-confirmation-title">{{ data.title }}</h2>
        </div>
      </header>
      <div class="dialog-content">
        <p class="question" id="delete-confirmation-question">{{ data.question }}</p>
        <div class="impact-message" id="delete-confirmation-impact">
          <mat-icon aria-hidden="true">warning_amber</mat-icon>
          <p><strong>{{ data.recordName }}</strong> {{ data.impact }}</p>
        </div>
      </div>
      <footer>
        <button mat-stroked-button class="delete-cancel-button" type="button" [disabled]="closing()" (click)="close(false)">
          Cancel
        </button>
        <button mat-flat-button color="warn" class="delete-confirm-button" type="button" [disabled]="closing()" (click)="close(true)">
          <mat-icon>delete</mat-icon>
          Confirm Delete
        </button>
      </footer>
    </section>
  `,
  styles: [`
    :host {
      display: block;
      color: var(--text-primary);
      font-family: var(--font-family);
    }

    .delete-confirmation-dialog {
      display: flex;
      box-sizing: border-box;
      flex-direction: column;
      gap: 1rem;
      width: 100%;
      background: var(--surface);
      color: var(--text-primary);
      padding: 1.5rem;
    }

    .dialog-header {
      display: flex;
      align-items: center;
      gap: 0.875rem;
      margin: -1.5rem -1.5rem 0;
      border-radius: var(--radius-modal) var(--radius-modal) 0 0;
      padding: 1.25rem 1.5rem;
      background: var(--brand-primary);
      color: var(--text-on-brand);
    }

    .warning-icon {
      display: grid;
      width: 44px;
      height: 44px;
      flex: 0 0 auto;
      place-items: center;
      border-radius: 50%;
      background: rgb(255 255 255 / 16%);
      color: var(--text-on-brand);
    }

    :host .warning-icon mat-icon {
      width: 22px;
      height: 22px;
      font-size: 22px;
    }

    .dialog-eyebrow {
      margin: 0 0 0.2rem;
      color: rgb(255 255 255 / 82%);
      font-size: var(--font-xs);
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }

    h2 {
      margin: 0;
      color: var(--text-on-brand);
      font-size: var(--font-2xl);
      font-weight: 700;
      line-height: 1.25;
    }

    .dialog-content {
      display: grid;
      gap: 0.75rem;
    }

    .question {
      margin: 0;
      color: var(--text-primary);
      font-size: var(--font-md);
      line-height: 1.5;
    }

    .impact-message {
      display: flex;
      align-items: flex-start;
      gap: 0.625rem;
      border: 1px solid var(--danger-border);
      border-radius: var(--radius-card);
      padding: 0.75rem 0.875rem;
      background: var(--danger-bg);
      color: var(--text-primary);
    }

    :host .impact-message mat-icon {
      width: 19px;
      height: 19px;
      flex: 0 0 auto;
      margin-top: 0.05rem;
      color: var(--danger-solid);
      font-size: 19px;
    }

    .impact-message p {
      margin: 0;
      font-size: var(--font-sm);
      line-height: 1.5;
      overflow-wrap: anywhere;
    }

    .impact-message strong {
      font-weight: 700;
    }

    footer {
      display: flex;
      justify-content: flex-end;
      gap: 0.625rem;
      border-top: 1px solid var(--app-border);
      padding-top: 1rem;
    }

    .delete-confirmation-dialog footer button {
      min-height: 40px;
      border-radius: var(--radius-button);
      padding: 0.5rem 1rem;
      font-family: inherit;
      font-size: var(--font-sm);
      font-weight: 600;
    }

    .delete-cancel-button {
      min-width: 104px;
      border-color: var(--app-border) !important;
      background: var(--surface) !important;
      color: var(--text-primary) !important;
    }

    .delete-cancel-button:not(:disabled):hover {
      background: var(--surface-soft) !important;
    }

    .delete-confirm-button {
      min-width: 150px;
      background: var(--danger-solid) !important;
      color: #fff !important;
    }

    .delete-confirm-button:not(:disabled):hover {
      background: #B91C1C !important;
    }

    .delete-confirmation-dialog footer button:focus-visible {
      outline: 3px solid rgb(80 70 199 / 35%);
      outline-offset: 2px;
    }

    @media (max-width: 480px) {
      .delete-confirmation-dialog {
        padding: 1.125rem;
      }

      .dialog-header {
        margin: -1.125rem -1.125rem 0;
        padding: 1rem 1.125rem;
      }

      h2 {
        font-size: var(--font-xl);
      }

      .delete-confirmation-dialog footer {
        gap: 0.5rem;
      }

      .delete-confirmation-dialog footer button {
        flex: 1 1 0;
        min-width: 0;
        padding-inline: 0.625rem;
      }
    }

    @media (max-width: 360px) {
      .delete-confirmation-dialog footer {
        flex-direction: column-reverse;
      }

      .delete-confirmation-dialog footer button {
        width: 100%;
      }
    }
  `],
})
export class DeleteConfirmationDialogComponent {
  readonly data = inject<DeleteConfirmationDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<DeleteConfirmationDialogComponent, boolean>);
  protected readonly closing = signal(false);

  close(confirmed: boolean): void {
    if (this.closing()) return;
    this.closing.set(true);
    this.dialogRef.close(confirmed);
  }
}
