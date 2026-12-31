import { DoorFamily, DoorMaterial } from '../../domain/catalog/product';
import { AppSettings, LOOKUP_KINDS, LookupItem, LookupKind, lookupId } from '../../domain/lookups/lookup';
import { AccessoryKind, SizeLimits, SizePreset } from '../../domain/quotes/pricing';
import { ContactInfo, SitePhoto, SiteProject } from '../../domain/site/site-content';
import { DEFAULT_MESSAGING, MessagingSettings } from '../../domain/messaging/messaging';
import { DEFAULT_MARGIN, MarginSettings } from '../../domain/accounting/margin-watch';
import { CommissionSettings, DEFAULT_COMMISSION } from '../../domain/delivery/team-performance';
import { DEFAULT_QUOTE_SETTINGS, QuoteSettings } from '../../domain/quotes/followup';
import { AftersalesSettings, DEFAULT_AFTERSALES } from '../../domain/aftersales/aftersales';
import { DEFAULT_REVIEW_SETTINGS, ReviewSettings } from '../../domain/reviews/reviews';
import { DEFAULT_TRACKING_SETTINGS, TrackingSettings } from '../../domain/tracking/tracking';
import { DEFAULT_FILE_SETTINGS, FileSettings } from '../../domain/files/files';
import { CompanyInfo, DEFAULT_COMPANY, normalizeCompany } from '../../domain/company/company';
import { DEFAULT_PLANNING, PlanningSettings } from '../../domain/planning/planning-settings';
import { lookupKindFromApi, lookupKindToApi } from './enum-map';

/* ---------- wire shapes (docs/modules/02-master-data.md) ---------- */

/** the attributes a lookup may carry, per kind (null/absent when the kind does not use them) */
interface LookupAttrsDto {
  material?: DoorMaterial | null;
  shape?: DoorFamily | null;
  hex?: string | null;
  price?: number | null;
  accKind?: AccessoryKind | null;
  glassOnly?: boolean | null;
  defaultOn?: boolean | null;
  category?: string | null;
  types?: string[] | null;
  icon?: string | null;
  descAr?: string | null;
  descEn?: string | null;
  warrantyMonths?: number | null;
}
/** admin: GET /lookups */
export interface LookupDto extends LookupAttrsDto {
  id: string; kind: string; code: string; nameAr: string; nameEn: string | null; active: boolean; order: number; version: number | string;
}
/** public bundle entry: no id/version, labels are `ar`/`en` */
export interface PublicLookupDto extends LookupAttrsDto { code: string; ar: string; en: string | null; active: boolean; order: number }
export interface ProductionDto { workingDays: number[]; hoursPerDay: number }
/** planning rules; decimals may arrive as numeric strings, a missing field means the engine default */
export type PlanningDto = { [K in keyof PlanningSettings]?: number | string | null };
/** part 13: the company section (`PUT /settings/company`); optional/nullable text fields may arrive as null */
export type CompanyDto = { [K in keyof CompanyInfo]?: string | null };
export interface SettingsDto {
  sizes: SizeLimits; presets: SizePreset[]; contact: ContactInfo; production: ProductionDto; planning?: PlanningDto | null; company?: CompanyDto | null; messaging?: Partial<MessagingSettings> | null; margin?: Partial<MarginSettings> | null; quotes?: Partial<QuoteSettings> | null; aftersales?: Partial<AftersalesSettings> | null; reviews?: Partial<ReviewSettings> | null; tracking?: Partial<TrackingSettings> | null; files?: Partial<FileSettings> | null; commission?: Partial<Record<keyof CommissionSettings, number | string>> | null; version?: number | string;
}
export interface PublicProjectDto {
  id: string; sector: string; ar: string; en: string; cityAr: string; cityEn: string; doors: number; year: number; family: string; color: string;
  /** part 29; absent from an older server */
  photos?: SitePhoto[];
}
export interface SiteProjectDto {
  id: string; sector: string; nameAr: string; nameEn: string; cityAr: string; cityEn: string; doors: number; year: number;
  family: string; color: string; active: boolean; order: number; version: number | string;
}
export interface BundleDto {
  lookups: Record<string, PublicLookupDto[]>;
  settings: { sizes: SizeLimits; presets: SizePreset[]; contact: ContactInfo; production: ProductionDto };
  projects: PublicProjectDto[];
  /** part 29: the uploaded photos of the fixed places, by place; absent from an older server */
  photos?: Record<string, SitePhoto>;
}
export type UsageDto = Record<string, { source: string; n: number }[]>;

