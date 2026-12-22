import { formatDate } from '@angular/common';
import { MAT_NATIVE_DATE_FORMATS, MatDateFormats } from '@angular/material/core';

export const APP_DATE_FORMAT = 'MMMM dd, yyyy';
export const APP_DATE_TIME_FORMAT = 'MMMM dd, yyyy, h:mm a';
export const APP_TIME_FORMAT = 'h:mm a';
export const APP_DATE_LOCALE = 'en-US';

export type AppDateStyle = 'date' | 'dateTime' | 'time';

export const APP_DATE_PICKER_FORMATS: MatDateFormats = {
  ...MAT_NATIVE_DATE_FORMATS,
  display: {
    ...MAT_NATIVE_DATE_FORMATS.display,
    dateInput: (date: Date) => formatDate(date, 'dd-MM-yyyy', APP_DATE_LOCALE),
  },
};

export function parseDateOnly(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null;
}

export function serializeDateOnly(value: Date): string {
  const year = `${value.getFullYear()}`.padStart(4, '0');
  const month = `${value.getMonth() + 1}`.padStart(2, '0');
  const day = `${value.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatAppDate(value: Date | string | number, style: AppDateStyle = 'date'): string {
  const format = style === 'dateTime'
    ? APP_DATE_TIME_FORMAT
    : style === 'time'
      ? APP_TIME_FORMAT
      : APP_DATE_FORMAT;
  const normalizedValue = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? parseDateOnly(value) ?? value
    : value;

  return formatDate(normalizedValue, format, APP_DATE_LOCALE);
}
