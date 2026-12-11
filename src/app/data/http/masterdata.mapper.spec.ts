import { describe, expect, it } from 'vitest';
import { LookupItem } from '../../domain/lookups/lookup';
import { DEFAULT_PLANNING } from '../../domain/planning/planning-settings';
import { SiteProject } from '../../domain/site/site-content';
import {
  BundleDto, LookupDto, SettingsDto, SiteProjectDto,
  bundleFromDto, companyFromDto, companyToBody, lookupFromDto, lookupFromPublic, lookupToBody, planningFromDto, planningToBody, settingsFromDto, siteProjectFromDto, siteProjectToBody,
} from './masterdata.mapper';

const lookupDto = (over: Partial<LookupDto> = {}): LookupDto => ({
  id: '0190-uuid', kind: 'door-color', code: 'walnut', nameAr: 'جوزي', nameEn: 'Walnut', active: true, order: 4, hex: '#6b4a32',
  material: null, shape: null, price: null, accKind: null, glassOnly: null, defaultOn: null, category: null, types: null, icon: null, descAr: null, descEn: null,
  version: 12, ...over,
});

describe('masterdata.mapper lookups', () => {
  it('maps an admin lookup: uuid id, camel kind, nameAr/nameEn -> ar/en, nulls dropped, version as string', () => {
    const i = lookupFromDto(lookupDto());
    expect(i).toEqual({ id: '0190-uuid', kind: 'doorColor', code: 'walnut', ar: 'جوزي', en: 'Walnut', active: true, order: 4, hex: '#6b4a32', version: '12' });
  });

  it('maps every kebab kind to its LookupKind', () => {
    const kinds = ['door-type', 'door-family', 'door-color', 'accessory', 'customer-type', 'stock-category', 'defect-category', 'check-item', 'sector'];
    expect(kinds.map((k) => lookupFromDto(lookupDto({ kind: k })).kind)).toEqual([
      'doorType', 'doorFamily', 'doorColor', 'accessory', 'customerType', 'stockCategory', 'defectCategory', 'checkItem', 'sector',
    ]);
  });

  it('keeps accessory flags, check-item types and sector texts', () => {
    const a = lookupFromDto(lookupDto({ kind: 'accessory', hex: null, price: 12.5, accKind: 'lock', glassOnly: false, defaultOn: true }));
    expect(a).toMatchObject({ price: 12.5, accKind: 'lock', glassOnly: false, defaultOn: true });
    const c = lookupFromDto(lookupDto({ kind: 'check-item', hex: null, category: 'surface', types: ['PVC'] }));
    expect(c).toMatchObject({ category: 'surface', types: ['PVC'] });
    const s = lookupFromDto(lookupDto({ kind: 'sector', hex: null, icon: 'hotel', descAr: 'و', descEn: '' }));
    expect(s).toMatchObject({ icon: 'hotel', descAr: 'و', descEn: '' });
  });

  it('maps a public bundle entry to the SPA id `${kind}:${code}` without a version; unknown kinds are skipped', () => {
    const p = lookupFromPublic('customer-type', { code: 'contractor', ar: 'مقاول', en: 'Contractor', active: true, order: 1 });
    expect(p).toEqual({ id: 'customerType:contractor', kind: 'customerType', code: 'contractor', ar: 'مقاول', en: 'Contractor', active: true, order: 1 });
    expect(lookupFromPublic('mystery', { code: 'x', ar: 'x', en: '', active: true, order: 1 })).toBeNull();
  });

  const base = (over: Partial<LookupItem>): LookupItem => ({ id: 'i', kind: 'doorColor', code: 'oak', ar: 'بلوط', en: 'Oak', active: true, order: 2, ...over });

  it('builds the request body with only the fields of the kind (kebab kind)', () => {
    expect(lookupToBody(base({ hex: '#b88a55' }), false)).toEqual({
      kind: 'door-color', code: 'oak', nameAr: 'بلوط', nameEn: 'Oak', active: true, order: 2, hex: '#b88a55',
    });
    expect(lookupToBody(base({ kind: 'accessory', price: 3, accKind: 'handle', glassOnly: true }), false)).toMatchObject({
      kind: 'accessory', price: 3, accKind: 'handle', glassOnly: true, defaultOn: false,
    });
    expect(lookupToBody(base({ kind: 'checkItem', category: 'finish' }), false)).toMatchObject({ kind: 'check-item', category: 'finish', types: [] });
    expect(lookupToBody(base({ kind: 'doorType', material: 'WPVC' }), false)).toMatchObject({ kind: 'door-type', material: 'WPVC' });
    expect(lookupToBody(base({ kind: 'sector', icon: 'villa' }), false)).toMatchObject({ icon: 'villa', descAr: '', descEn: '' });
  });

  it('omits an empty code on create (the server derives it) but always sends it on update', () => {
    expect('code' in lookupToBody(base({ code: '' }), true)).toBe(false);
    expect(lookupToBody(base({ code: '' }), false)['code']).toBe('');
    expect(lookupToBody(base({ code: 'x' }), true)['code']).toBe('x');
  });
});

