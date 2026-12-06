import { splitLines } from './split-lines';

describe('splitLines', () => {
  it('returns [] for empty input', () => { expect(splitLines('')).toEqual([]); expect(splitLines(null)).toEqual([]); });
  it('splits on explicit newlines (max 3)', () => { expect(splitLines('a\nb\nc\nd')).toEqual(['a', 'b', 'c']); });
  it('splits on em dash boundaries', () => { expect(splitLines('Plain — and strong')).toEqual(['Plain', 'and strong']); });
  it('splits on sentence ends and Arabic commas', () => {
    expect(splitLines('باب واحد، شخصيات كثيرة')).toEqual(['باب واحد،', 'شخصيات كثيرة']);
    expect(splitLines('One door. Many characters.')).toEqual(['One door.', 'Many characters.']);
  });
  it('keeps short text on one line', () => { expect(splitLines('Water changes')).toEqual(['Water changes']); });
  it('balances long text into at most 3 lines without losing words', () => {
    const t = 'every space begins with a door that lasts for many years in Kuwait';
    const out = splitLines(t);
    expect(out.length).toBeGreaterThanOrEqual(2);
    expect(out.length).toBeLessThanOrEqual(3);
    expect(out.join(' ')).toBe(t);
  });
});
