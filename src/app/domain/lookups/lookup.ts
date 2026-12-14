/**
 * Master data ("البيانات الأساسية"): the small editable lists the rest of the system picks from.
 * One record shape for every list; `kind` says which list, `code` is the stable key the business data stores
 * (a product keeps `family: 'plain'`, a customer keeps `type: 'contractor'` …). Pure TS, no Angular.
 */
import { DEFAULT_DOOR_COLORS, DOOR_FAMILIES, DoorFamily, DoorMaterial, applyCatalogLookups } from '../catalog/product';
import { CUSTOMER_TYPES } from '../customers/customer';
import { STOCK_CATEGORIES } from '../stock/stock';
import { ALL_ITEMS, ChecklistItem, DEFECT_CATEGORIES, applyChecklist } from '../quality/quality';
import { Accessory, AccessoryKind, DEFAULT_ACCESSORIES, DEFAULT_SIZE_LIMITS, DEFAULT_SIZE_PRESETS, SizeLimits, SizePreset, applyAccessories, applySizeSettings } from '../quotes/pricing';
import { ContactInfo, DEFAULT_CONTACT, DEFAULT_PROJECTS, SiteProject, SiteSector, applySiteContent } from '../site/site-content';
import { CompanyInfo, DEFAULT_COMPANY } from '../company/company';
import { MarginSettings } from '../accounting/margin-watch';
import type { MessagingSettings } from '../messaging/messaging';
import type { QuoteSettings } from '../quotes/followup';
import type { AftersalesSettings } from '../aftersales/aftersales';
import type { ReviewSettings } from '../reviews/reviews';
import type { FileSettings } from '../files/files';
import type { CommissionSettings } from '../delivery/team-performance';
import { PlanningSettings } from '../planning/planning-settings';
import type { TrackingSettings } from '../tracking/tracking';

export const LOOKUP_KINDS = [
  'doorType', 'doorFamily', 'doorColor', 'accessory', 'customerType', 'stockCategory', 'defectCategory', 'checkItem', 'sector', 'lostReason',
] as const;
export type LookupKind = (typeof LOOKUP_KINDS)[number];

export interface LookupItem {
  /** `${kind}:${code}` */
  id: string;
  kind: LookupKind;
  /** stable key stored by the business data; never changes after creation */
  code: string;
  ar: string;
  en: string;
  active: boolean;
  /** display order (ascending) */
  order: number;
  /* kind-specific fields */
  material?: DoorMaterial;        // doorType
  shape?: DoorFamily;             // doorFamily
  hex?: string;                   // doorColor
  price?: number;                 // accessory
  accKind?: AccessoryKind;        // accessory
  glassOnly?: boolean;            // accessory
  defaultOn?: boolean;            // accessory
  category?: string;              // checkItem → defectCategory code
  types?: string[];               // checkItem → doorType codes (empty = every door)
  icon?: string;                  // sector
  descAr?: string;                // sector
  descEn?: string;                // sector
  /** doorFamily (part 19): the warranty months of the family, absent = the default of the settings */
  warrantyMonths?: number;
  /** HTTP only: server version (ETag) used for If-Match */
  version?: string;
}

/** single settings document */
export interface AppSettings {
  id: 'main';
  sizes: SizeLimits;
  presets: SizePreset[];
  contact: ContactInfo;
  /** working days (0 = Sunday) and hours per day: edited with the production module, carried through here */
  production?: { workingDays: number[]; hoursPerDay: number };
  /** ETA planning rules (efficiency, set-up, rework, delivery …); absent = engine defaults */
  planning?: PlanningSettings;
  /** company details on the invoice / receipt / Excel header (part 13); absent = the defaults */
  company?: CompanyInfo;
  /** part 18: daily-tasks hour, digest, customer message language + channel status (read-only flags); absent = defaults */
  messaging?: MessagingSettings;
  /** part 23: the margin limit, the look-back days and cost-from-receipt; absent = defaults */
  margin?: MarginSettings;
  /** part 24: the commission per done job by team kind; only a caller with accounting.view gets it (absent otherwise) */
  commission?: CommissionSettings;
  /** part 22: quote validity, follow-up days, expiring window and reminder limit; absent = defaults */
  quotes?: QuoteSettings;
  /** part 19: default warranty months and the maintenance reminder interval (setup.edit) */
  aftersales?: AftersalesSettings;
  /** part 25: whether review requests go out, the delay, the link validity and the Google review link (setup.edit) */
  reviews?: ReviewSettings;
  /** part 27: the automatic order tracking messages and whether the public page shows the remaining amount (setup.edit) */
  tracking?: TrackingSettings;
  /** part 15: the customer signature on a done job and the public photo limit (setup.edit) */
  files?: FileSettings;
  /** HTTP only: server version (ETag) of the settings document */
  version?: string;
}

