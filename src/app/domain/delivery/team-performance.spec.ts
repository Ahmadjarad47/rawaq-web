import { describe, expect, it } from 'vitest';
import { DEFAULT_COMMISSION, commissionErrors, isRangeValid, onTimeTone, periodFor, ratingStars } from './team-performance';

describe('team performance rules', () => {
  it('R1: a period is ordered and at most 366 days', () => {
    expect(isRangeValid('2026-01-01', '2026-01-31')).toBe(true);
    expect(isRangeValid('2026-01-05', '2026-01-05')).toBe(true);
    expect(isRangeValid('2026-02-01', '2026-01-01')).toBe(false);
    expect(isRangeValid('2025-01-01', '2026-01-01')).toBe(true);
    expect(isRangeValid('2025-01-01', '2026-01-02')).toBe(false);
    expect(isRangeValid('', '2026-01-02')).toBe(false);
  });

  it('the presets are this month so far, last month, and the last 90 days', () => {
    expect(periodFor('thisMonth', '2026-12-12')).toEqual({ from: '2026-12-01', to: '2026-12-12' });
    expect(periodFor('lastMonth', '2026-12-12')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(periodFor('lastMonth', '2026-01-09')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
    expect(periodFor('last90', '2026-12-12')).toEqual({ from: '2026-09-14', to: '2026-12-12' });
    expect(isRangeValid(periodFor('last90', '2026-12-12').from, '2026-12-12')).toBe(true);
  });

  it('the on-time percentage is green from 90, orange from 75, red below and neutral without jobs', () => {
    expect(onTimeTone(100)).toBe('ok');
    expect(onTimeTone(90)).toBe('ok');
    expect(onTimeTone(89.9)).toBe('warn');
    expect(onTimeTone(75)).toBe('warn');
    expect(onTimeTone(74.9)).toBe('bad');
    expect(onTimeTone(null)).toBe('neutral');
  });

  it('R13: a rate is 0..999.999 with at most three decimals', () => {
    expect(commissionErrors(DEFAULT_COMMISSION)).toEqual([]);
    expect(commissionErrors({ deliveryPerJob: 2, installationPerJob: 999.999 })).toEqual([]);
    expect(commissionErrors({ deliveryPerJob: -1, installationPerJob: 5 })).toEqual(['delivery']);
    expect(commissionErrors({ deliveryPerJob: 1.2345, installationPerJob: 1000 })).toEqual(['delivery', 'installation']);
    expect(commissionErrors({ deliveryPerJob: Number.NaN, installationPerJob: 0.001 })).toEqual(['delivery']);
  });

  it('a rating is shown in stars to the nearest half', () => {
    expect(ratingStars(4.5)).toEqual({ full: 4, half: true });
    expect(ratingStars(4.2)).toEqual({ full: 4, half: false });
    expect(ratingStars(4.3)).toEqual({ full: 4, half: true });
    expect(ratingStars(5)).toEqual({ full: 5, half: false });
    expect(ratingStars(9)).toEqual({ full: 5, half: false });
  });
});
