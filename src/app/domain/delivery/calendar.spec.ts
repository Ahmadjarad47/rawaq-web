import { describe, expect, it } from 'vitest';
import { CalendarEntry, CalendarLane, dropRefusal, dropWarnings, entriesAt, periodOf, shiftAnchor } from './calendar';

const lane = (over: Partial<CalendarLane> = {}): CalendarLane => ({ id: 't1', name: 'فريق', kind: 'delivery', active: true, capacity: 2, members: [], ...over });
const entry = (over: Partial<CalendarEntry> = {}): CalendarEntry => ({
  type: 'job', id: 'j1', teamId: 't1', date: '2026-12-14', window: 'am', kind: 'delivery', status: 'planned',
  orderId: 'o1', orderNo: 'ORD-2026-00001', customerName: 'c', address: 'a', version: '1', ...over,
});

describe('delivery calendar (part 16)', () => {
  it('a week is Sunday..Saturday and a month is the six weeks from the Sunday on or before the 1st', () => {
    expect(periodOf('week', '2026-12-16')).toEqual({ from: '2026-12-13', to: '2026-12-19' });
    expect(periodOf('month', '2026-12-16')).toEqual({ from: '2026-11-29', to: '2027-01-09' });
  });
  it('the anchor moves a week or a calendar month', () => {
    expect(shiftAnchor('week', '2026-12-16', -1)).toBe('2026-12-09');
    expect(shiftAnchor('month', '2026-12-16', 1)).toBe('2027-01-01');
    expect(shiftAnchor('month', '2026-01-31', -1)).toBe('2025-12-01');
  });
  it('the entries of a cell come morning first', () => {
    const list = [entry({ id: 'b', window: 'pm' }), entry({ id: 'a' }), entry({ id: 'c', teamId: 't2' })];
    expect(entriesAt(list, 't1', '2026-12-14').map((e) => e.id)).toEqual(['a', 'b']);
  });
  it('a drop follows the server rules: no weekend, same team kind, no done job, no past visit', () => {
    expect(dropRefusal(entry(), lane(), '2026-12-18', '2026-12-13')).toBe('weekend');
    expect(dropRefusal(entry(), lane({ id: 't2', kind: 'installation' }), '2026-12-15', '2026-12-13')).toBe('kind');
    expect(dropRefusal(entry({ status: 'done' }), lane(), '2026-12-15', '2026-12-13')).toBe('final');
    expect(dropRefusal(entry({ type: 'visit', kind: 'service', status: 'scheduled' }), lane({ id: 't2', kind: 'installation' }), '2026-12-15', '2026-12-13')).toBeNull();
    expect(dropRefusal(entry({ type: 'visit', kind: 'service', status: 'scheduled' }), lane(), '2026-12-10', '2026-12-13')).toBe('past');
    expect(dropRefusal(entry(), lane(), '2026-12-14', '2026-12-13')).toBe('same');
    expect(dropRefusal(entry(), lane({ id: 't3', active: false }), '2026-12-15', '2026-12-13')).toBe('inactive');
    expect(dropRefusal(entry(), lane(), '2026-12-15', '2026-12-13')).toBeNull();
  });
  it('a drop on a holiday or on a full day asks first', () => {
    const data = {
      days: [{ date: '2026-12-15', weekend: false, workDay: false, holiday: { id: 'h', name: 'عطلة' } }],
      load: [{ teamId: 't1', date: '2026-12-15', count: 2, capacity: 2, over: false }],
    };
    expect(dropWarnings(data, lane(), '2026-12-15', entry())).toEqual(['holiday', 'over']);
    expect(dropWarnings(data, lane({ capacity: 3 }), '2026-12-15', entry())).toEqual(['holiday']);
    expect(dropWarnings(data, lane(), '2026-12-15', entry({ status: 'failed' }))).toEqual(['holiday']);
  });
});
