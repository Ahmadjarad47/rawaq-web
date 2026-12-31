import { DOOR_FAMILIES, DoorFamily, FamilyId, shapeOf } from '../../domain/catalog/product';

/**
 * Single manifest for every photographic image on the public site. Today these are renders of our own doors
 * (see dev/render-studio.page.ts); to switch to real factory photos, drop files in public/renders and change `src` here.
 */
export interface MediaDef { src: string; w: number; h: number; alt: { ar: string; en: string } }

const def = (src: string, w: number, h: number, ar: string, en: string): MediaDef => ({ src: `renders/${src}.webp`, w, h, alt: { ar, en } });

export const HERO_KEYS = ['hero-1', 'hero-2', 'hero-3'] as const;
export const SECTOR_KEYS = ['sector-villas', 'sector-hotels', 'sector-clinics', 'sector-offices'] as const;
export const PROJECT_KEYS = ['project-j1', 'project-j2', 'project-j3', 'project-j4', 'project-j5', 'project-j6'] as const;
export const CONCEALED_KEYS = ['concealed-1', 'concealed-2', 'concealed-3'] as const;

const FAMILY_AR: Record<DoorFamily, string> = {
  plain: 'باب سادة', engraved: 'باب محفور', modern: 'باب عصري', decorative: 'باب مزخرف', concealed: 'باب مخفي', sliding: 'باب سحّاب', luxury: 'باب فاخر', glass: 'باب زجاجي',
};

export const MEDIA: Record<string, MediaDef> = {
  'hero-1': def('hero/hero-1', 2400, 1350, 'أبواب رواق بإضاءة مسائية دافئة', 'Rawaq doors in warm evening light'),
  'hero-2': def('hero/hero-2', 2400, 1350, 'باب فاخر بلون الجوز', 'A walnut luxury door'),
  'gallery': def('hero/gallery', 2300, 1293, 'ممر معرض رواق بأقواس حجرية', 'The Rawaq gallery corridor with stone arches'),
  'hero-3': def('hero/hero-3', 2400, 1350, 'باب مخفي داخل الجدار', 'A concealed door flush with the wall'),
  'feeling': def('misc/feeling', 1000, 1250, 'باب داكن بإضاءة هادئة', 'A dark door in quiet light'),
  'concealed-1': def('misc/concealed-1', 900, 1500, 'الباب المخفي مغلقاً', 'Concealed door, closed'),
  'concealed-2': def('misc/concealed-2', 1440, 1500, 'الباب المخفي بين الألواح', 'Concealed door hidden in panelling'),
  'concealed-3': def('misc/concealed-3', 900, 1500, 'الباب المخفي بأي لون', 'Concealed door in any finish'),
  'sector-villas': def('sector/villas', 1400, 1000, 'أبواب الفلل والمنازل', 'Villa and residence doors'),
  'sector-hotels': def('sector/hotels', 1400, 1000, 'أبواب الفنادق', 'Hotel doors'),
  'sector-clinics': def('sector/clinics', 1400, 1000, 'أبواب العيادات', 'Clinic doors'),
  'sector-offices': def('sector/offices', 1400, 1000, 'أبواب المكاتب', 'Office doors'),
};
for (const f of DOOR_FAMILIES) MEDIA['family-' + f] = def(`family/${f}`, 900, 1500, FAMILY_AR[f], `${f} door`);
for (const id of ['j1', 'j2', 'j3', 'j4', 'j5', 'j6']) MEDIA['project-' + id] = def(`project/${id}`, 960, 1280, 'مشروع منفّذ', 'Delivered project');

/** where the dashboard's own photos go: the place on the server, the built-in picture it replaces, and the shape of its frame */
export interface SiteSlot { slot: string; key: string; shape: 'wide' | 'tall' | 'square'; alt?: { ar: string; en: string } }
export const SITE_SLOTS: readonly SiteSlot[] = [
  { slot: 'home-hero', key: 'hero-2', shape: 'wide', alt: { ar: 'باب من صنع رواق الكويت', en: 'A door made by Rawaq Kuwait' } },
  { slot: 'home-craft', key: 'concealed-2', shape: 'square', alt: { ar: 'باب من صنع رواق الكويت', en: 'A door made by Rawaq Kuwait' } },
  ...DOOR_FAMILIES.map((f): SiteSlot => ({ slot: 'family-' + f, key: 'family-' + f, shape: 'tall' })),
];

/**
 * The cover of a site project: its own photo when the manifest has one (`project-<id>`), otherwise the render of
 * the project's door family, so a project added in the admin (server id) never shows an empty frame.
 */
export const projectMediaKey = (p: { id: string; family: FamilyId }): string =>
  MEDIA['project-' + p.id] ? 'project-' + p.id : 'family-' + shapeOf(p.family);
/** the shared shape of every project cover (the project photos are 3:4) */
export const PROJECT_RATIO = '3 / 4';
