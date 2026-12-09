import { describe, expect, it } from 'vitest';
import { csvCell, csvRow } from './csv';

describe('csv helper', () => {
  it.each(['=1+1', '+965 5000', '-cmd|x', '@SUM(A1)', '\tx', '\rx', '=HYPERLINK("http://e")'])('neutralises formula cell %j', (v) => {
    expect(csvCell(v).startsWith(`"'`)).toBe(true);
  });
  it('leaves normal text, numbers and plain negatives alone, and doubles quotes', () => {
    expect(csvCell('abc')).toBe('"abc"');
    expect(csvCell(12.5)).toBe('"12.5"');
    expect(csvCell(-3)).toBe('"-3"');
    expect(csvCell('-3.000')).toBe('"-3.000"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell(undefined)).toBe('""');
  });
  it('builds a row', () => { expect(csvRow(['a', '=b', 1])).toBe(`"a","'=b","1"`); });
});
