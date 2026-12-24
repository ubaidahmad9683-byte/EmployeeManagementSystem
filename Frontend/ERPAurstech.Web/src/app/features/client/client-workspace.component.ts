import { CurrencyPipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Observable, finalize, forkJoin } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { ClientWorkspaceService } from '../../core/client-workspace.service';
import { PermissionsService } from '../../core/permissions.service';
import {
  ClientBilling,
  ClientInvoice,
  ClientPerformance,
  ClientProfile,
  ClientReferral,
  ClientRequirement,
  ClientSafetySlip,
} from '../../core/client-workspace.models';
import { ClientDashboardResponse, UserNotificationResponse } from '../../core/auth.models';
import { AppDateInputComponent } from '../../core/app-date-input.component';
import { AppDatePipe } from '../../core/app-date.pipe';
import { SearchableDropdownModule } from '../../core/searchable-dropdown.module';
import {
  ClientApprovalApplication,
  ClientApprovalHistory,
} from '../../core/client-approvals.models';

type ClientSection =
  | 'profile'
  | 'approvals'
  | 'requirements'
  | 'manpower'
  | 'service-status'
  | 'invoices'
  | 'safety-slips'
  | 'performance'
  | 'referrals'
  | 'notifications';

@Component({
  selector: 'app-client-workspace',
  imports: [AppDateInputComponent, AppDatePipe, CurrencyPipe, FormsModule, MatButtonModule, MatIconModule, RouterLink, SearchableDropdownModule],
  templateUrl: './client-workspace.component.html',
  styleUrl: './client-workspace.component.scss',
})
export class ClientWorkspaceComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly workspace = inject(ClientWorkspaceService);
  private readonly auth = inject(AuthService);
  private readonly permissions = inject(PermissionsService);

  protected readonly section = signal<ClientSection>('profile');
  protected readonly loading = signal(true);
  protected readonly loadError = signal(false);
  protected readonly successMessage = signal('');
  protected readonly profile = signal<ClientProfile | null>(null);
  protected readonly approval = signal<ClientApprovalApplication | null>(null);
  protected readonly approvalHistory = signal<ClientApprovalHistory[]>([]);
  protected readonly requirements = signal<ClientRequirement[]>([]);
  protected readonly invoices = signal<ClientInvoice[]>([]);
  protected readonly billingHistory = signal<ClientBilling[]>([]);
  protected readonly safetySlips = signal<ClientSafetySlip[]>([]);
  protected readonly performance = signal<ClientPerformance[]>([]);
  protected readonly referrals = signal<ClientReferral[]>([]);
  protected readonly serviceStatus = signal<ClientDashboardResponse | null>(null);
  protected readonly notifications = signal<UserNotificationResponse[]>([]);
  protected readonly editingRequirementId = signal<string | null>(null);
  protected readonly editingReferralId = signal<string | null>(null);
  protected readonly sectionTitle = signal('My Profile');

  protected profileForm = { contactPersonName: '', mobileNumber: '', companyAddress: '' };
  protected requirementForm = this.emptyRequirementForm();
  protected referralForm = this.emptyReferralForm();
  constructor() {
    this.permissions.load().pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
      },
      error: () => this.loadError.set(true),
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const section = params.get('section') as ClientSection | null;
      const validSections: ClientSection[] = [
        'profile', 'approvals', 'requirements', 'manpower', 'service-status',
        'invoices', 'safety-slips', 'performance', 'referrals', 'notifications',
      ];
      const selected = section && validSections.includes(section) ? section : 'profile';
      this.section.set(selected);
      this.sectionTitle.set(this.titleFor(selected));
      this.loadSection();
    });
  }

  protected allows(permission: string): boolean {
    return this.permissions.loaded() && this.permissions.allows(permission);
  }

  protected downloadInvoice(item: ClientInvoice): void {
    this.download(
      this.workspace.downloadInvoice(item.invoiceId),
      `${item.invoiceNumber}.csv`,
    );
  }

  protected downloadSafetySlip(item: ClientSafetySlip): void {
    this.download(
      this.workspace.downloadSafetySlip(item.safetySlipId),
      `${item.slipNumber}`,
    );
  }

  protected saveProfile(): void {
    this.mutate(
      this.workspace.updateProfile(this.profileForm),
      'Profile updated.',
    );
  }

  protected editRequirement(item: ClientRequirement): void {
    this.editingRequirementId.set(item.id);
    this.requirementForm = {
      jobRole: item.jobRole,
      description: item.description ?? '',
      requiredCount: item.requiredCount,
      requiredExperienceYears: item.requiredExperienceYears,
      workLocation: item.workLocation,
      joiningDate: item.joiningDate ?? '',
      shiftDetails: item.shiftDetails ?? '',
    };
  }

  protected cancelRequirementEdit(): void {
    this.editingRequirementId.set(null);
    this.requirementForm = this.emptyRequirementForm();
  }

  protected saveRequirement(): void {
    const id = this.editingRequirementId();
    const operation = id
      ? this.workspace.updateRequirement(id, this.requirementPayload())
      : this.workspace.createRequirement(this.requirementPayload());
    this.mutate(operation, id ? 'Requirement updated.' : 'Requirement submitted.');
    this.editingRequirementId.set(null);
    this.requirementForm = this.emptyRequirementForm();
  }

  protected saveManpowerRequest(): void {
    const id = this.editingRequirementId();
    const operation = id
      ? this.workspace.updateManpower(id, this.requirementPayload())
      : this.workspace.requestManpower(this.requirementPayload());
    this.mutate(operation, id ? 'Manpower change request submitted.' : 'Manpower request submitted.');
    this.editingRequirementId.set(null);
    this.requirementForm = this.emptyRequirementForm();
  }

  protected editReferral(item: ClientReferral): void {
    this.editingReferralId.set(item.id);
    this.referralForm = {
      category: item.category,
      referredName: item.referredName,
      referredContact: item.referredContact ?? '',
      details: item.details ?? '',
    };
  }

  protected cancelReferralEdit(): void {
    this.editingReferralId.set(null);
    this.referralForm = this.emptyReferralForm();
  }

  protected saveReferral(): void {
    const id = this.editingReferralId();
    const operation = id
      ? this.workspace.updateReferral(id, this.referralForm)
      : this.workspace.createReferral(this.referralForm);
    this.mutate(operation, id ? 'Referral updated.' : 'Referral submitted.');
    this.editingReferralId.set(null);
    this.referralForm = this.emptyReferralForm();
  }

  protected markRead(notification: UserNotificationResponse): void {
    this.auth.markNotificationAsRead(notification.id).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => this.notifications.update(items => items.map(item =>
        item.id === notification.id ? { ...item, readAt: new Date().toISOString() } : item,
      )),
      error: () => {
        this.loadError.set(true);
      },
    });
  }

  private loadSection(preserveMessage = false): void {
    this.loading.set(true);
    this.loadError.set(false);
    if (!preserveMessage) {
      this.successMessage.set('');
    }
    switch (this.section()) {
      case 'profile':
        this.load(this.workspace.getProfile(), item => {
          this.profile.set(item);
          this.profileForm = {
            contactPersonName: item.contactPersonName,
            mobileNumber: item.mobileNumber,
            companyAddress: item.companyAddress,
          };
        });
        break;
      case 'approvals':
        forkJoin({
          application: this.workspace.getApproval(),
          history: this.workspace.getApprovalHistory(),
        }).pipe(
          takeUntilDestroyed(this.destroyRef),
          finalize(() => this.loading.set(false)),
        ).subscribe({
          next: result => {
            this.approval.set(result.application);
            this.approvalHistory.set(result.history);
          },
          error: () => this.loadError.set(true),
        });
        break;
      case 'requirements': this.load(this.workspace.getRequirements(), items => this.requirements.set(items)); break;
      case 'manpower': this.load(this.workspace.getManpower(), items => this.requirements.set(items)); break;
      case 'service-status': this.load(this.workspace.getServiceStatus(), item => this.serviceStatus.set(item)); break;
      case 'invoices':
        forkJoin({
          billing: this.workspace.getBillingHistory(),
          invoices: this.workspace.getInvoices(),
        }).pipe(
          takeUntilDestroyed(this.destroyRef),
          finalize(() => this.loading.set(false)),
        ).subscribe({
          next: result => {
            this.billingHistory.set(result.billing);
            this.invoices.set(result.invoices);
          },
          error: () => this.loadError.set(true),
        });
        break;
      case 'safety-slips': this.load(this.workspace.getSafetySlips(), items => this.safetySlips.set(items)); break;
      case 'performance': this.load(this.workspace.getPerformance(), items => this.performance.set(items)); break;
      case 'referrals': this.load(this.workspace.getReferrals(), items => this.referrals.set(items)); break;
      case 'notifications':
        this.load(this.auth.getRecentNotifications(50), items => this.notifications.set(items));
        break;
    }
  }

  private load<T>(request: Observable<T>, accept: (result: T) => void): void {
    request.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loading.set(false)),
    ).subscribe({
      next: accept,
      error: () => this.loadError.set(true),
    });
  }

  private mutate(request: Observable<unknown>, message: string): void {
    this.loading.set(true);
    this.loadError.set(false);
    request.pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        this.successMessage.set(message);
        this.loadSection(true);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      },
    });
  }

  private download(request: Observable<Blob>, filename: string): void {
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.loadError.set(true),
    });
  }

  private titleFor(section: ClientSection): string {
    const titles: Record<ClientSection, string> = {
      profile: 'My Profile',
      approvals: 'Client Approvals',
      requirements: 'New Requirements',
      manpower: 'Manpower Requests',
      'service-status': 'Service Status',
      invoices: 'Billing & Invoices',
      'safety-slips': 'Post / Safety Slips',
      performance: 'Performance Reports',
      referrals: 'Refer & Earn',
      notifications: 'Notifications',
    };
    return titles[section];
  }

  private emptyRequirementForm() {
    return {
      jobRole: '',
      description: '',
      requiredCount: 1,
      requiredExperienceYears: null as number | null,
      workLocation: '',
      joiningDate: '',
      shiftDetails: '',
    };
  }

  private requirementPayload() {
    return {
      ...this.requirementForm,
      description: this.requirementForm.description || null,
      joiningDate: this.requirementForm.joiningDate || null,
      shiftDetails: this.requirementForm.shiftDetails || null,
    };
  }

  private emptyReferralForm() {
    return { category: '', referredName: '', referredContact: '', details: '' };
  }

}
