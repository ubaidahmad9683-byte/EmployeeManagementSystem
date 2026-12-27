import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of } from 'rxjs';
import { EmployeeCatalogOption } from '../../core/employee-crm.models';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { EmployeeCatalogManagementComponent } from './employee-catalog-management.component';

describe('EmployeeCatalogManagementComponent', () => {
  const dialog = { open: vi.fn(() => ({ afterClosed: () => of(true) })) };
  const initialOption: EmployeeCatalogOption = {
    id: 'designation-1',
    name: 'Software Engineer',
  };

  async function createComponent() {
    const crm = {
      getEmployeeCatalog: vi.fn(() => of([initialOption])),
      createEmployeeCatalogOption: vi.fn((_catalog: string, name: string) =>
        of({ id: 'designation-2', name }),
      ),
      updateEmployeeCatalogOption: vi.fn((_catalog: string, id: string, name: string) =>
        of({ id, name }),
      ),
      deleteEmployeeCatalogOption: vi.fn(() => of(void 0)),
    };
    const snackBar = { open: vi.fn(), openFromComponent: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [EmployeeCatalogManagementComponent],
      providers: [
        { provide: EmployeeCrmService, useValue: crm },
        { provide: MatSnackBar, useValue: snackBar },
        { provide: MatDialog, useValue: dialog },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(EmployeeCatalogManagementComponent);
    fixture.detectChanges();
    return { component: fixture.componentInstance, crm, fixture, snackBar };
  }

  afterEach(() => TestBed.resetTestingModule());

  beforeEach(() => {
    dialog.open.mockReset();
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
  });

  it('creates a designation option', async () => {
    const { component, crm, fixture } = await createComponent();
    component.startCreate();
    component.form.controls.name.setValue('Recruiter');

    component.save();
    fixture.detectChanges();

    expect(crm.createEmployeeCatalogOption).toHaveBeenCalledWith('designations', 'Recruiter');
    expect(component.editorOpen()).toBe(false);
    expect(component.saving()).toBe(false);
  });

  it('updates and deletes catalog options', async () => {
    const { component, crm, fixture } = await createComponent();
    component.startEdit(initialOption);
    component.form.controls.name.setValue('Senior Software Engineer');

    component.save();
    fixture.detectChanges();

    expect(crm.updateEmployeeCatalogOption).toHaveBeenCalledWith(
      'designations',
      initialOption.id,
      'Senior Software Engineer',
    );
    expect(component.editorOpen()).toBe(false);

    component.confirmDelete(initialOption);
    fixture.detectChanges();

    expect(crm.deleteEmployeeCatalogOption).toHaveBeenCalledWith(
      'designations',
      initialOption.id,
    );
    expect(component.saving()).toBe(false);
  });

  it('supports adding skill catalog options', async () => {
    const { component, crm, fixture } = await createComponent();
    component.selectCatalog(4);
    component.startCreate();
    component.form.controls.name.setValue('C#');

    component.save();
    fixture.detectChanges();

    expect(crm.createEmployeeCatalogOption).toHaveBeenCalledWith('skills', 'C#');
    expect(component.editorOpen()).toBe(false);
  });

  it('supports editing and deleting skill catalog options', async () => {
    const { component, crm, fixture } = await createComponent();
    component.selectCatalog(4);
    component.startEdit(initialOption);
    component.form.controls.name.setValue('TypeScript');

    component.save();
    fixture.detectChanges();

    expect(crm.updateEmployeeCatalogOption).toHaveBeenCalledWith(
      'skills',
      initialOption.id,
      'TypeScript',
    );
    expect(component.editorOpen()).toBe(false);

    component.confirmDelete(initialOption);
    fixture.detectChanges();

    expect(crm.deleteEmployeeCatalogOption).toHaveBeenCalledWith('skills', initialOption.id);
  });

  it('creates companies with the company catalog limit', async () => {
    const { component, crm, fixture } = await createComponent();
    component.selectCatalog(3);
    component.startCreate();
    const companyName = 'C'.repeat(180);
    component.form.controls.name.setValue(companyName);

    component.save();
    fixture.detectChanges();

    expect(crm.createEmployeeCatalogOption).toHaveBeenCalledWith('companies', companyName);
    expect(component.editorOpen()).toBe(false);
  });
});
