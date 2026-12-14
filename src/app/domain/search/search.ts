/**
 * Global search (part 14, docs/modules/14-search.md): the contract of `GET /api/v1/search` and the pure rules of the command palette
 * (text normalisation, recent searches, the local "go to" filter, the keyboard order of the rows). No Angular imports.
 */

/** the result groups, in the server's fixed order (spec R9) */
export const SEARCH_GROUPS = [
  'orders', 'quotes', 'customers', 'surveys', 'projects', 'service-tickets', 'door-units', 'contacts', 'products', 'stock-items', 'purchase-orders', 'vouchers',
] as const;
export type SearchGroupType = (typeof SEARCH_GROUPS)[number];
export type SearchHitType =
  | 'order' | 'quote' | 'customer' | 'contact' | 'product' | 'stock-item' | 'purchase-order' | 'voucher' | 'survey' | 'project' | 'service-ticket' | 'door-unit';
export type SearchMatch = 'exact' | 'prefix' | 'contains';

export interface SearchHit {
  type: SearchHitType;
  id: string;
  title: string;
  titleEn?: string | null;
  subtitle?: string | null;
  status?: string | null;
  /** the admin route that opens the record (`/admin/orders?open=…`) */
  route: string;
  match: SearchMatch;
}
export interface SearchGroup { type: SearchGroupType; more: boolean; hits: SearchHit[] }
export interface SearchResult { q: string; groups: SearchGroup[] }

/** spec R1: the server rejects shorter texts; the palette does not ask */
export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 100;
export const RECENT_QUERIES_MAX = 6;
export const RECENT_HITS_MAX = 5;

/** the list page behind each group (the «show all» row) */
export const GROUP_PAGE: Record<SearchGroupType, string> = {
  orders: '/admin/orders', quotes: '/admin/quotes', customers: '/admin/customers', surveys: '/admin/surveys', projects: '/admin/projects',
  'service-tickets': '/admin/aftersales', 'door-units': '/admin/aftersales', contacts: '/admin/contacts', products: '/admin/catalog',
  'stock-items': '/admin/stock', 'purchase-orders': '/admin/purchasing', vouchers: '/admin/vouchers',
};
/** the icon (ICON_PATHS name) of each group */
export const GROUP_ICON: Record<SearchGroupType, string> = {
  orders: 'orders', quotes: 'catalog', customers: 'customers', surveys: 'ruler', projects: 'site', 'service-tickets': 'wrench', 'door-units': 'qr',
  contacts: 'contacts', products: 'cube', 'stock-items': 'stock', 'purchase-orders': 'purchase', vouchers: 'voucher',
};
/** titles that are numbers or codes (shown in the mono face); names are not */
const CODE_TITLES = new Set<string>(['order', 'quote', 'purchase-order', 'voucher', 'survey', 'service-ticket', 'door-unit']);
export const isCodeTitle = (h: Pick<SearchHit, 'type'>): boolean => CODE_TITLES.has(h.type);

export type StatusTone = 'neutral' | 'warn' | 'info' | 'ok' | 'bad';
/** the colour of a status badge */
export function statusTone(status: string | null | undefined): StatusTone {
  switch (status) {
    case 'completed': case 'converted': case 'active': case 'ok': case 'received': case 'issued': case 'done': case 'in-warranty': case 'handed-over': return 'ok';
    case 'cancelled': case 'lost': case 'out': case 'expired': return 'bad';
    case 'pending': case 'new': case 'low': case 'draft': case 'open': return 'warn';
    case 'in-progress': case 'contacted': case 'sent': case 'submitted': case 'scheduled': return 'info';
    default: return 'neutral';
  }
}

// ---------------------------------------------------------------------------------------------------------------------------- normalisation

/** the same letters as the server's ArabicSearch: alef forms → ا, alef maqsura → ي, taa marbuta → ه */
const FOLD: Record<string, string> = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ة': 'ه' };
/** tashkeel (U+064B–U+0652), the dagger alef (U+0670) and the tatweel (U+0640) are dropped */
const DROP = /[ً-ْٰـ]/g;

/** spec R5: lower case, the Arabic letter variants folded, diacritics and tatweel removed, spaces collapsed */
export function normalizeSearch(text: string | null | undefined): string {
  if (!text) return '';
  return text.toLowerCase().replace(DROP, '').replace(/[أإآٱىة]/g, (c) => FOLD[c] ?? c).replace(/\s+/g, ' ').trim();
}

/** true when every word of the query is in the text (both normalised), in any order */
export function matchesText(query: string, ...texts: (string | null | undefined)[]): boolean {
  const words = normalizeSearch(query).split(' ').filter(Boolean);
  if (!words.length) return true;
  const hay = texts.map(normalizeSearch).join(' ');
  return words.every((w) => hay.includes(w));
}

/** the text is long enough to ask the server */
export const isSearchable = (q: string): boolean => q.trim().length >= SEARCH_MIN_LENGTH;

// ---------------------------------------------------------------------------------------------------------------------------- recent

/** a recently opened hit (what the palette keeps to show it again) */
export type RecentHit = Pick<SearchHit, 'type' | 'id' | 'title' | 'titleEn' | 'subtitle' | 'route'>;

