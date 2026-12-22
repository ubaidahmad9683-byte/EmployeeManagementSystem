import { AppDatePipe } from './app-date.pipe';
import { parseDateOnly, serializeDateOnly } from './date-format';

describe('application date format', () => {
  const pipe = new AppDatePipe();

  it('formats date-only values as a full month, two-digit day, and four-digit year', () => {
    expect(pipe.transform('2026-12-25')).toBe('December 25, 2026');
  });

  it('keeps the time visible for date-time values', () => {
    expect(pipe.transform(new Date(2026, 11, 25, 15, 5), 'dateTime'))
      .toBe('December 25, 2026, 3:05 PM');
  });

  it('round-trips date-only values without timezone conversion', () => {
    const parsedDate = parseDateOnly('2026-12-25');

    expect(parsedDate).toEqual(new Date(2026, 11, 25));
    expect(serializeDateOnly(parsedDate!)).toBe('2026-12-25');
    expect(parseDateOnly('2026-02-30')).toBeNull();
  });
});
