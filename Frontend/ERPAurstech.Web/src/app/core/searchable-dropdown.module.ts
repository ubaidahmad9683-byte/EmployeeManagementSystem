import { NgModule } from '@angular/core';
import {
  SearchableMatSelectDirective,
  SearchableNativeSelectDirective,
} from './searchable-dropdown.directives';

@NgModule({
  imports: [SearchableMatSelectDirective, SearchableNativeSelectDirective],
  exports: [SearchableMatSelectDirective, SearchableNativeSelectDirective],
})
export class SearchableDropdownModule {}
