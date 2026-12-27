import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { DeleteConfirmationDialogComponent } from './delete-confirmation-dialog.component';

describe('DeleteConfirmationDialogComponent', () => {
  const dialogData = {
    title: 'Delete Job Posting?',
    question: 'Are you sure you want to delete this job posting?',
    recordName: 'Senior Engineer',
    impact: 'will be removed from Job Management.',
  };
  const dialogRef = { close: vi.fn() };

  beforeEach(async () => {
    dialogRef.close.mockClear();
    await TestBed.configureTestingModule({
      imports: [DeleteConfirmationDialogComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: dialogData },
        { provide: MatDialogRef, useValue: dialogRef },
      ],
    }).compileComponents();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('shows the dynamic record details and delete action', () => {
    const fixture = TestBed.createComponent(DeleteConfirmationDialogComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('h2')?.textContent).toContain(dialogData.title);
    expect(fixture.nativeElement.querySelector('.impact-message strong')?.textContent)
      .toBe(dialogData.recordName);
    expect(fixture.nativeElement.querySelector('.delete-confirm-button')?.textContent)
      .toContain('Confirm Delete');
  });

  it('returns the selected result and ignores duplicate actions', () => {
    const component = TestBed.createComponent(DeleteConfirmationDialogComponent).componentInstance;

    component.close(true);
    component.close(false);

    expect(dialogRef.close).toHaveBeenCalledOnce();
    expect(dialogRef.close).toHaveBeenCalledWith(true);
  });
});
