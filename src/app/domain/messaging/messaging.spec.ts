import { describe, expect, it } from 'vitest';
import { AppNotification, badgeText, isInternalLink, mergeNotification, placeholdersOf, relativeTime, splitLink, unknownVariables } from './messaging';

const note = (id: string, over: Partial<AppNotification> = {}): AppNotification => ({
  id, kind: 'k', severity: 'info', title: { ar: 'ع', en: 'e' }, body: { ar: '', en: '' }, link: null, subjectType: null, subjectId: null, createdAt: '2026-12-01T10:00:00Z', read: false, ...over,
});

describe('messaging domain', () => {
  it('badgeText: nothing at 0, the number up to 99, then 99+', () => {
    expect([0, -1, 1, 99, 100, 250].map(badgeText)).toEqual(['', '', '1', '99', '99+', '99+']);
  });

  it('relativeTime reads "now", minutes, hours and days in the given language; a bad or future timestamp is not negative', () => {
    const now = Date.parse('2026-12-01T12:00:00Z');
    expect(relativeTime('2026-12-01T11:59:50Z', now, 'en-GB')).toMatch(/now|second/);
    expect(relativeTime('2026-12-01T11:55:00Z', now, 'en-GB')).toBe('5 minutes ago');
    expect(relativeTime('2026-12-01T09:00:00Z', now, 'en-GB')).toBe('3 hours ago');
    expect(relativeTime('2026-11-29T12:00:00Z', now, 'en-GB')).toBe('2 days ago');
    expect(relativeTime('2026-12-01T11:55:00Z', now, 'ar-KW')).toMatch(/5/);
    expect(relativeTime('2026-12-01T13:00:00Z', now, 'en-GB')).not.toMatch(/in /);
    expect(relativeTime('garbage', now, 'en-GB')).toBe('');
  });

  it('placeholdersOf lists each {variable} once; unknownVariables flags the ones the template does not declare', () => {
    expect(placeholdersOf('Hi {customerName}, {text} - {companyName} {text}')).toEqual(['customerName', 'text', 'companyName']);
    expect(unknownVariables('Hi {customerName} {foo}', ['customerName', 'text'])).toEqual(['foo']);
    expect(unknownVariables('no variables', [])).toEqual([]);
  });

  it('mergeNotification puts the newest first, replaces a duplicate id and caps the list', () => {
    const list = [note('a'), note('b')];
    expect(mergeNotification(list, note('c')).map((x) => x.id)).toEqual(['c', 'a', 'b']);
    expect(mergeNotification(list, note('b', { severity: 'bad' })).map((x) => x.id)).toEqual(['b', 'a']);
    expect(mergeNotification(list, note('c'), 2).map((x) => x.id)).toEqual(['c', 'a']);
  });

  it('isInternalLink: app paths yes, absolute and protocol-relative URLs no', () => {
    expect(isInternalLink('/admin/orders?open=1')).toBe(true);
    expect(isInternalLink('https://example.com')).toBe(false);
    expect(isInternalLink('//evil.example')).toBe(false);
  });
});

describe('splitLink', () => {
  it('splits an in-app link into the path and its query (a routerLink string with a ? would be encoded)', () => {
    expect(splitLink('/admin/quotes?followUp=due')).toEqual({ path: '/admin/quotes', query: { followUp: 'due' } });
    expect(splitLink('/admin/orders')).toEqual({ path: '/admin/orders', query: {} });
    expect(splitLink('/admin/messages?status=queued&q=a%20b#x')).toEqual({ path: '/admin/messages', query: { status: 'queued', q: 'a b' } });
  });
});
