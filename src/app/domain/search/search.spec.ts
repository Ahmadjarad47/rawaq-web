import {
  PaletteLink, RecentHit, SearchGroup, cleanResult, filterLinks, isCodeTitle, isSearchable, matchesText, moveActive, normalizeSearch, paletteRows, parseRecent,
  pushRecentHit, pushRecentQuery, recentKey, statusTone,
} from './search';

const hit = (id: string, type: 'order' | 'customer' = 'order') => ({ type, id, title: id, route: `/admin/orders?open=${id}`, match: 'contains' as const });

describe('search domain', () => {
  it('normalises like the server ArabicSearch (letters, diacritics, tatweel, case)', () => {
    expect(normalizeSearch('أحمد')).toBe('احمد');
    expect(normalizeSearch('إبراهيم آل ٱلشيخ')).toBe('ابراهيم ال الشيخ');
    expect(normalizeSearch('العنزى')).toBe('العنزي');
    expect(normalizeSearch('فاطمة')).toBe('فاطمه');
    expect(normalizeSearch('أَحْمَد')).toBe('احمد');
    expect(normalizeSearch('مُحَمَّدٌ')).toBe('محمد');
    expect(normalizeSearch('احـــمد')).toBe('احمد');
    expect(normalizeSearch('  ORD-2026   00042 ')).toBe('ord-2026 00042');
    expect(normalizeSearch(null)).toBe('');
  });

  it('matches every word of the query in any order', () => {
    expect(matchesText('عملاء', 'العملاء', 'Customers')).toBe(true);
    expect(matchesText('cust', 'العملاء', 'Customers')).toBe(true);
    expect(matchesText('طلب جديد', 'جديد: طلب')).toBe(true);
    expect(matchesText('طلب مخزون', 'طلب جديد')).toBe(false);
    expect(matchesText('', 'x')).toBe(true);
    expect(matchesText('الكتالوج', 'كتالوج الأبواب')).toBe(false);
    expect(matchesText('كتالوج', 'كتالوج الأبواب')).toBe(true);
  });

  it('asks the server from two characters', () => {
    expect(isSearchable('a')).toBe(false);
    expect(isSearchable(' ab ')).toBe(true);
  });

  it('keeps the recent queries unique, newest first, at most six', () => {
    let l: string[] = [];
    for (const q of ['one', 'two', 'three', 'four', 'five', 'six', 'seven']) l = pushRecentQuery(l, q);
    expect(l).toEqual(['seven', 'six', 'five', 'four', 'three', 'two']);
    expect(pushRecentQuery(['احمد', 'x'], 'أحمد')).toEqual(['أحمد', 'x']);
    expect(pushRecentQuery(['x'], 'a')).toEqual(['x']);
    expect(pushRecentQuery([], '  a   b ')).toEqual(['a b']);
  });

  it('keeps the recent hits unique by type and id, at most five', () => {
    let l: RecentHit[] = [];
    for (const id of ['1', '2', '3', '4', '5', '6']) l = pushRecentHit(l, hit(id));
    expect(l.map((h) => h.id)).toEqual(['6', '5', '4', '3', '2']);
    l = pushRecentHit(l, hit('4'));
    expect(l.map((h) => h.id)).toEqual(['4', '6', '5', '3', '2']);
    expect(pushRecentHit(l, hit('4', 'customer')).length).toBe(5);
    expect('match' in pushRecentHit([], hit('1'))[0]).toBe(false);
  });

  it('reads a stored history defensively', () => {
    expect(parseRecent(null)).toEqual({ queries: [], hits: [] });
    expect(parseRecent('{nope')).toEqual({ queries: [], hits: [] });
    const s = parseRecent(JSON.stringify({ queries: ['a b', 3], hits: [hit('1'), { id: 'x', title: 't', route: 'https://evil.example' }, null] }));
    expect(s.queries).toEqual(['a b']);
    expect(s.hits.map((h) => h.id)).toEqual(['1']);
    expect(recentKey('u1')).toBe('rawaq:search:recent:u1');
    expect(recentKey(undefined)).toBe('rawaq:search:recent:anon');
  });

  it('filters the links by the Arabic or English label', () => {
    const links: PaletteLink[] = [
      { key: 'orders', icon: 'orders', route: '/admin/orders', labelAr: 'الطلبات', labelEn: 'Orders' },
      { key: 'stock', icon: 'stock', route: '/admin/stock', labelAr: 'المخزون', labelEn: 'Stock' },
    ];
    expect(filterLinks(links, '')).toHaveLength(2);
    expect(filterLinks(links, 'الطلبات').map((l) => l.key)).toEqual(['orders']);
    expect(filterLinks(links, 'sto').map((l) => l.key)).toEqual(['stock']);
    expect(filterLinks(links, 'zzz')).toEqual([]);
  });

  it('orders the keyboard rows: recent, hits with their «show all», links', () => {
    const groups: SearchGroup[] = [
      { type: 'orders', more: true, hits: [hit('a'), hit('b')] },
      { type: 'customers', more: false, hits: [hit('c', 'customer')] },
    ];
    const rows = paletteRows(groups, [{ key: 'k', icon: 'x', route: '/admin', labelAr: 'x', labelEn: 'x' }], ['q1'], [hit('r')]);
    expect(rows.map((r) => r.kind)).toEqual(['query', 'recent', 'hit', 'hit', 'more', 'hit', 'link']);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
  });

  it('moves the active row with the arrow keys and wraps', () => {
    expect(moveActive(-1, 3, 'ArrowDown')).toBe(0);
    expect(moveActive(2, 3, 'ArrowDown')).toBe(0);
    expect(moveActive(0, 3, 'ArrowUp')).toBe(2);
    expect(moveActive(-1, 3, 'ArrowUp')).toBe(2);
    expect(moveActive(1, 3, 'Home')).toBe(0);
    expect(moveActive(1, 3, 'End')).toBe(2);
    expect(moveActive(1, 3, 'a')).toBeNull();
    expect(moveActive(0, 0, 'ArrowDown')).toBeNull();
  });

  it('cleans the server answer', () => {
    const r = cleanResult({
      q: 'x',
      groups: [
        { type: 'orders', more: false, hits: [hit('a'), { ...hit('b'), route: 'javascript:alert(1)' }] },
        { type: 'nope' as never, more: false, hits: [hit('c')] },
        { type: 'quotes', more: true, hits: [] },
      ],
    });
    expect(r.groups).toHaveLength(1);
    expect(r.groups[0].hits.map((h) => h.id)).toEqual(['a']);
    expect(cleanResult(null)).toEqual({ q: '', groups: [] });
  });

  it('tells codes from names and colours the statuses', () => {
    expect(isCodeTitle({ type: 'order' })).toBe(true);
    expect(isCodeTitle({ type: 'customer' })).toBe(false);
    expect(statusTone('cancelled')).toBe('bad');
    expect(statusTone('in-progress')).toBe('info');
    expect(statusTone('completed')).toBe('ok');
    expect(statusTone('new')).toBe('warn');
    expect(statusTone(undefined)).toBe('neutral');
  });
});
