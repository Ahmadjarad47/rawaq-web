import { TestBed } from '@angular/core/testing';
import { I18n } from './i18n.service';

describe('I18n.date', () => {
  let i18n: I18n;
  beforeEach(() => { i18n = TestBed.inject(I18n); });

  it('formats a date-only value', () => {
    expect(i18n.date('2026-12-08', { year: 'numeric', month: '2-digit', day: '2-digit' })).toMatch(/2026/);
  });

  it('formats a full timestamp instead of throwing (invoicedAt)', () => {
    expect(() => i18n.date('2026-12-08T08:30:00Z')).not.toThrow();
    expect(i18n.date('2026-12-08T08:30:00Z', { year: 'numeric' })).toMatch(/2026/);
  });
});
