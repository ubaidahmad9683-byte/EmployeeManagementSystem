import { Pipe, PipeTransform } from '@angular/core';
import { AppDateStyle, formatAppDate } from './date-format';

@Pipe({
  name: 'appDate',
  standalone: true,
})
export class AppDatePipe implements PipeTransform {
  transform(
    value: Date | string | number | null | undefined,
    style: AppDateStyle = 'date',
  ): string | null {
    return value == null || value === '' ? null : formatAppDate(value, style);
  }
}
