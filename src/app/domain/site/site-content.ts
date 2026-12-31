import { FamilyId } from '../catalog/product';

/**
 * Public-site content. Sectors, projects and contact details are master data edited in the admin
 * ("محتوى الموقع"); these exports are the live values, refreshed in place by `applySiteContent()` at start-up.
 */
/** id of a sector (label keys `site.sector.<id>` and `site.sector.<id>.d`) */
export type SectorId = string;
export interface SiteSector { id: SectorId; icon: string }
export const SECTORS: SiteSector[] = [
  { id: 'villas', icon: 'villa' }, { id: 'hotels', icon: 'hotel' }, { id: 'clinics', icon: 'clinic' }, { id: 'offices', icon: 'office' },
];

/** an uploaded photo of the public site (docs of the API: modules/29-site-photos.md); the URLs carry a content hash */
export interface SitePhoto { id: string; width: number; height: number; src: { '480': string; '960': string; '1600': string; jpg: string } }

export interface SiteProject {
  id: string;
  sector: SectorId;
  ar: string; en: string;
  cityAr: string; cityEn: string;
  doors: number;
  year: number;
  family: FamilyId;
  color: string;
  /** the album, cover first; an empty one hides the project from the site (missing = the demo data, drawn from the built-in renders) */
  photos?: SitePhoto[];
  /** hidden from the site when false (missing = shown) */
  active?: boolean;
  /** admin only: display order and the server version (If-Match) */
  order?: number;
  version?: string;
}
export const DEFAULT_PROJECTS: readonly SiteProject[] = [
  { id: 'j1', sector: 'villas', ar: 'فيلا القرين', en: 'Al-Qurain Villa', cityAr: 'القرين', cityEn: 'Al-Qurain', doors: 24, year: 2026, family: 'luxury', color: 'walnut' },
  { id: 'j2', sector: 'hotels', ar: 'فندق الخليج – السالمية', en: 'Gulf Hotel – Salmiya', cityAr: 'السالمية', cityEn: 'Salmiya', doors: 140, year: 2025, family: 'modern', color: 'oak' },
  { id: 'j3', sector: 'clinics', ar: 'مركز النور الطبي', en: 'Al-Noor Medical Center', cityAr: 'حولي', cityEn: 'Hawalli', doors: 56, year: 2026, family: 'glass', color: 'white' },
  { id: 'j4', sector: 'offices', ar: 'أبراج الشرق للمكاتب', en: 'Sharq Office Towers', cityAr: 'مدينة الكويت', cityEn: 'Kuwait City', doors: 210, year: 2025, family: 'concealed', color: 'lightgrey' },
  { id: 'j5', sector: 'villas', ar: 'فلل مشرف السكنية', en: 'Mishref Residences', cityAr: 'مشرف', cityEn: 'Mishref', doors: 88, year: 2026, family: 'engraved', color: 'beige' },
  { id: 'j6', sector: 'hotels', ar: 'منتجع الخيران', en: 'Khairan Resort', cityAr: 'الخيران', cityEn: 'Khairan', doors: 96, year: 2025, family: 'sliding', color: 'black' },
];

export const PROJECTS: SiteProject[] = [...DEFAULT_PROJECTS];

/** what the public site shows: switched on, and with at least one photo once the server knows about photos */
export const isShownOnSite = (p: SiteProject): boolean => p.active !== false && (!p.photos || p.photos.length > 0);

/** the uploaded photos of the fixed places (home-hero, home-craft, family-<shape>); a place without one keeps its built-in picture */
export const PHOTOS: Record<string, SitePhoto> = {};

export interface ContactInfo { phone: string; whatsapp: string; email: string }
export const DEFAULT_CONTACT: Readonly<ContactInfo> = {
  phone: '+965 2290 0000',
  whatsapp: '96522900000',
  email: 'sales@rawaq-kuwait.example',
};
export const CONTACT: ContactInfo = { ...DEFAULT_CONTACT };

const listeners = new Set<() => void>();
/** called after every `applySiteContent()` (site.data.ts turns it into a signal; the domain stays framework free) */
export const onSiteContent = (fn: () => void): void => { listeners.add(fn); };

export const applySiteContent = (c: { sectors?: SiteSector[]; projects?: SiteProject[]; contact?: ContactInfo; photos?: Record<string, SitePhoto> }): void => {
  if (c.sectors) SECTORS.splice(0, SECTORS.length, ...c.sectors);
  if (c.projects) PROJECTS.splice(0, PROJECTS.length, ...c.projects.filter(isShownOnSite));
  if (c.contact) Object.assign(CONTACT, c.contact);
  if (c.photos) { for (const k of Object.keys(PHOTOS)) delete PHOTOS[k]; Object.assign(PHOTOS, c.photos); }
  listeners.forEach((fn) => fn());
};