/** the i18n key prefix each kind's labels are published under (so every existing `'family.' + id | t` keeps working) */
export const LABEL_PREFIX: Partial<Record<LookupKind, string>> = {
  doorType: 'type.', doorFamily: 'family.', doorColor: 'color.', customerType: 'ctype.',
  stockCategory: 'stock.cat.', defectCategory: 'quality.cat.', sector: 'site.sector.', lostReason: 'lost.',
};

export const lookupId = (kind: LookupKind, code: string): string => `${kind}:${code}`;
export const byOrder = (a: LookupItem, b: LookupItem): number => a.order - b.order || a.code.localeCompare(b.code);
export const ofKind = (items: readonly LookupItem[], kind: LookupKind): LookupItem[] => items.filter((i) => i.kind === kind).sort(byOrder);

/** turns a free label into a code: latin letters/digits/dashes; falls back to a short random id */
export const makeCode = (text: string, taken: readonly string[]): string => {
  const base = text.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'x' + Math.random().toString(36).slice(2, 7);
  let c = base; let n = 2;
  while (taken.includes(c)) c = `${base}-${n++}`;
  return c;
};

/* ---------- seed (today's built-in values) ---------- */

const mk = (kind: LookupKind, code: string, ar: string, en: string, order: number, extra: Partial<LookupItem> = {}): LookupItem =>
  ({ id: lookupId(kind, code), kind, code, ar, en, active: true, order, ...extra });

const FAMILY_LABELS: Record<DoorFamily, [string, string]> = {
  plain: ['سادة', 'Plain'], engraved: ['محفور', 'Engraved'], modern: ['مودرن', 'Modern'], decorative: ['ديكور', 'Decorative'],
  concealed: ['مخفي', 'Concealed'], sliding: ['سحاب', 'Sliding'], luxury: ['فاخر', 'Luxury'], glass: ['زجاج', 'Glass'],
};
const CTYPE_LABELS: Record<string, [string, string]> = {
  contractor: ['مقاول', 'Contractor'], developer: ['مطوّر عقاري', 'Developer'], showroom: ['معرض / تاجر', 'Showroom / dealer'], individual: ['فرد', 'Individual'],
};
const STOCK_LABELS: Record<string, [string, string]> = {
  profile: ['بروفايل', 'Profiles'], board: ['ألواح وحشو', 'Boards & fill'], hardware: ['إكسسوارات', 'Hardware'],
  glass: ['زجاج', 'Glass'], finish: ['تشطيب', 'Finishes'], packaging: ['تغليف', 'Packaging'],
};
const DEFECT_LABELS: Record<string, [string, string]> = {
  dimension: ['المقاسات', 'Dimensions'], surface: ['السطح', 'Surface'], hardware: ['الإكسسوارات', 'Hardware'], finish: ['التشطيب', 'Finish'], packaging: ['التغليف', 'Packaging'],
};
const SECTOR_SEED: { code: string; icon: string; ar: string; en: string; descAr: string; descEn: string }[] = [
  { code: 'villas', icon: 'villa', ar: 'الفلل والمنازل', en: 'Villas & homes', descAr: 'تصاميم دافئة لغرف النوم والمعيشة', descEn: 'Warm designs for bedrooms and living areas' },
  { code: 'hotels', icon: 'hotel', ar: 'الفنادق والمنتجعات', en: 'Hotels & resorts', descAr: 'كميات كبيرة بجودة متطابقة وعزل صوتي', descEn: 'Large volumes, identical quality, sound insulation' },
  { code: 'clinics', icon: 'clinic', ar: 'العيادات والمستشفيات', en: 'Clinics & hospitals', descAr: 'أسطح سهلة التنظيف ومقاومة للرطوبة', descEn: 'Easy-clean, moisture-proof surfaces' },
  { code: 'offices', icon: 'office', ar: 'المكاتب والأبراج', en: 'Offices & towers', descAr: 'أبواب أنيقة بمقاسات موحّدة وتسليم على دفعات', descEn: 'Elegant doors in standard sizes, delivered in batches' },
];

