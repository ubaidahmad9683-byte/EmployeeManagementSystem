import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatDialogModule } from '@angular/material/dialog';
import { AuthService } from './core/auth.service';

@Component({
  selector: 'app-root',
  imports: [
    MatButtonModule,
    MatDialogModule,
    MatIconModule,
    MatToolbarModule,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
  ],
  templateUrl: './app-shell.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly auth = inject(AuthService);
  protected readonly currentYear = new Date().getFullYear();
  protected readonly sidebarOpen = signal(false);
  protected readonly sidebarCollapsed = signal(false);
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly currentUrl = signal(this.router.url);
  protected readonly clientManagementMenuExpanded = signal(
    this.router.url.startsWith('/client-management') || this.router.url.startsWith('/registrations'),
  );
  protected readonly approverManagementMenuExpanded = signal(this.router.url.startsWith('/approvers'));
  protected readonly employeeManagementMenuExpanded = signal(this.router.url.startsWith('/crm/employees'));
  protected readonly workspaceTitle = computed(() => {
    const url = this.currentUrl();
    const titles: Array<[string, string]> = [
      ['/registrations', 'Client Approvals'],
      ['/public-submissions', 'Public Submissions'],
      ['/client-management/overview', 'Client Overview'],
      ['/client-management', 'Client Management'],
      ['/approvers', 'Approver Management'],
      ['/employee-catalogs', 'Employee Catalogs'],
      ['/geography', 'Geography Catalog'],
      ['/user-role-management', 'User & Role Management'],
      ['/job-management', 'Job Management'],
      ['/manpower-management', 'Manpower Management'],
      ['/project-management', 'Project Management'],
      ['/billing-invoicing', 'Billing & Invoicing'],
      ['/safety-slip-management', 'Safety Slip Management'],
      ['/performance-management', 'Performance Management'],
      ['/refer-and-earn', 'Refer & Earn'],
      ['/reports-analytics', 'Reports & Analytics'],
      ['/crm/employees/new', 'Add Employee'],
      ['/crm/employees', 'Employee Management'],
      ['/client/profile', 'My Profile'],
      ['/client/approvals', 'Client Approvals'],
      ['/client/requirements', 'New Requirements'],
      ['/client/service-status', 'Service Status'],
      ['/client/invoices', 'Billing & Invoices'],
      ['/client/safety-slips', 'Safety Slips'],
      ['/client/performance', 'Performance Reports'],
      ['/client/referrals', 'Refer & Earn'],
      ['/client/notifications', 'Notifications'],
      ['/dashboard', 'Overview'],
    ];
    const match = titles.find(([route]) => url.startsWith(route));
    return match?.[1]
      ?? (this.auth.userRoles().includes('Client')
        ? 'Client Workspace'
        : 'Business Workspace');
  });

  constructor() {
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) {
        this.currentUrl.set(event.urlAfterRedirects);
        this.clientManagementMenuExpanded.set(
          event.urlAfterRedirects.startsWith('/client-management') ||
          event.urlAfterRedirects.startsWith('/registrations'),
        );
        this.approverManagementMenuExpanded.set(event.urlAfterRedirects.startsWith('/approvers'));
        this.employeeManagementMenuExpanded.set(event.urlAfterRedirects.startsWith('/crm/employees'));
      }
    });
  }

  protected toggleClientManagementMenu(): void {
    this.clientManagementMenuExpanded.update(expanded => !expanded);
  }

  protected toggleApproverManagementMenu(): void {
    this.approverManagementMenuExpanded.update(expanded => !expanded);
  }

  protected toggleEmployeeManagementMenu(): void {
    this.employeeManagementMenuExpanded.update(expanded => !expanded);
  }

  protected toggleSidebar(): void {
    if (this.isNarrowViewport()) {
      this.sidebarOpen.update(open => !open);
      return;
    }

    this.sidebarCollapsed.update(collapsed => !collapsed);
  }

  protected navigationExpanded(): boolean {
    return this.isNarrowViewport() ? this.sidebarOpen() : !this.sidebarCollapsed();
  }

  protected navigationToggleLabel(): string {
    if (this.isNarrowViewport()) {
      return this.sidebarOpen() ? 'Close navigation' : 'Open navigation';
    }

    return this.sidebarCollapsed() ? 'Expand navigation' : 'Collapse navigation';
  }

  protected closeSidebar(): void {
    this.sidebarOpen.set(false);
  }

  private isNarrowViewport(): boolean {
    return (this.document.defaultView?.innerWidth ?? 1024) <= 800;
  }

  protected signOut(): void {
    this.closeSidebar();
    this.auth.logoutFromServer().subscribe({
      next: () => void this.router.navigate(['/login']),
      error: () => {
        this.auth.logout();
        void this.router.navigate(['/login']);
      },
    });
  }
}
