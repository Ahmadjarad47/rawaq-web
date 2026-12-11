import { IsoDate } from '../shared/dates';
import { SizeLimits } from '../quotes/pricing';

/** Site survey (docs/modules/21-site-survey.md): one field visit with the openings measured in it. Pure rules, no Angular. */
export type SurveyStatus = 'draft' | 'submitted' | 'converted' | 'cancelled';
export const SURVEY_STATUSES: SurveyStatus[] = ['draft', 'submitted', 'converted', 'cancelled'];

export type OpeningDirection = 'left-in' | 'right-in' | 'left-out' | 'right-out' | 'double' | 'sliding';
export const OPENING_DIRECTIONS: OpeningDirection[] = ['left-in', 'right-in', 'left-out', 'right-out', 'double', 'sliding'];

/** the physical limits the server checks on every save (R5); the settings' size limits only warn in a draft and block the submit (R8) */
export const OPENING_LIMITS = { minSize: 30, maxSize: 1000, minWall: 5, maxWall: 80, minQty: 1, maxQty: 50, labelMax: 60, notesMax: 200, maxOpenings: 100 } as const;
export const QUOTE_MAX_LINES = 10;
export const QUOTE_MAX_QTY = 500;

export interface SurveyOpening {
  /** server id; absent on a new opening */
  id?: string;
  /** the id this device gave the opening: a replace matches an existing opening by it (R7) */
  clientId: string;
  label: string;
  width: number;
  height: number;
  wallDepth?: number | null;
  direction: OpeningDirection;
  productId?: string | null;
  color?: string | null;
  /** null = the default accessories, [] = none */
  accessoryCodes?: string[] | null;
  qty: number;
  notes?: string | null;
  /** server flag: the size is outside the settings' limits */
  outOfRange?: boolean;
  productName?: string | null;
  productNameEn?: string | null;
}

export interface SurveyQuoteRef { id: string; no: string }

export interface Survey {
  id: string;
  clientId?: string | null;
  no: string;
  customerId?: string | null;
  quoteId?: string | null;
  quoteNo?: string | null;
  contactName: string;
  phone: string;
  address: string;
  city?: string | null;
  visitDate: IsoDate;
  teamId?: string | null;
  teamName?: string | null;
  surveyor?: string | null;
  status: SurveyStatus;
  notes?: string | null;
  openings: SurveyOpening[];
  quotes: SurveyQuoteRef[];
  openingsCount: number;
  doorCount: number;
  /** ETag (If-Match) */
  version: string;
}

/** a list row (no openings) */
export interface SurveyRow {
  id: string; no: string; contactName: string; phone: string; address: string; visitDate: IsoDate; teamName?: string | null; surveyor?: string | null;
  status: SurveyStatus; openingsCount: number; doorCount: number; quotes: SurveyQuoteRef[]; version: string;
}

export interface SurveyCounts { all: number; draft: number; submitted: number; converted: number; cancelled: number; today: number }

/** what the editor holds while the surveyor types (strings stay strings until saved) */
export interface SurveyDraft {
  clientId: string;
  customerId: string | null;
  quoteId: string | null;
  contactName: string;
  phone: string;
  address: string;
  city: string;
  visitDate: IsoDate;
  teamId: string | null;
  surveyor: string;
  notes: string;
  openings: SurveyOpening[];
}

export const newClientId = (): string =>
  (globalThis.crypto?.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));

export const blankOpening = (preset?: { w: number; h: number }): SurveyOpening => ({
  clientId: newClientId(), label: '', width: preset?.w ?? 90, height: preset?.h ?? 210, wallDepth: null, direction: 'left-in', productId: null, color: null, accessoryCodes: null, qty: 1, notes: null,
});

/** the "copy opening" button: the same measures under a new client id */
export const copyOpening = (o: SurveyOpening): SurveyOpening => ({ ...o, id: undefined, clientId: newClientId(), outOfRange: undefined });

export const blankDraft = (visitDate: IsoDate): SurveyDraft => ({
  clientId: newClientId(), customerId: null, quoteId: null, contactName: '', phone: '', address: '', city: '', visitDate, teamId: null, surveyor: '', notes: '', openings: [],
});

export const draftFromSurvey = (s: Survey): SurveyDraft => ({
  clientId: s.clientId ?? newClientId(), customerId: s.customerId ?? null, quoteId: s.quoteId ?? null, contactName: s.contactName, phone: s.phone, address: s.address, city: s.city ?? '',
  visitDate: s.visitDate, teamId: s.teamId ?? null, surveyor: s.surveyor ?? '', notes: s.notes ?? '', openings: s.openings.map((o) => ({ ...o })),
});

export type OpeningError = 'label' | 'width' | 'height' | 'wall' | 'qty' | 'notes';

/** R5, the physical limits: what the server refuses on any save */
export const validateOpening = (o: SurveyOpening): OpeningError[] => {
  const e: OpeningError[] = [];
  const L = OPENING_LIMITS;
  if (!o.label.trim() || o.label.trim().length > L.labelMax) e.push('label');
  if (!Number.isInteger(o.width) || o.width < L.minSize || o.width > L.maxSize) e.push('width');
  if (!Number.isInteger(o.height) || o.height < L.minSize || o.height > L.maxSize) e.push('height');
  if (o.wallDepth != null && (!Number.isInteger(o.wallDepth) || o.wallDepth < L.minWall || o.wallDepth > L.maxWall)) e.push('wall');
  if (!Number.isInteger(o.qty) || o.qty < L.minQty || o.qty > L.maxQty) e.push('qty');
  if ((o.notes ?? '').length > L.notesMax) e.push('notes');
  return e;
};