const LOST_REASON_SEED: [string, string, string][] = [
  ['price', 'السعر غالي', 'Price too high'], ['lead-time', 'المدة طويلة', 'Lead time too long'], ['competitor', 'اختار منافس', 'Chose a competitor'], ['no-response', 'ما عاد رد', 'No response'],
  ['changed-mind', 'لغى المشروع', 'Project cancelled'], ['design', 'ما عجبه التصميم أو الموديل', 'Did not like the design or model'], ['other', 'غير ذلك', 'Other'],
];

export const seedLookups = (): LookupItem[] => [
  mk('doorType', 'PVC', 'PVC', 'PVC', 1, { material: 'PVC' }),
  mk('doorType', 'WPVC', 'WPC', 'WPC', 2, { material: 'WPVC' }),
  ...DOOR_FAMILIES.map((f, i) => mk('doorFamily', f, FAMILY_LABELS[f][0], FAMILY_LABELS[f][1], i + 1, { shape: f })),
  ...DEFAULT_DOOR_COLORS.map((c, i) => mk('doorColor', c.id, c.ar, c.en, i + 1, { hex: c.hex })),
  ...DEFAULT_ACCESSORIES.map((a, i) => mk('accessory', a.id, a.ar, a.en, i + 1, { price: a.price, accKind: a.kind, glassOnly: !!a.glassOnly, defaultOn: !!a.defaultOn })),
  ...CUSTOMER_TYPES.map((c, i) => mk('customerType', c, CTYPE_LABELS[c]?.[0] ?? c, CTYPE_LABELS[c]?.[1] ?? c, i + 1)),
  ...STOCK_CATEGORIES.map((c, i) => mk('stockCategory', c, STOCK_LABELS[c]?.[0] ?? c, STOCK_LABELS[c]?.[1] ?? c, i + 1)),
  ...DEFECT_CATEGORIES.map((c, i) => mk('defectCategory', c, DEFECT_LABELS[c]?.[0] ?? c, DEFECT_LABELS[c]?.[1] ?? c, i + 1)),
  ...ALL_ITEMS.map((it, i) => mk('checkItem', it.id, it.ar, it.en, i + 1, { category: it.category, types: it.types ?? [] })),
  ...SECTOR_SEED.map((s, i) => mk('sector', s.code, s.ar, s.en, i + 1, { icon: s.icon, descAr: s.descAr, descEn: s.descEn })),
  ...LOST_REASON_SEED.map(([code, ar, en], i) => mk('lostReason', code, ar, en, i + 1)),
];

export const seedSettings = (): AppSettings[] => [
  { id: 'main', sizes: { ...DEFAULT_SIZE_LIMITS }, presets: DEFAULT_SIZE_PRESETS.map((p) => ({ ...p })), contact: { ...DEFAULT_CONTACT }, company: { ...DEFAULT_COMPANY } },
];
export const seedProjects = (): SiteProject[] => DEFAULT_PROJECTS.map((p) => ({ ...p, active: true }));

/* ---------- publishing to the live registries ---------- */

