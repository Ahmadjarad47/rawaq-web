import { LookupKind } from '../../../domain/lookups/lookup';

/** what each lookup page edits; `fields` decides which extra inputs the form shows */
export type LookupField = 'material' | 'shape' | 'warranty' | 'hex' | 'price' | 'glassOnly' | 'defaultOn' | 'accKind' | 'category' | 'types' | 'icon' | 'desc';
export interface LookupPageConfig { kind: LookupKind; fields: LookupField[]; /** the code can be typed (latin) when creating */ icon: string }

export const LOOKUP_PAGES: Record<string, LookupPageConfig> = {
  'door-types': { kind: 'doorType', fields: ['material'], icon: 'catalog' },
  'door-families': { kind: 'doorFamily', fields: ['shape', 'warranty'], icon: 'catalog' },
  colors: { kind: 'doorColor', fields: ['hex'], icon: 'catalog' },
  accessories: { kind: 'accessory', fields: ['price', 'accKind', 'glassOnly', 'defaultOn'], icon: 'bom' },
  'stock-categories': { kind: 'stockCategory', fields: [], icon: 'stock' },
  'customer-types': { kind: 'customerType', fields: [], icon: 'customers' },
  'defect-categories': { kind: 'defectCategory', fields: [], icon: 'quality' },
  'check-items': { kind: 'checkItem', fields: ['category', 'types'], icon: 'quality' },
  sectors: { kind: 'sector', fields: ['icon', 'desc'], icon: 'site' },
  'lost-reasons': { kind: 'lostReason', fields: [], icon: 'catalog' },
};

export const SETUP_ROUTES: { slug: string; page: 'lookup' | 'sizes' | 'projects' | 'contact' | 'planning' | 'company' | 'messaging' | 'templates' | 'backups' | 'quotes' | 'aftersales' | 'tracking' | 'files' | 'photos' }[] = [
  ...Object.keys(LOOKUP_PAGES).map((slug) => ({ slug, page: 'lookup' as const })),
  { slug: 'sizes', page: 'sizes' }, { slug: 'projects', page: 'projects' }, { slug: 'contact', page: 'contact' },
  { slug: 'planning', page: 'planning' }, { slug: 'company', page: 'company' },
  { slug: 'messaging', page: 'messaging' }, { slug: 'templates', page: 'templates' }, { slug: 'backups', page: 'backups' },
  { slug: 'quotes', page: 'quotes' },
  { slug: 'aftersales', page: 'aftersales' },
  { slug: 'tracking', page: 'tracking' },
  { slug: 'files', page: 'files' },
  { slug: 'photos', page: 'photos' },
];