describe('masterdata.mapper settings, projects, bundle', () => {
  const settings: SettingsDto = {
    sizes: { minW: 60, maxW: 120, minH: 180, maxH: 260 }, presets: [{ w: 80, h: 200 }], contact: { phone: '+965 1', whatsapp: '9651', email: 'a@b.co' },
    production: { workingDays: [0, 1, 2], hoursPerDay: 8 }, version: 3,
  };
  it('maps settings to the single `main` document with production and the version', () => {
    expect(settingsFromDto(settings)).toEqual({ id: 'main', ...settings, version: '3' });
    const { version: _v, ...noVersion } = settings;
    expect('version' in settingsFromDto(noVersion)).toBe(false);
  });

  const project: SiteProjectDto = {
    id: 'p-uuid', sector: 'villas', nameAr: 'فيلا', nameEn: 'Villa', cityAr: 'القرين', cityEn: 'Qurain', doors: 24, year: 2026, family: 'luxury', color: 'walnut',
    active: false, order: 3, version: 9,
  };
  it('maps site projects both ways (nameAr/nameEn <-> ar/en)', () => {
    const p = siteProjectFromDto(project);
    expect(p).toMatchObject({ id: 'p-uuid', ar: 'فيلا', en: 'Villa', active: false, order: 3, version: '9' });
    expect(siteProjectToBody(p, 99)).toEqual({
      sector: 'villas', nameAr: 'فيلا', nameEn: 'Villa', cityAr: 'القرين', cityEn: 'Qurain', doors: 24, year: 2026, family: 'luxury', color: 'walnut', active: false, order: 3,
    });
    const fresh: SiteProject = { ...p, order: undefined, active: undefined };
    expect(siteProjectToBody(fresh, 7)).toMatchObject({ order: 7, active: true });
  });

  it('maps the whole public bundle', () => {
    const b: BundleDto = {
      lookups: {
        'door-type': [{ code: 'PVC', ar: 'PVC', en: 'PVC', active: true, order: 1, material: 'PVC' }],
        'check-item': [{ code: 'c1', ar: 'فحص', en: '', active: false, order: 1, category: 'surface', types: [] }],
        sector: [{ code: 'villas', ar: 'فلل', en: 'Villas', active: true, order: 1, icon: 'villa', descAr: 'د', descEn: 'd' }],
      },
      settings: { sizes: settings.sizes, presets: settings.presets, contact: settings.contact, production: settings.production },
      projects: [{ id: 'p1', sector: 'villas', ar: 'فيلا', en: 'Villa', cityAr: 'ق', cityEn: 'Q', doors: 2, year: 2025, family: 'plain', color: 'white' }],
    };
    const m = bundleFromDto(b);
    expect(m.lookups.map((l) => l.id)).toEqual(['doorType:PVC', 'checkItem:c1', 'sector:villas']);
    expect(m.lookups[1]).toMatchObject({ active: false, category: 'surface', types: [] });
    expect(m.settings.id).toBe('main');
    expect(m.projects[0]).toMatchObject({ id: 'p1', ar: 'فيلا', active: true });
  });
});

