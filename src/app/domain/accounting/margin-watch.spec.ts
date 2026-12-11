import { describe, expect, it } from 'vitest';
import { DEFAULT_MARGIN, marginDrop, marginSettingsErrors, marginTone, sparkPoints } from './margin-watch';

describe('margin watch rules', () => {
  it('R15: the limit is 0..90 with two decimals and the window 1..365 days', () => {
    expect(marginSettingsErrors(DEFAULT_MARGIN)).toEqual([]);
    expect(marginSettingsErrors({ ...DEFAULT_MARGIN, minMarginPercent: 95 })).toEqual(['min']);
    expect(marginSettingsErrors({ ...DEFAULT_MARGIN, minMarginPercent: 25.123 })).toEqual(['min']);
    expect(marginSettingsErrors({ ...DEFAULT_MARGIN, minMarginPercent: -1, lookbackDays: 0 })).toEqual(['min', 'lookback']);
    expect(marginSettingsErrors({ ...DEFAULT_MARGIN, lookbackDays: 366 })).toEqual(['lookback']);
    expect(marginSettingsErrors({ ...DEFAULT_MARGIN, minMarginPercent: 90, lookbackDays: 365 })).toEqual([]);
  });

  it('the drop is how many points the margin fell, never negative', () => {
    expect(marginDrop({ margin: 15, marginBefore: 30 })).toBe(15);
    expect(marginDrop({ margin: 16.67, marginBefore: 16.67 })).toBe(0);
    expect(marginDrop({ margin: 20, marginBefore: 18 })).toBe(0);
  });

  it('a negative margin or no price is red, anything else listed is orange', () => {
    expect(marginTone({ margin: -3, price: 50 })).toBe('bad');
    expect(marginTone({ margin: 0, price: 0 })).toBe('bad');
    expect(marginTone({ margin: 12, price: 50 })).toBe('warn');
  });

  it('the price line runs oldest to newest, the highest cost at the top, and needs two points', () => {
    expect(sparkPoints([{ newCost: 2 }])).toBe('');
    const pts = sparkPoints([{ newCost: 3 }, { newCost: 2 }, { newCost: 1 }], 100, 20, 0).split(' ');
    expect(pts).toEqual(['0.0,20.0', '50.0,10.0', '100.0,0.0']);
  });
});