/** everything the SPA reads at start-up */
export interface MasterData { lookups: LookupItem[]; settings: AppSettings; projects: SiteProject[]; photos: Record<string, SitePhoto> }

/* ---------- lookups ---------- */

const isKind = (k: string): k is LookupKind => (LOOKUP_KINDS as readonly string[]).includes(k);
const nn = <T>(v: T | null | undefined): T | undefined => (v === null || v === undefined ? undefined : v);

/** copies only the attributes that are present (null from the API = not applicable to the kind) */
const attrs = (d: LookupAttrsDto): Partial<LookupItem> => {
  const o: Partial<LookupItem> = {};
  if (nn(d.material)) o.material = d.material!;
  if (nn(d.shape)) o.shape = d.shape!;
  if (nn(d.hex)) o.hex = d.hex!;
  if (nn(d.price) !== undefined) o.price = Number(d.price);
  if (nn(d.accKind)) o.accKind = d.accKind!;
  if (nn(d.glassOnly) !== undefined) o.glassOnly = d.glassOnly!;
  if (nn(d.defaultOn) !== undefined) o.defaultOn = d.defaultOn!;
  if (nn(d.category)) o.category = d.category!;
  if (nn(d.types)) o.types = [...d.types!];
  if (nn(d.icon)) o.icon = d.icon!;
  if (nn(d.descAr) !== undefined) o.descAr = d.descAr!;
  if (nn(d.descEn) !== undefined) o.descEn = d.descEn!;
  if (nn(d.warrantyMonths) !== undefined) o.warrantyMonths = Number(d.warrantyMonths);
  return o;
};

/** admin lookup → domain: `id` is the server uuid, business data keeps referencing `code` */
export const lookupFromDto = (d: LookupDto): LookupItem => ({
  id: d.id, kind: lookupKindFromApi(d.kind) as LookupKind, code: d.code, ar: d.nameAr, en: d.nameEn ?? '', active: d.active, order: d.order,
  ...attrs(d), version: String(d.version),
});

/** public bundle entry → domain (no server id: the SPA's `${kind}:${code}`; read-only until the admin list replaces it) */
export const lookupFromPublic = (kindApi: string, d: PublicLookupDto): LookupItem | null => {
  const kind = lookupKindFromApi(kindApi);
  if (!isKind(kind)) return null;
  return { id: lookupId(kind, d.code), kind, code: d.code, ar: d.ar, en: d.en ?? '', active: d.active, order: d.order, ...attrs(d) };
};

/** domain → POST/PUT body; only the fields of the kind are sent (the server zeroes the rest anyway) */
export const lookupToBody = (i: LookupItem, isNew: boolean): Record<string, unknown> => {
  const b: Record<string, unknown> = {
    kind: lookupKindToApi(i.kind), nameAr: i.ar, nameEn: i.en, active: i.active, order: i.order,
  };
  // a new item without a code lets the server derive it from the names (makeCode)
  if (i.code || !isNew) b['code'] = i.code;
  switch (i.kind) {
    case 'doorType': b['material'] = i.material ?? 'PVC'; break;
    case 'doorFamily': b['shape'] = i.shape ?? 'plain'; b['warrantyMonths'] = i.warrantyMonths ?? null; break;
    case 'doorColor': b['hex'] = i.hex; break;
    case 'accessory':
      b['price'] = Number(i.price ?? 0); b['accKind'] = i.accKind ?? 'other'; b['glassOnly'] = !!i.glassOnly; b['defaultOn'] = !!i.defaultOn; break;
    case 'checkItem': b['category'] = i.category; b['types'] = i.types ?? []; break;
    case 'sector': b['icon'] = i.icon ?? ''; b['descAr'] = i.descAr ?? ''; b['descEn'] = i.descEn ?? ''; break;
    default: break;
  }
  return b;
};

/* ---------- settings ---------- */

export const planningFromDto = (d: PlanningDto): PlanningSettings => {
  const out = { ...DEFAULT_PLANNING };
  for (const k of Object.keys(out) as (keyof PlanningSettings)[]) {
    const v = d[k];
    const x = v === null || v === undefined || v === '' ? NaN : Number(v);
    if (Number.isFinite(x)) out[k] = x;
  }
  return out;
};
export const planningToBody = (p: PlanningSettings): Record<string, number> => ({ ...p });