/** label dictionaries for every kind that publishes i18n keys */
export const lookupLabels = (items: readonly LookupItem[]): { ar: Record<string, string>; en: Record<string, string> } => {
  const ar: Record<string, string> = {}; const en: Record<string, string> = {};
  for (const i of items) {
    const p = LABEL_PREFIX[i.kind];
    if (!p) continue;
    ar[p + i.code] = i.ar; en[p + i.code] = i.en || i.ar;
    if (i.kind === 'sector') { ar[p + i.code + '.d'] = i.descAr ?? ''; en[p + i.code + '.d'] = i.descEn || i.descAr || ''; }
  }
  return { ar, en };
};

const replace = <T>(arr: T[], next: T[]): void => { arr.splice(0, arr.length, ...next); };
const activeCodes = (items: readonly LookupItem[], kind: LookupKind): string[] => ofKind(items, kind).filter((i) => i.active).map((i) => i.code);

/** pushes master data into the domain registries every screen reads */
export const applyLookups = (items: readonly LookupItem[]): void => {
  applyCatalogLookups({
    types: ofKind(items, 'doorType').map((t) => ({ id: t.code, material: t.material ?? 'PVC', active: t.active })),
    families: ofKind(items, 'doorFamily').map((f) => ({ id: f.code, shape: f.shape ?? 'plain', active: f.active })),
    colors: ofKind(items, 'doorColor').map((c) => ({ id: c.code, ar: c.ar, en: c.en, hex: c.hex ?? '#cccccc', active: c.active })),
  });
  applyAccessories(ofKind(items, 'accessory').filter((a) => a.active).map((a): Accessory => ({
    id: a.code, kind: a.accKind ?? 'other', ar: a.ar, en: a.en, price: a.price ?? 0, glassOnly: a.glassOnly, defaultOn: a.defaultOn,
  })));
  replace(CUSTOMER_TYPES, activeCodes(items, 'customerType'));
  replace(STOCK_CATEGORIES, activeCodes(items, 'stockCategory'));
  replace(DEFECT_CATEGORIES, activeCodes(items, 'defectCategory'));
  const checks = ofKind(items, 'checkItem');
  applyChecklist(
    checks.map((c): ChecklistItem => ({ id: c.code, ar: c.ar, en: c.en, category: c.category ?? '', types: c.types ?? [] })),
    checks.filter((c) => c.active).map((c) => c.code),
  );
  applySiteContent({ sectors: ofKind(items, 'sector').filter((s) => s.active).map((s): SiteSector => ({ id: s.code, icon: s.icon || 'door' })) });
};

export const applySettings = (s: AppSettings | undefined): void => {
  if (!s) return;
  applySizeSettings(s.sizes, s.presets);
  applySiteContent({ contact: s.contact });
};

/* ---------- rules ---------- */

export type LookupError = 'ar' | 'code' | 'codeTaken' | 'hex' | 'price' | 'category';
export const validateLookup = (i: LookupItem, siblings: readonly LookupItem[]): LookupError[] => {
  const e: LookupError[] = [];
  if (!i.ar.trim()) e.push('ar');
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(i.code)) e.push('code');
  else if (siblings.some((s) => s.kind === i.kind && s.code === i.code && s.id !== i.id)) e.push('codeTaken');
  if (i.kind === 'doorColor' && !/^#[0-9a-fA-F]{6}$/.test(i.hex ?? '')) e.push('hex');
  if (i.kind === 'accessory' && !(Number.isFinite(i.price) && (i.price ?? -1) >= 0)) e.push('price');
  if (i.kind === 'checkItem' && !i.category) e.push('category');
  return e;
};

export type SizeSettingsError = 'range' | 'order' | 'preset';
export const validateSizes = (s: SizeLimits, presets: readonly SizePreset[]): SizeSettingsError[] => {
  const e: SizeSettingsError[] = [];
  const all = [s.minW, s.maxW, s.minH, s.maxH];
  if (all.some((v) => !Number.isFinite(v) || v <= 0)) e.push('range');
  else if (s.minW >= s.maxW || s.minH >= s.maxH) e.push('order');
  if (presets.some((p) => !(p.w >= s.minW && p.w <= s.maxW && p.h >= s.minH && p.h <= s.maxH))) e.push('preset');
  return e;
};
