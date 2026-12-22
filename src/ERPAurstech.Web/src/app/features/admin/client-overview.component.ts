import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { ClientApprovalDashboard } from '../../core/client-approvals.models';
import { ClientApprovalsService } from '../../core/client-approvals.service';

@Component({
  selector: 'app-client-overview',
  imports: [MatButtonModule, MatIconModule, RouterLink],
  templateUrl: './client-overview.component.html',
  styleUrl: './client-overview.component.scss',
})
export class ClientOverviewComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly approvals = inject(ClientApprovalsService);

  protected readonly dashboard = signal<ClientApprovalDashboard | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal('');

  ngOnInit(): void {
    this.loadDashboard();
  }

  protected loadDashboard(): void {
    this.loading.set(true);
    this.error.set('');
    this.approvals.getDashboard().pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loading.set(false)),
    ).subscribe({
      next: data => this.dashboard.set(data),
      error: () => this.error.set('Could not load client overview statistics. Try again.'),
    });
  }
}