describe('masterdata.mapper planning settings', () => {
  const sizes = { minW: 60, maxW: 120, minH: 180, maxH: 260 };
  const contact = { phone: '+965 1', whatsapp: '9651', email: 'a@b.co' };
  const production = { workingDays: [0, 1, 2], hoursPerDay: 8 };
  it('reads planning (numbers or numeric strings) onto the settings document', () => {
    const s = settingsFromDto({
      sizes, presets: [], contact, production, version: 5,
      planning: { efficiencyPct: '80', setupMinutesPerOrder: 15, waitHours: '1.5', reworkPct: 3, deliveryDays: 2, bigOrderDoors: 25, bigOrderDeliveryDays: 3, minLeadDays: 4, defaultSupplierLeadDays: 6 },
    });
    expect(s.planning).toEqual({ efficiencyPct: 80, setupMinutesPerOrder: 15, waitHours: 1.5, reworkPct: 3, deliveryDays: 2, bigOrderDoors: 25, bigOrderDeliveryDays: 3, minLeadDays: 4, defaultSupplierLeadDays: 6 });
  });
  it('an older API without planning leaves it out; a partial one fills the defaults', () => {
    expect('planning' in settingsFromDto({ sizes, presets: [], contact, production })).toBe(false);
    expect(planningFromDto({ efficiencyPct: 90, waitHours: null, reworkPct: 'x' })).toEqual({ ...DEFAULT_PLANNING, efficiencyPct: 90 });
  });
  it('the PUT /settings/planning body is the plain planning object', () => {
    expect(planningToBody(DEFAULT_PLANNING)).toEqual({
      efficiencyPct: 100, setupMinutesPerOrder: 0, waitHours: 0, reworkPct: 0, deliveryDays: 1, bigOrderDoors: 30, bigOrderDeliveryDays: 2, minLeadDays: 0, defaultSupplierLeadDays: 5,
    });
  });
});

describe('masterdata.mapper company settings (part 13)', () => {
  const sizes = { minW: 60, maxW: 120, minH: 180, maxH: 260 };
  const contact = { phone: '+965 1', whatsapp: '9651', email: 'a@b.co' };
  const production = { workingDays: [0, 1, 2], hoursPerDay: 8 };
  const company = { nameAr: 'رواق للأبواب', nameEn: 'Rawaq Doors', addressAr: 'الري', addressEn: 'Rai', crNo: '412563', noteAr: null, noteEn: 'Thank you' };
  it('reads the company section onto the settings document; null optional fields become empty text', () => {
    const s = settingsFromDto({ sizes, presets: [], contact, production, company, version: 9 });
    expect(s.company).toEqual({ nameAr: 'رواق للأبواب', nameEn: 'Rawaq Doors', addressAr: 'الري', addressEn: 'Rai', crNo: '412563', noteAr: '', noteEn: 'Thank you' });
    expect(s.version).toBe('9');
  });
  it('an older API without company leaves it out; a partial one fills the defaults', () => {
    expect('company' in settingsFromDto({ sizes, presets: [], contact, production })).toBe(false);
    expect(companyFromDto({ nameEn: 'X Co' })).toEqual({ nameAr: 'رواق للأبواب', nameEn: 'X Co', addressAr: 'الكويت', addressEn: 'Kuwait', crNo: '', noteAr: '', noteEn: '' });
  });
  it('the PUT /settings/company body trims the text and sends empty optional fields as null', () => {
    expect(companyToBody({ nameAr: ' رواق ', nameEn: 'Rawaq ', addressAr: 'الكويت', addressEn: '', crNo: ' ', noteAr: '', noteEn: ' شروط ' })).toEqual({
      nameAr: 'رواق', nameEn: 'Rawaq', addressAr: 'الكويت', addressEn: '', crNo: null, noteAr: null, noteEn: 'شروط',
    });
  });
});

describe('masterdata.mapper messaging settings (part 18)', () => {
  const base = { sizes: { minW: 60, maxW: 120, minH: 180, maxH: 260 }, presets: [], contact: { phone: '1', whatsapp: '2', email: 'a@b.co' }, production: { workingDays: [0], hoursPerDay: 8 } };
  it('reads the messaging section (flags included); a partial one fills the defaults; an older API without it leaves it out', () => {
    const s = settingsFromDto({ ...base, messaging: { dailyTasksHour: 9, digestEnabled: false, digestEmail: true, customerMessageLang: 'en', whatsappEnabled: true, emailEnabled: false } });
    expect(s.messaging).toEqual({ dailyTasksHour: 9, digestEnabled: false, digestEmail: true, customerMessageLang: 'en', whatsappEnabled: true, emailEnabled: false });
    expect(settingsFromDto({ ...base, messaging: { dailyTasksHour: 3 } }).messaging).toMatchObject({ dailyTasksHour: 3, customerMessageLang: 'ar', whatsappEnabled: false });
    expect('messaging' in settingsFromDto(base)).toBe(false);
  });
});