/** the query first, without its older copy (case and spacing insensitive), at most `max` */
export function pushRecentQuery(list: readonly string[], q: string, max = RECENT_QUERIES_MAX): string[] {
  const text = q.trim().replace(/\s+/g, ' ');
  if (text.length < SEARCH_MIN_LENGTH) return [...list].slice(0, max);
  const key = normalizeSearch(text);
  return [text, ...list.filter((x) => normalizeSearch(x) !== key)].slice(0, max);
}

/** the hit first, without its older copy (same type and id), at most `max` */
export function pushRecentHit(list: readonly RecentHit[], hit: RecentHit, max = RECENT_HITS_MAX): RecentHit[] {
  const { type, id, title, titleEn, subtitle, route } = hit;
  return [{ type, id, title, titleEn: titleEn ?? null, subtitle: subtitle ?? null, route }, ...list.filter((x) => !(x.type === hit.type && x.id === hit.id))].slice(0, max);
}

/** what is stored per user; anything unreadable is an empty history */
export interface RecentState { queries: string[]; hits: RecentHit[] }
export function parseRecent(raw: string | null | undefined): RecentState {
  try {
    const v = raw ? (JSON.parse(raw) as Partial<RecentState>) : {};
    const queries = Array.isArray(v.queries) ? v.queries.filter((x): x is string => typeof x === 'string').slice(0, RECENT_QUERIES_MAX) : [];
    const hits = Array.isArray(v.hits)
      ? v.hits.filter((h): h is RecentHit => !!h && typeof h === 'object' && typeof h.id === 'string' && typeof h.title === 'string' && typeof h.route === 'string' && h.route.startsWith('/')).slice(0, RECENT_HITS_MAX)
      : [];
    return { queries, hits };
  } catch { return { queries: [], hits: [] }; }
}
export const recentKey = (userId: string | null | undefined): string => `rawaq:search:recent:${userId || 'anon'}`;

// ---------------------------------------------------------------------------------------------------------------------------- local filter + keyboard

/** a palette entry that is not a server hit: a quick action or a page of the menu */
export interface PaletteLink { key: string; icon: string; route: string; labelAr: string; labelEn: string }

/** the links whose Arabic or English label (or route) contains every word of the query; all of them for an empty query */
export function filterLinks<T extends PaletteLink>(links: readonly T[], q: string): T[] {
  return q.trim() ? links.filter((l) => matchesText(q, l.labelAr, l.labelEn, l.route)) : [...links];
}

/** one selectable row of the palette, in screen order */
export type PaletteRow =
  | { kind: 'hit'; id: string; hit: SearchHit; group: SearchGroupType }
  | { kind: 'more'; id: string; group: SearchGroupType }
  | { kind: 'query'; id: string; q: string }
  | { kind: 'recent'; id: string; hit: RecentHit }
  | { kind: 'link'; id: string; link: PaletteLink };

/** the rows the arrow keys walk: the hits group by group (each group's «show all» after it), then the links */
export function paletteRows(groups: readonly SearchGroup[], links: readonly PaletteLink[], recentQueries: readonly string[] = [], recentHits: readonly RecentHit[] = []): PaletteRow[] {
  const rows: PaletteRow[] = [];
  recentQueries.forEach((q, i) => rows.push({ kind: 'query', id: `pq-${i}`, q }));
  recentHits.forEach((hit) => rows.push({ kind: 'recent', id: `pr-${hit.type}-${hit.id}`, hit }));
  for (const g of groups) {
    for (const hit of g.hits) rows.push({ kind: 'hit', id: `ph-${hit.type}-${hit.id}`, hit, group: g.type });
    if (g.more) rows.push({ kind: 'more', id: `pm-${g.type}`, group: g.type });
  }
  for (const link of links) rows.push({ kind: 'link', id: `pl-${link.key}`, link });
  return rows;
}

/** the next active index for a key (wraps around); `null` when the key does not move */
export function moveActive(index: number, count: number, key: string): number | null {
  if (count <= 0) return null;
  switch (key) {
    case 'ArrowDown': return index < 0 ? 0 : (index + 1) % count;
    case 'ArrowUp': return index <= 0 ? count - 1 : index - 1;
    case 'Home': return 0;
    case 'End': return count - 1;
    default: return null;
  }
}

/** the server's answer, defensively: unknown groups dropped, hits without an id/route dropped, empty groups dropped */
export function cleanResult(r: Partial<SearchResult> | null | undefined): SearchResult {
  const known = new Set<string>(SEARCH_GROUPS);
  const groups = (Array.isArray(r?.groups) ? r.groups : [])
    .filter((g) => g && known.has(g.type))
    .map((g) => ({ type: g.type, more: !!g.more, hits: (Array.isArray(g.hits) ? g.hits : []).filter((h) => h && typeof h.id === 'string' && typeof h.route === 'string' && h.route.startsWith('/')) }))
    .filter((g) => g.hits.length > 0);
  return { q: typeof r?.q === 'string' ? r.q : '', groups };
}