/** missing/null fields fall back to the defaults (name/address) or empty (cr number, notes) */
export const companyFromDto = (d: CompanyDto): CompanyInfo => {
  const out: CompanyInfo = { ...DEFAULT_COMPANY };
  for (const k of Object.keys(out) as (keyof CompanyInfo)[]) { const v = d[k]; if (typeof v === 'string') out[k] = v; }
  return out;
};
/** the PUT /settings/company body: empty optional fields go as null */
export const companyToBody = (c: CompanyInfo): Record<string, string | null> => {
  const n = normalizeCompany(c);
  return { nameAr: n.nameAr, nameEn: n.nameEn, addressAr: n.addressAr, addressEn: n.addressEn, crNo: n.crNo || null, noteAr: n.noteAr || null, noteEn: n.noteEn || null };
};

export const settingsFromDto = (d: SettingsDto): AppSettings => ({
  id: 'main',
  sizes: { ...d.sizes },
  presets: (d.presets ?? []).map((p) => ({ w: p.w, h: p.h })),
  contact: { ...d.contact },
  production: d.production ? { workingDays: [...d.production.workingDays], hoursPerDay: d.production.hoursPerDay } : undefined,
  ...(d.planning ? { planning: planningFromDto(d.planning) } : {}),
  ...(d.company ? { company: companyFromDto(d.company) } : {}),
  ...(d.messaging ? { messaging: { ...DEFAULT_MESSAGING, ...d.messaging } } : {}),
  ...(d.margin ? { margin: { ...DEFAULT_MARGIN, ...d.margin } } : {}),
  ...(d.commission ? { commission: { deliveryPerJob: Number(d.commission.deliveryPerJob ?? DEFAULT_COMMISSION.deliveryPerJob), installationPerJob: Number(d.commission.installationPerJob ?? DEFAULT_COMMISSION.installationPerJob) } } : {}),
  ...(d.quotes ? { quotes: { ...DEFAULT_QUOTE_SETTINGS, ...d.quotes } } : {}),
  ...(d.aftersales ? { aftersales: { ...DEFAULT_AFTERSALES, ...d.aftersales } } : {}),
  ...(d.reviews ? { reviews: { ...DEFAULT_REVIEW_SETTINGS, ...d.reviews } } : {}),
  ...(d.tracking ? { tracking: { ...DEFAULT_TRACKING_SETTINGS, ...d.tracking } } : {}),
  ...(d.files ? { files: { ...DEFAULT_FILE_SETTINGS, ...d.files } } : {}),
  ...(d.version !== undefined ? { version: String(d.version) } : {}),
});

/* ---------- site projects ---------- */

export const siteProjectFromDto = (d: SiteProjectDto): SiteProject => ({
  id: d.id, sector: d.sector, ar: d.nameAr, en: d.nameEn, cityAr: d.cityAr, cityEn: d.cityEn, doors: d.doors, year: d.year,
  family: d.family, color: d.color, active: d.active, order: d.order, version: String(d.version),
});
export const siteProjectFromPublic = (d: PublicProjectDto): SiteProject => ({
  id: d.id, sector: d.sector, ar: d.ar, en: d.en, cityAr: d.cityAr, cityEn: d.cityEn, doors: d.doors, year: d.year,
  family: d.family, color: d.color, active: true, ...(d.photos ? { photos: d.photos } : {}),
});
export const siteProjectToBody = (p: SiteProject, order: number): Record<string, unknown> => ({
  sector: p.sector, nameAr: p.ar, nameEn: p.en, cityAr: p.cityAr, cityEn: p.cityEn, doors: p.doors, year: p.year,
  family: p.family, color: p.color, active: p.active !== false, order: p.order ?? order,
});

/* ---------- the public bundle ---------- */

export const bundleFromDto = (b: BundleDto): MasterData => {
  const lookups: LookupItem[] = [];
  for (const [kind, list] of Object.entries(b.lookups ?? {})) {
    for (const d of list) { const i = lookupFromPublic(kind, d); if (i) lookups.push(i); }
  }
  return {
    lookups,
    settings: settingsFromDto({ ...b.settings }),
    projects: (b.projects ?? []).map(siteProjectFromPublic),
    photos: b.photos ?? {},
  };
};