/** R8: the size is outside the settings' limits (a warning in a draft, a refusal at the submit) */
export const isOutOfRange = (o: Pick<SurveyOpening, 'width' | 'height'>, limits: SizeLimits): boolean =>
  o.width < limits.minW || o.width > limits.maxW || o.height < limits.minH || o.height > limits.maxH;

export type DraftError = 'name' | 'phone' | 'address' | 'visitDate' | 'openings';
const digits = (s: string): string => s.replace(/\D/g, '');

/** the header rules of R1 (a customer or a quote can fill the name and phone, so they are only required when neither is chosen) plus every opening valid */
export const validateDraft = (d: SurveyDraft): DraftError[] => {
  const e: DraftError[] = [];
  const hasSource = !!d.customerId || !!d.quoteId;
  if (!hasSource && (d.contactName.trim().length < 2 || d.contactName.trim().length > 120)) e.push('name');
  if (!hasSource && digits(d.phone).length < 8) e.push('phone');
  if (d.address.trim().length < 2 || d.address.trim().length > 200) e.push('address');
  if (!d.visitDate) e.push('visitDate');
  if (d.openings.length > OPENING_LIMITS.maxOpenings || d.openings.some((o) => validateOpening(o).length > 0)) e.push('openings');
  return e;
};

/** doors on the survey = the sum of the quantities */
export const doorCount = (openings: readonly SurveyOpening[]): number => openings.reduce((s, o) => s + (o.qty || 0), 0);

export interface LineGroup { productId: string; color: string; width: number; height: number; accessoryCodes: string[] | null; qty: number; openings: SurveyOpening[] }

const accessoryKey = (a: string[] | null | undefined): string | null => (a == null ? null : [...new Set(a)].sort().join(','));

/**
 * R11: the openings that become one quote line: same product, colour, size and accessory set (the direction and the wall depth do not change the price).
 * Mirrors the server (`SurveyGrouping`): the order of the first opening, and a group that would pass 500 doors continues in another line.
 * Only openings with a product and a colour are grouped (the others block the conversion, R10).
 */
export function groupOpenings(openings: readonly SurveyOpening[]): LineGroup[] {
  const groups: (LineGroup & { key: string })[] = [];
  for (const o of openings) {
    if (!o.productId || !o.color) continue;
    const acc = accessoryKey(o.accessoryCodes);
    const key = [o.productId, o.color, o.width, o.height, acc === null ? '*' : acc].join('|');
    let g = [...groups].reverse().find((x) => x.key === key && x.qty + o.qty <= QUOTE_MAX_QTY);
    if (!g) {
      g = { key, productId: o.productId, color: o.color, width: o.width, height: o.height, accessoryCodes: acc === null ? null : acc === '' ? [] : acc.split(','), qty: 0, openings: [] };
      groups.push(g);
    }
    g.qty += o.qty;
    g.openings.push(o);
  }
  return groups.map(({ key: _key, ...g }) => g);
}

/** R12: at most 10 lines a quote, a group never split between two quotes; one chunk = one quote */
export function splitIntoQuotes<T>(groups: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < groups.length; i += QUOTE_MAX_LINES) out.push(groups.slice(i, i + QUOTE_MAX_LINES));
  return out;
}

/** R10: the 1-based positions of the openings with no product or no colour (the server also needs the product to be active) */
export const incompleteOpenings = (openings: readonly SurveyOpening[], activeProducts?: ReadonlySet<string>): number[] =>
  openings.flatMap((o, i) => (!o.productId || !o.color || (activeProducts && !activeProducts.has(o.productId)) ? [i + 1] : []));

/** a preview of the conversion: how many lines and quotes it makes and which openings block it */
export function convertPreview(openings: readonly SurveyOpening[], activeProducts?: ReadonlySet<string>): { lines: number; quotes: number; doors: number; blocked: number[] } {
  const groups = groupOpenings(openings);
  return { lines: groups.length, quotes: splitIntoQuotes(groups).length, doors: doorCount(openings), blocked: incompleteOpenings(openings, activeProducts) };
}

export const canEdit = (s: Pick<Survey, 'status'>): boolean => s.status === 'draft';
export const canSubmit = (s: Pick<Survey, 'status'>): boolean => s.status === 'draft';
export const canReopen = (s: Pick<Survey, 'status'>): boolean => s.status === 'submitted';
export const canConvert = (s: Pick<Survey, 'status'>): boolean => s.status === 'submitted';
export const canCancel = (s: Pick<Survey, 'status'>): boolean => s.status === 'draft' || s.status === 'submitted';
export const canDelete = (s: Pick<Survey, 'status'>): boolean => s.status === 'draft' || s.status === 'cancelled';
export const canPdf = (s: Pick<Survey, 'status'>): boolean => s.status !== 'cancelled';
