import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of } from 'rxjs';
import { EmployeeCrmService } from '../../core/employee-crm.service';
import { GeographyManagementComponent } from './geography-management.component';

describe('GeographyManagementComponent', () => {
  const dialog = { open: vi.fn(() => ({ afterClosed: () => of(true) })) };

  async function createComponent() {
    const crm = {
      getCountries: vi.fn(() => of([{ id: 'country-id', name: 'India' }])),
      getStates: vi.fn(() =>
        of([{ id: 'state-id', countryId: 'country-id', name: 'Maharashtra' }]),
      ),
      getDistricts: vi.fn(() =>
        of([{ id: 'district-id', stateId: 'state-id', name: 'Pune' }]),
      ),
      createCountry: vi.fn((_name: string) => of({ id: 'new-country-id', name: 'Canada' })),
      updateCountry: vi.fn((_id: string, name: string) => of({ id: 'country-id', name })),
      deleteCountry: vi.fn(() => of(void 0)),
      createState: vi.fn((_countryId: string, name: string) =>
        of({ id: 'new-state-id', countryId: 'country-id', name }),
      ),
      updateState: vi.fn((_id: string, name: string) =>
        of({ id: 'state-id', countryId: 'country-id', name }),
      ),
      deleteState: vi.fn(() => of(void 0)),
      createDistrict: vi.fn((_stateId: string, name: string) =>
        of({ id: 'new-district-id', stateId: 'state-id', name }),
      ),
      updateDistrict: vi.fn((_id: string, name: string) =>
        of({ id: 'district-id', stateId: 'state-id', name }),
      ),
      deleteDistrict: vi.fn(() => of(void 0)),
      getSubDistricts: vi.fn(() =>
        of([{ id: 'sub-district-id', districtId: 'district-id', name: 'Haveli' }]),
      ),
      createSubDistrict: vi.fn((_districtId: string, name: string) =>
        of({ id: 'new-sub-district-id', districtId: 'district-id', name }),
      ),
      updateSubDistrict: vi.fn((_id: string, name: string) =>
        of({ id: 'sub-district-id', districtId: 'district-id', name }),
      ),
      deleteSubDistrict: vi.fn(() => of(void 0)),
    };

    await TestBed.configureTestingModule({
      imports: [GeographyManagementComponent],
      providers: [
        { provide: EmployeeCrmService, useValue: crm },
        { provide: MatSnackBar, useValue: { open: vi.fn(), openFromComponent: vi.fn() } },
        { provide: MatDialog, useValue: dialog },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(GeographyManagementComponent);
    fixture.detectChanges();
    return { component: fixture.componentInstance, crm, fixture };
  }

  afterEach(() => TestBed.resetTestingModule());

  beforeEach(() => {
    dialog.open.mockReset();
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
  });

  it('creates, updates, and deletes countries', async () => {
    const { component, crm } = await createComponent();
    component.startCreate();
    component.form.controls.name.setValue('Canada');
    component.save();
    expect(crm.createCountry).toHaveBeenCalledWith('Canada');

    component.startEdit({ id: 'country-id', name: 'India' });
    component.form.controls.name.setValue('Republic of India');
    component.save();
    expect(crm.updateCountry).toHaveBeenCalledWith('country-id', 'Republic of India');

    component.confirmDelete({ id: 'country-id', name: 'Republic of India' });
    expect(crm.deleteCountry).toHaveBeenCalledWith('country-id');
  });

  it('creates states and districts using their selected parent IDs', async () => {
    const { component, crm } = await createComponent();

    component.selectTab(1);
    component.startCreate();
    component.form.controls.name.setValue('Goa');
    component.save();
    expect(crm.createState).toHaveBeenCalledWith('country-id', 'Goa');
    component.startEdit({ id: 'state-id', countryId: 'country-id', name: 'Maharashtra' });
    component.form.controls.name.setValue('Goa State');
    component.save();
    expect(crm.updateState).toHaveBeenCalledWith('state-id', 'Goa State');
    component.confirmDelete({ id: 'state-id', countryId: 'country-id', name: 'Goa State' });
    expect(crm.deleteState).toHaveBeenCalledWith('state-id');

    component.selectTab(2);
    component.startCreate();
    component.form.controls.name.setValue('Mumbai');
    component.save();
    expect(crm.createDistrict).toHaveBeenCalledWith('state-id', 'Mumbai');
    component.startEdit({ id: 'district-id', stateId: 'state-id', name: 'Pune' });
    component.form.controls.name.setValue('Mumbai District');
    component.save();
    expect(crm.updateDistrict).toHaveBeenCalledWith('district-id', 'Mumbai District');
    component.confirmDelete({ id: 'district-id', stateId: 'state-id', name: 'Mumbai District' });
    expect(crm.deleteDistrict).toHaveBeenCalledWith('district-id');

    component.selectTab(3);
    component.startCreate();
    component.form.controls.name.setValue('Haveli');
    component.save();
    expect(crm.createSubDistrict).toHaveBeenCalledWith('district-id', 'Haveli');
    component.startEdit({ id: 'sub-district-id', districtId: 'district-id', name: 'Haveli' });
    component.form.controls.name.setValue('Shirur');
    component.save();
    expect(crm.updateSubDistrict).toHaveBeenCalledWith('sub-district-id', 'Shirur');
    component.confirmDelete({ id: 'sub-district-id', districtId: 'district-id', name: 'Shirur' });
    expect(crm.deleteSubDistrict).toHaveBeenCalledWith('sub-district-id');
  });

  it('does not delete geography records when the dialog is cancelled', async () => {
    dialog.open.mockReturnValue({ afterClosed: () => of(false) });
    const { component, crm } = await createComponent();

    component.confirmDelete({ id: 'country-id', name: 'India' });

    expect(crm.deleteCountry).not.toHaveBeenCalled();
  });
});
