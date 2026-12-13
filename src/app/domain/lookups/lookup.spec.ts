import { afterEach, describe, expect, it, beforeEach } from 'vitest';
import { COLOR_IDS, DOOR_COLORS, DOOR_TYPES, FAMILY_IDS, materialOf, shapeOf } from '../catalog/product';
import { CUSTOMER_TYPES } from '../customers/customer';
import { checklistFor } from '../quality/quality';
import { SIZE_LIMITS, accessoriesFor, validateSize } from '../quotes/pricing';
import { CONTACT, SECTORS } from '../site/site-content';
import { LookupItem, applyLookups, applySettings, lookupLabels, makeCode, seedLookups, seedSettings, validateLookup, validateSizes } from './lookup';

describe('master data', () => {
  let items: LookupItem[];
  beforeEach(() => { items = seedLookups(); applyLookups(items); applySettings(seedSettings()[0]); });
  // the registries are module-wide: put the seed back so specs that run later in the same worker see the defaults
  afterEach(() => { applyLookups(seedLookups()); applySettings(seedSettings()[0]); });

  it('seed reproduces the built-in lists', () => {
    expect(DOOR_TYPES).toEqual(['PVC', 'WPVC']);
    expect(FAMILY_IDS.length).toBe(8);
    expect(COLOR_IDS).toContain('walnut');
    expect(CUSTOMER_TYPES).toEqual(['contractor', 'developer', 'showroom', 'individual']);
    expect(SECTORS.map((s) => s.id)).toEqual(['villas', 'hotels', 'clinics', 'offices']);
  });

  it('a new family is drawn with its chosen shape; a new type uses its material', () => {
    applyLookups([...items,
      { id: 'doorFamily:arch', kind: 'doorFamily', code: 'arch', ar: 'قوس', en: 'Arch', active: true, order: 9, shape: 'glass' },
      { id: 'doorType:HDF', kind: 'doorType', code: 'HDF', ar: 'HDF', en: 'HDF', active: true, order: 3, material: 'WPVC' }]);
    expect(FAMILY_IDS).toContain('arch');
    expect(shapeOf('arch')).toBe('glass');
    expect(materialOf('HDF')).toBe('WPVC');
    expect(accessoriesFor('arch').some((a) => a.id === 'glass')).toBe(true);
    expect(accessoriesFor('plain').some((a) => a.id === 'glass')).toBe(false);
  });

  it('inactive items leave the pickers but keep resolving (old data stays readable)', () => {
    applyLookups(items.map((i) => (i.id === 'doorColor:black' ? { ...i, active: false } : i)));
    expect(COLOR_IDS).not.toContain('black');
    expect(DOOR_COLORS.find((c) => c.id === 'black')?.hex).toBe('#24211f');
  });

  it('colours are editable', () => {
    applyLookups(items.map((i) => (i.id === 'doorColor:oak' ? { ...i, hex: '#aa8844', ar: 'سنديان' } : i)));
    expect(DOOR_COLORS.find((c) => c.id === 'oak')?.hex).toBe('#aa8844');
    expect(lookupLabels(items.map((i) => (i.id === 'doorColor:oak' ? { ...i, ar: 'سنديان' } : i))).ar['color.oak']).toBe('سنديان');
  });

  it('checklist follows door types and the active flag', () => {
    const pvc = checklistFor(['PVC']).map((i) => i.id);
    expect(pvc).toContain('pvc-seam'); expect(pvc).not.toContain('wpc-core'); expect(pvc).toContain('dim-size');
    applyLookups(items.map((i) => (i.id === 'checkItem:dim-size' ? { ...i, active: false } : i)));
    expect(checklistFor(['PVC']).map((i) => i.id)).not.toContain('dim-size');
  });

  it('size limits come from settings', () => {
    const s = seedSettings()[0];
    applySettings({ ...s, sizes: { ...s.sizes, maxW: 150 } });
    expect(SIZE_LIMITS.maxW).toBe(150);
    expect(validateSize(140, 210)).toEqual([]);
  });

  it('contact + sectors publish to the site', () => {
    applySettings({ ...seedSettings()[0], contact: { phone: '+965 1', whatsapp: '9651', email: 'a@b.co' } });
    expect(CONTACT.phone).toBe('+965 1');
  });

  it('validation', () => {
    const base: LookupItem = { id: 'doorColor:x', kind: 'doorColor', code: 'x', ar: 'س', en: '', active: true, order: 1, hex: '#123456' };
    expect(validateLookup(base, items)).toEqual([]);
    expect(validateLookup({ ...base, ar: ' ' }, items)).toContain('ar');
    expect(validateLookup({ ...base, hex: 'red' }, items)).toContain('hex');
    expect(validateLookup({ ...base, code: 'white', id: 'doorColor:white2' }, items)).toContain('codeTaken');
    expect(validateLookup({ ...base, code: 'أبيض' }, items)).toContain('code');
    expect(makeCode('Dark Blue', ['dark-blue'])).toBe('dark-blue-2');
    expect(validateSizes({ minW: 100, maxW: 60, minH: 180, maxH: 260 }, [])).toContain('order');
    expect(validateSizes({ minW: 60, maxW: 120, minH: 180, maxH: 260 }, [{ w: 200, h: 200 }])).toContain('preset');
  });
});
