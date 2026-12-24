import { describe, expect, it } from 'vitest';
import { DEFAULT_QUOTE_SETTINGS, canRemind, contactErrors, defaultWinLossRange, followUpBadge, isOpenQuote, quoteSettingsErrors, validityError, winLossRangeOk, winRatePct } from './followup';

const TODAY = '2026-12-10';

describe('followUpBadge', () => {
  const q = (over: object) => ({ status: 'contacted' as const, validUntil: '2026-12-24', followUpAt: '2026-12-14', ...over });

  it('a closed quote has nothing to follow', () => {
    expect(followUpBadge(q({ status: 'converted' }), TODAY).kind).toBe('none');
    expect(followUpBadge(q({ status: 'lost', followUpAt: undefined }), TODAY).kind).toBe('none');
  });
  it('past its validity is expired, before everything else', () => {
    expect(followUpBadge(q({ validUntil: '2026-12-07', followUpAt: '2026-12-01' }), TODAY)).toEqual({ kind: 'expired', days: 3 });
  });
  it('the follow-up day: late n days, or today', () => {
    expect(followUpBadge(q({ followUpAt: '2026-12-08' }), TODAY)).toEqual({ kind: 'overdue', days: 2 });
    expect(followUpBadge(q({ followUpAt: TODAY }), TODAY)).toEqual({ kind: 'today', days: 0 });
  });
  it('ending within the window is expiring, further out it is just upcoming', () => {
    expect(followUpBadge(q({ validUntil: '2026-12-12' }), TODAY)).toEqual({ kind: 'expiring', days: 2 });
    expect(followUpBadge(q({ validUntil: TODAY }), TODAY)).toEqual({ kind: 'expiring', days: 0 });
    expect(followUpBadge(q({}), TODAY)).toEqual({ kind: 'upcoming', days: 4 });
    expect(followUpBadge(q({ validUntil: '2026-12-12' }), TODAY, 1).kind).toBe('upcoming');
  });
  it('a contact message is a question: it never expires, but its follow-up day still counts', () => {
    expect(followUpBadge(q({ source: 'contact', validUntil: '2026-12-01' }), TODAY)).toEqual({ kind: 'upcoming', days: 4 });
    expect(followUpBadge(q({ source: 'contact', validUntil: TODAY, followUpAt: '2026-12-08' }), TODAY)).toEqual({ kind: 'overdue', days: 2 });
    expect(canRemind({ status: 'new', remindersSent: 0, source: 'contact' }, 2)).toBe(false);
    expect(canRemind({ status: 'new', remindersSent: 0, source: 'configurator' }, 2)).toBe(true);
  });
  it('no follow-up day and far validity is none; a quote without dates is none', () => {
    expect(followUpBadge(q({ followUpAt: undefined }), TODAY).kind).toBe('none');
    expect(followUpBadge({ status: 'new' }, TODAY).kind).toBe('none');
  });
});

describe('quote follow-up rules', () => {
  it('isOpenQuote: new and contacted only', () => {
    expect((['new', 'contacted', 'converted', 'lost'] as const).map(isOpenQuote)).toEqual([true, true, false, false]);
  });
  it('contactErrors: the next day is today..today+90 and the note at most 300', () => {
    expect(contactErrors('', 'x', TODAY)).toEqual([]);
    expect(contactErrors(TODAY, '', TODAY)).toEqual([]);
    expect(contactErrors('2027-03-10', '', TODAY)).toEqual([]);
    expect(contactErrors('2026-12-09', '', TODAY)).toEqual(['nextFollowUp']);
    expect(contactErrors('2027-03-11', '', TODAY)).toEqual(['nextFollowUp']);
    expect(contactErrors('', 'ن'.repeat(301), TODAY)).toEqual(['note']);
    expect(contactErrors('', ' ' + 'ن'.repeat(300) + ' ', TODAY)).toEqual([]);
  });
  it('validityError: from the creation day to 180 days after it', () => {
    expect(validityError('2026-12-01', '2026-12-01')).toBe(false);
    expect(validityError('2027-05-30', '2026-12-01')).toBe(false);
    expect(validityError('2027-05-31', '2026-12-01')).toBe(true);
    expect(validityError('2026-11-30', '2026-12-01')).toBe(true);
    expect(validityError('', '2026-12-01')).toBe(true);
  });
  it('canRemind: open and below the limit', () => {
    expect(canRemind({ status: 'new', remindersSent: 1 }, 2)).toBe(true);
    expect(canRemind({ status: 'new', remindersSent: 2 }, 2)).toBe(false);
    expect(canRemind({ status: 'lost', remindersSent: 0 }, 2)).toBe(false);
    expect(canRemind({ status: 'contacted' }, 0)).toBe(false);
  });
});

describe('win / loss helpers', () => {
  it('winRatePct = converted / (converted + lost), one decimal, 0 for an empty cohort', () => {
    expect(winRatePct(1, 4)).toBe(20);
    expect(winRatePct(1, 2)).toBe(33.3);
    expect(winRatePct(3, 0)).toBe(100);
    expect(winRatePct(0, 0)).toBe(0);
  });
  it('the default range is the last six months and the range check follows the server (731 days)', () => {
    expect(defaultWinLossRange('2026-12-10')).toEqual({ from: '2026-06-10', to: '2026-12-10' });
    expect(winLossRangeOk('2026-06-10', '2026-12-10')).toBe(true);
    expect(winLossRangeOk('2026-12-10', '2026-12-09')).toBe(false);
    expect(winLossRangeOk('2024-12-09', '2026-12-10')).toBe(false);
    expect(winLossRangeOk('2024-12-10', '2026-12-10')).toBe(true);
    expect(winLossRangeOk('', '2026-12-10')).toBe(false);
  });
});

describe('quote settings', () => {
  it('the defaults are valid and each field is checked against the server range', () => {
    expect(quoteSettingsErrors(DEFAULT_QUOTE_SETTINGS)).toEqual([]);
    expect(quoteSettingsErrors({ validDays: 0, followupDays: 31, expiringDays: 15, reminderMax: 6 })).toEqual(['quoteValidDays', 'quoteFollowupDays', 'quoteExpiringDays', 'quoteReminderMax']);
    expect(quoteSettingsErrors({ validDays: 90, followupDays: 1, expiringDays: 0, reminderMax: 0 })).toEqual([]);
    expect(quoteSettingsErrors({ validDays: 14.5, followupDays: 2, expiringDays: 3, reminderMax: 2 })).toEqual(['quoteValidDays']);
  });
});
