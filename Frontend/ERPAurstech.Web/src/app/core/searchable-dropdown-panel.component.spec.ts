import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { SearchableDropdownPanelComponent } from './searchable-dropdown-panel.component';

describe('SearchableDropdownPanelComponent', () => {
  it('filters options by case-insensitive partial text', () => {
    const component = new SearchableDropdownPanelComponent();
    component.options = [
      { value: 'staffing', label: 'Staffing' },
      { value: 'it', label: 'IT Services' },
      { value: 'business', label: 'Business Services' },
    ];
    component.searchText.set('sErV');

    expect(component.filteredOptions().map(option => option.label)).toEqual([
      'IT Services',
      'Business Services',
    ]);
  });

  it('returns no options when the search has no matches', () => {
    const component = new SearchableDropdownPanelComponent();
    component.options = [{ value: 'staffing', label: 'Staffing' }];
    component.searchText.set('manufacturing');

    expect(component.filteredOptions()).toEqual([]);
  });
});
