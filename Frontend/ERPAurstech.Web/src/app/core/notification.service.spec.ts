import { TestBed } from '@angular/core/testing';
import { MAT_SNACK_BAR_DATA, MatSnackBar, MatSnackBarRef } from '@angular/material/snack-bar';
import { NotificationService } from './notification.service';
import { NotificationToastComponent } from './notification-toast.component';

describe('NotificationService', () => {
  const openFromComponent = vi.fn();

  beforeEach(async () => {
    openFromComponent.mockReset();
    await TestBed.configureTestingModule({
      imports: [NotificationToastComponent],
      providers: [
        { provide: MatSnackBar, useValue: { openFromComponent } },
        { provide: MAT_SNACK_BAR_DATA, useValue: { kind: 'warning', message: 'Example warning' } },
        { provide: MatSnackBarRef, useValue: { dismiss: vi.fn() } },
      ],
    }).compileComponents();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('uses the Material live region instead of nesting one in toast content', () => {
    const fixture = TestBed.createComponent(NotificationToastComponent);
    fixture.detectChanges();
    const toast = fixture.nativeElement.querySelector('.notification-toast') as HTMLElement;

    expect(toast.hasAttribute('aria-live')).toBe(false);
    expect(toast.hasAttribute('role')).toBe(false);
  });

  it('uses assertive announcements only for error notifications', () => {
    const notifications = TestBed.inject(NotificationService);

    notifications.error('Something failed');
    notifications.warning('Check this');

    expect(openFromComponent).toHaveBeenNthCalledWith(
      1,
      NotificationToastComponent,
      expect.objectContaining({ politeness: 'assertive' }),
    );
    expect(openFromComponent).toHaveBeenNthCalledWith(
      2,
      NotificationToastComponent,
      expect.objectContaining({ politeness: 'polite' }),
    );
  });
});
