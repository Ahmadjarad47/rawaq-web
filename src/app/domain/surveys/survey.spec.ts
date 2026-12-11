import {
  SurveyDraft, SurveyOpening, blankDraft, blankOpening, convertPreview, copyOpening, doorCount, groupOpenings, incompleteOpenings, isOutOfRange, splitIntoQuotes, validateDraft, validateOpening,
} from './survey';

const op = (o: Partial<SurveyOpening> = {}): SurveyOpening => ({ ...blankOpening(), label: 'غرفة', productId: 'p1', color: 'oak', ...o });

describe('survey openings (spec 21 R5, R8)', () => {
  it('the physical limits are refused with the field name', () => {
    expect(validateOpening(op())).toEqual([]);
    expect(validateOpening(op({ width: 20 }))).toEqual(['width']);
    expect(validateOpening(op({ height: 1001, qty: 0, wallDepth: 4, label: ' ' }))).toEqual(['label', 'height', 'wall', 'qty']);
    expect(validateOpening(op({ wallDepth: null }))).toEqual([]);
    expect(validateOpening(op({ notes: 'x'.repeat(201) }))).toEqual(['notes']);
  });

  it('a size outside the settings limits is only flagged', () => {
    const limits = { minW: 60, maxW: 150, minH: 180, maxH: 260 };
    expect(isOutOfRange({ width: 300, height: 300 }, limits)).toBe(true);
    expect(isOutOfRange({ width: 100, height: 230 }, limits)).toBe(false);
    expect(isOutOfRange({ width: 59, height: 230 }, limits)).toBe(true);
  });

  it('copying an opening keeps the measures and gets a new client id', () => {
    const a = op({ width: 95, id: 'srv-1', outOfRange: true });
    const b = copyOpening(a);
    expect(b.clientId).not.toBe(a.clientId);
    expect([b.width, b.label, b.id, b.outOfRange]).toEqual([95, 'غرفة', undefined, undefined]);
  });
});

describe('survey header (R1)', () => {
  const base = (): SurveyDraft => ({ ...blankDraft('2026-12-12'), contactName: 'أحمد', phone: '+965 9955 1234', address: 'قطعة 3', openings: [op()] });

  it('needs a name, a phone and an address unless a customer or a quote supplies them', () => {
    expect(validateDraft(base())).toEqual([]);
    expect(validateDraft({ ...base(), contactName: 'ا', phone: '123', address: '' })).toEqual(['name', 'phone', 'address']);
    expect(validateDraft({ ...base(), contactName: '', phone: '', customerId: 'c1' })).toEqual([]);
  });

  it('refuses a bad opening and more than 100 openings', () => {
    expect(validateDraft({ ...base(), openings: [op({ width: 5 })] })).toEqual(['openings']);
    expect(validateDraft({ ...base(), openings: Array.from({ length: 101 }, () => op()) })).toEqual(['openings']);
  });
});

describe('survey conversion preview (R10 to R12)', () => {
  it('identical openings become one line whatever their direction and wall depth', () => {
    const list = [op({ direction: 'left-in' }), op({ width: 100 }), op({ direction: 'sliding', wallDepth: 30, qty: 2 }), op({ color: 'white' })];
    const groups = groupOpenings(list);
    expect(groups.map((g) => g.qty)).toEqual([3, 1, 1]);
    expect(doorCount(list)).toBe(5);
  });

  it('the accessory set is normalised and null (the defaults) is its own group', () => {
    const groups = groupOpenings([op({ accessoryCodes: ['lock', 'handle'] }), op({ accessoryCodes: ['handle', 'lock', 'lock'] }), op({ accessoryCodes: [] }), op()]);
    expect(groups.map((g) => g.qty)).toEqual([2, 1, 1]);
    expect(groups[0].accessoryCodes).toEqual(['handle', 'lock']);
    expect(groups[2].accessoryCodes).toBeNull();
  });

  it('a group never passes 500 doors on one line', () => {
    expect(groupOpenings(Array.from({ length: 11 }, () => op({ qty: 50 }))).map((g) => g.qty)).toEqual([500, 50]);
  });

  it('more than ten lines split into quotes of at most ten', () => {
    const list = Array.from({ length: 14 }, (_, i) => op({ width: 60 + i }));
    expect(splitIntoQuotes(groupOpenings(list)).map((q) => q.length)).toEqual([10, 4]);
    expect(convertPreview(list)).toEqual({ lines: 14, quotes: 2, doors: 14, blocked: [] });
    expect(splitIntoQuotes([])).toEqual([]);
  });

  it('openings without a product or colour, or with an inactive product, block the conversion', () => {
    const list = [op(), op({ productId: null }), op({ color: null }), op({ productId: 'gone' })];
    expect(incompleteOpenings(list)).toEqual([2, 3]);
    expect(incompleteOpenings(list, new Set(['p1']))).toEqual([2, 3, 4]);
    expect(convertPreview(list, new Set(['p1'])).blocked).toEqual([2, 3, 4]);
  });
});
