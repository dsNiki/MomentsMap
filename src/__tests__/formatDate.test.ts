// formatDate unit tesztek – formatDate, formatDateTime

import { formatDate, formatDateTime, MISSING } from '@/utils/formatDate';

describe('formatDate', () => {
  it('formats an ISO date as YYYY.MM.DD', () => {
    expect(formatDate('2024-06-15T14:32:00')).toBe('2024.06.15');
  });

  it('formats a date-only string', () => {
    // A csak dátumot tartalmazó alakot a Date UTC éjfélként értelmezi, a kiírás viszont
    // helyi idő szerinti – UTC vagy pozitív eltolású zónában (CI, CET) ugyanaz a nap.
    expect(formatDate('2024-06-15')).toBe('2024.06.15');
  });

  it('zero-pads single-digit months and days', () => {
    expect(formatDate('2024-01-02T00:00:00')).toBe('2024.01.02');
    expect(formatDate('2024-09-09T00:00:00')).toBe('2024.09.09');
  });

  it('returns MISSING for null input', () => {
    expect(formatDate(null)).toBe(MISSING);
  });

  it('returns MISSING for undefined input', () => {
    expect(formatDate(undefined)).toBe(MISSING);
  });

  it('returns MISSING for an empty string', () => {
    expect(formatDate('')).toBe(MISSING);
  });

  it('returns MISSING for an unparsable string', () => {
    expect(formatDate('nem datum')).toBe(MISSING);
  });
});

describe('formatDateTime', () => {
  it('formats an ISO date as YYYY.MM.DD HH:mm', () => {
    expect(formatDateTime('2024-06-15T14:32:00')).toBe('2024.06.15 14:32');
  });

  it('zero-pads single-digit hours and minutes', () => {
    expect(formatDateTime('2024-06-15T04:05:00')).toBe('2024.06.15 04:05');
    expect(formatDateTime('2024-01-02T00:00:00')).toBe('2024.01.02 00:00');
  });

  it('formats a date-only string with a midnight time', () => {
    expect(formatDateTime('2024-06-15T00:00:00')).toBe('2024.06.15 00:00');
  });

  it('returns MISSING for null input', () => {
    expect(formatDateTime(null)).toBe(MISSING);
  });

  it('returns MISSING for undefined input', () => {
    expect(formatDateTime(undefined)).toBe(MISSING);
  });

  it('returns MISSING for an empty string', () => {
    expect(formatDateTime('')).toBe(MISSING);
  });

  it('returns MISSING for an unparsable string', () => {
    expect(formatDateTime('nem datum')).toBe(MISSING);
  });
});
