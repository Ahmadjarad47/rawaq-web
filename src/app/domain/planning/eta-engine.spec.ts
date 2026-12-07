import { materialUsage, DEFAULT_BOM } from './bom';
import { EtaRequest, EtaSnapshot, ProductBom, defaultSnapshot, estimateDelivery, suggestAlternatives } from './eta-engine';
import { DEFAULT_PLANNING, PlanningSettings } from './planning-settings';
import { addWorkDays } from '../shared/dates';

const TODAY = '2026-12-06'; // Sunday
const snap = (o: Partial<EtaSnapshot> = {}): EtaSnapshot =>
  defaultSnapshot(TODAY, {
    stock: { profile_white: 1850, profile_grey: 420, board_wpc: 140, film_walnut: 0, film_oak: 260, film_black: 95, hinges: 980, lock: 310, handle: 400, glass: 48, edge: 3400 },
    minStock: { film_black: 120, handle: 150 },
    ...o,
  });
const req = (o: Partial<EtaRequest> = {}): EtaRequest => ({ type: 'WPVC', family: 'plain', color: 'oak', qty: 1, ...o });

describe('materialUsage', () => {
  it('resolves colour placeholders', () => {
    const u = materialUsage(DEFAULT_BOM, 'PVC', 'plain', 'lightgrey');
    expect(u['profile_grey']).toBe(11);
    expect(u['profile_white']).toBeUndefined();
    expect(Object.keys(u).some((k) => k.startsWith('film_'))).toBe(false);
  });
  it('adds film for walnut and board for WPC', () => {
    const u = materialUsage(DEFAULT_BOM, 'WPVC', 'plain', 'walnut');
    expect(u['board_wpc']).toBe(0.55);
    expect(u['film_walnut']).toBe(5);
  });
  it('scales sheet materials with area but not hardware', () => {
    const big = materialUsage(DEFAULT_BOM, 'WPVC', 'plain', 'oak', { widthCm: 120, heightCm: 240 });
    const def = materialUsage(DEFAULT_BOM, 'WPVC', 'plain', 'oak');
    expect(big['board_wpc']).toBeGreaterThan(def['board_wpc']);
    expect(big['hinges']).toBe(def['hinges']);
  });
  it('glass family and glass panel use glass', () => {
    expect(materialUsage(DEFAULT_BOM, 'WPVC', 'glass', 'white')['glass']).toBe(0.8);
    expect(materialUsage(DEFAULT_BOM, 'WPVC', 'plain', 'white', { glassPanel: true })['glass']).toBe(0.5);
  });
  it('concealed doors have no handle, sliding no hinges', () => {
    expect(materialUsage(DEFAULT_BOM, 'WPVC', 'concealed', 'white')['handle']).toBeUndefined();
    expect(materialUsage(DEFAULT_BOM, 'WPVC', 'sliding', 'white')['hinges']).toBeUndefined();
  });
});

describe('estimateDelivery', () => {
  it('in-stock colour with empty queue is available and fast', () => {
    const r = estimateDelivery(req(), snap());
    expect(r.available).toBe(true);
    expect(r.shortages).toEqual([]);
    expect(r.breakdown.map((b) => b.label)).toEqual(['eta.step.materials', 'eta.step.queue', 'eta.step.production', 'eta.step.quality', 'eta.step.delivery']);
    expect(r.breakdown[0].days).toBe(0);
    expect(r.leadWorkDays).toBe(r.breakdown.reduce((s, b) => s + b.days, 0));
    expect(r.deliveryDate).toBe(addWorkDays(TODAY, r.leadWorkDays));
    expect(r.confidence).toBe('high');
    expect(r.reasons).toContain('eta.reason.inStock');
    expect(r.reasons).toContain('eta.reason.queueLight');
  });
  it('lead time for one door is 0+0+1+1+1 = 3 working days with an empty queue', () => {
    expect(estimateDelivery(req(), snap()).leadWorkDays).toBe(3);
  });
  it('walnut (stock 0) is delayed by the supplier lead time', () => {
    const w = estimateDelivery(req({ color: 'walnut' }), snap());
    const o = estimateDelivery(req({ color: 'oak' }), snap());
    expect(w.available).toBe(false);
    expect(w.shortages).toEqual([{ material: 'film_walnut', missingQty: 5, restockDays: 7 }]);
    expect(w.breakdown[0].days).toBe(7);
    expect(w.leadWorkDays).toBe(o.leadWorkDays + 7);
    expect(w.confidence).toBe('low');
    expect(w.reasons).toContain('eta.reason.shortage');
  });
  it('queue time overlaps with the material wait', () => {
    // queue of 80 doors at bottleneck 10/day = 8 days; walnut restock 7 days → queue adds only 1 extra day
    const r = estimateDelivery(req({ color: 'walnut' }), snap({ openOrdersLoad: 80 }));
    expect(r.breakdown[0].days).toBe(7);
    expect(r.breakdown[1].days).toBe(1);
    const ok = estimateDelivery(req(), snap({ openOrdersLoad: 80 }));
    expect(ok.breakdown[1].days).toBe(8);
    expect(ok.confidence).toBe('medium');
    expect(ok.reasons).toContain('eta.reason.queueBusy');
  });
  it('production days grow with quantity (bottleneck 10 doors/day)', () => {
    const one = estimateDelivery(req({ qty: 1 }), snap());
    const fifty = estimateDelivery(req({ qty: 50 }), snap());
    expect(fifty.breakdown[2].days).toBeGreaterThan(one.breakdown[2].days);
    expect(fifty.breakdown[2].days).toBe(Math.ceil(50 / 10 + (18 + 40 + 30) / 480));
    expect(fifty.breakdown[3].days).toBe(3); // ceil(50/20)
    expect(fifty.breakdown[4].days).toBe(2); // > 30 doors
    expect(fifty.reasons).toContain('eta.reason.bigOrder');
  });
  it('reports partial shortages with exact missing quantity', () => {
    const r = estimateDelivery(req({ color: 'black', qty: 25 }), snap());
    // 25 × 5 m = 125 m needed, 95 on hand
    expect(r.shortages.find((s) => s.material === 'film_black')).toEqual({ material: 'film_black', missingQty: 30, restockDays: 7 });
    expect(r.inStockQty).toBe(19);
  });
  it('flags low stock when the order dips under the reorder level', () => {
    const r = estimateDelivery(req({ color: 'black', qty: 2 }), snap());
    expect(r.available).toBe(true);
    expect(r.reasons).toContain('eta.reason.lowStock');
    expect(r.confidence).toBe('medium');
  });
  it('untracked materials (e.g. white film) never constrain', () => {
    const r = estimateDelivery(req({ color: 'white', qty: 10 }), snap());
    expect(r.available).toBe(true);
  });
  it('hardware shortage delays every colour', () => {
    const r = estimateDelivery(req({ qty: 100 }), snap({ stock: { handle: 55 } }));
    expect(r.available).toBe(false);
    expect(r.shortages[0].material).toBe('handle');
    expect(r.shortages[0].missingQty).toBe(45);
    expect(r.shortages[0].restockDays).toBe(6);
  });
  it('clamps qty to at least 1 and floors decimals', () => {
    expect(estimateDelivery(req({ qty: 0 }), snap()).leadWorkDays).toBe(estimateDelivery(req({ qty: 1 }), snap()).leadWorkDays);
    expect(estimateDelivery(req({ qty: 2.9 }), snap()).leadWorkDays).toBe(estimateDelivery(req({ qty: 2 }), snap()).leadWorkDays);
  });
  it('delivery date skips Friday and Saturday', () => {
    const r = estimateDelivery(req(), snap());
    const d = new Date(r.deliveryDate + 'T00:00:00').getDay();
    expect([5, 6]).not.toContain(d);
  });
  it('glass panel without stock of glass delays', () => {
    const r = estimateDelivery(req({ glassPanel: true, qty: 200 }), snap({ stock: { glass: 10 } }));
    expect(r.shortages[0].material).toBe('glass');
    expect(r.reasons).toContain('eta.reason.glassPanel');
  });
  it('uses the default supplier lead when unknown', () => {
    const r = estimateDelivery(req(), snap({ stock: { handle: 0 }, supplierLeadDays: {}, defaultLeadDays: 9 }));
    expect(r.shortages[0].restockDays).toBe(9);
  });
});

describe('suggestAlternatives', () => {
  const colors = ['white', 'oak', 'walnut', 'black'];
  it('suggests faster in-stock colours for walnut', () => {
    const a = suggestAlternatives(req({ color: 'walnut' }), snap(), { colors });
    expect(a.length).toBeGreaterThan(0);
    expect(a.every((x) => x.kind === 'color')).toBe(true);
    expect(a.map((x) => x.color)).toContain('oak');
    expect(a.map((x) => x.color)).toContain('white');
    expect(a.map((x) => x.color)).not.toContain('walnut');
    expect(a[0].daysSaved).toBe(7);
    expect(a[0].request.color).toBe(a[0].color);
  });
  it('suggests nothing when the requested colour is already fastest', () => {
    expect(suggestAlternatives(req({ color: 'oak' }), snap(), { colors })).toEqual([]);
  });
  it('suggests an equivalent model that is available', () => {
    const models = [
      { id: 'p6', type: 'WPVC' as const, family: 'modern' as const, colors: ['walnut', 'oak'], ar: 'x', en: 'WPC Modern' },
      { id: 'p4', type: 'WPVC' as const, family: 'plain' as const, colors: ['walnut', 'oak'], ar: 'y', en: 'WPC Plain' },
    ];
    const a = suggestAlternatives(req({ color: 'walnut', modelId: 'p4' }), snap(), { models });
    expect(a.length).toBe(1);
    expect(a[0].kind).toBe('model');
    expect(a[0].model?.id).toBe('p6');
    expect(a[0].color).toBe('oak');
  });
  it('suggests a split shipment when part of the order is in stock', () => {
    const a = suggestAlternatives(req({ color: 'black', qty: 25 }), snap(), {});
    const s = a.find((x) => x.kind === 'split');
    expect(s).toBeDefined();
    expect(s?.splitNow).toBe(19);
    expect(s?.splitLater).toBe(6);
    expect(s?.daysSaved).toBeGreaterThanOrEqual(1);
    expect(s?.request.qty).toBe(19);
  });
  it('never returns more than 3 and sorts by days saved', () => {
    const models = ['m1', 'm2', 'm3'].map((id) => ({ id, type: 'WPVC' as const, family: 'plain' as const, colors: ['oak'], ar: id, en: id }));
    const a = suggestAlternatives(req({ color: 'black', qty: 25 }), snap(), { colors: ['white', 'oak', 'lightgrey'], models });
    expect(a.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < a.length; i++) expect(a[i - 1].daysSaved).toBeGreaterThanOrEqual(a[i].daysSaved);
  });
  it('a model or colour that is itself short is not suggested', () => {
    const a = suggestAlternatives(req({ color: 'walnut' }), snap({ stock: { film_walnut: 0, film_black: 0, film_oak: 0 } }), { colors: ['black', 'oak'] });
    expect(a).toEqual([]);
  });
});

// ---------------------------------------------------------------- real factory data

const plan = (o: Partial<PlanningSettings>): PlanningSettings => ({ ...DEFAULT_PLANNING, ...o });
const step = (r: ReturnType<typeof estimateDelivery>, label: string): number => r.breakdown.find((b) => b.label === 'eta.step.' + label)!.days;
const bomFor = (o: Partial<ProductBom> = {}): ProductBom => ({
  refWidth: 90, refHeight: 210, minutes: { cutting: 0, assembly: 0, finishing: 0, packing: 0 },
  lines: [
    { key: 'board_wpc', qty: 0.55, color: null, scalesWithArea: true },
    { key: 'film_oak', qty: 5, color: 'oak', scalesWithArea: true },
    { key: 'film_walnut', qty: 5, color: 'walnut', scalesWithArea: true },
    { key: 'hinges', qty: 3, color: null, scalesWithArea: false },
  ],
  ...o,
});

describe('estimateDelivery with real factory data', () => {
  it('explicit default planning, working days and work minutes give results identical to the plain snapshot', () => {
    const explicit = snap({ planning: DEFAULT_PLANNING, workingDays: [0, 1, 2, 3, 4], workMinutesPerDay: 480, productBoms: {} });
    for (const r of [req(), req({ qty: 25 }), req({ qty: 30 }), req({ qty: 31 }), req({ qty: 120, color: 'walnut' }), req({ color: 'black', qty: 40, widthCm: 120, heightCm: 240, glassPanel: true })]) {
      expect(estimateDelivery(r, explicit)).toEqual(estimateDelivery(r, snap()));
    }
  });

  describe('product BOM materials', () => {
    const withBom = (o: Partial<EtaSnapshot> = {}, bom: ProductBom = bomFor()) => snap({ productBoms: { p1: bom }, ...o });
    it('keeps the colour-specific line of the requested colour only', () => {
      const s = withBom({ stock: { film_walnut: 0, film_oak: 1000, board_wpc: 1000, hinges: 1000 } });
      expect(estimateDelivery(req({ color: 'oak', modelId: 'p1' }), s).available).toBe(true);
      const w = estimateDelivery(req({ color: 'walnut', modelId: 'p1' }), s);
      expect(w.available).toBe(false);
      expect(w.shortages.map((x) => x.material)).toEqual(['film_walnut']);
    });
    it('a line without a colour applies to every colour', () => {
      const s = withBom({ stock: { board_wpc: 0, film_oak: 1000, film_walnut: 1000, hinges: 1000 } });
      expect(estimateDelivery(req({ color: 'oak', modelId: 'p1' }), s).shortages[0].material).toBe('board_wpc');
      expect(estimateDelivery(req({ color: 'walnut', modelId: 'p1' }), s).shortages[0].material).toBe('board_wpc');
    });
    it('uses the BOM instead of the default usage', () => {
      const s = withBom({ stock: { profile_white: 0, edge: 0, lock: 0, handle: 0, board_wpc: 1000, film_oak: 1000, hinges: 1000 } });
      expect(estimateDelivery(req({ color: 'oak', modelId: 'p1' }), s).available).toBe(true);
      expect(estimateDelivery(req({ color: 'oak' }), s).available).toBe(false); // no model: the default BOM needs edge/lock/handle
    });
    it('scales area lines with the size but not fixed lines, and never shrinks below the reference size', () => {
      const s = withBom({ stock: { board_wpc: 140, film_oak: 100000, hinges: 100000 } });
      const at = (w?: number, h?: number) => estimateDelivery(req({ color: 'oak', qty: 400, modelId: 'p1', widthCm: w, heightCm: h }), s).inStockQty;
      expect(at()).toBe(Math.floor(140 / 0.55));
      expect(at(90, 210)).toBe(Math.floor(140 / 0.55));
      expect(at(180, 420)).toBe(Math.floor(140 / 2.2)); // 4x the area
      expect(at(45, 100)).toBe(Math.floor(140 / 0.55));
      const hingesOnly = withBom({ stock: { hinges: 30 } });
      expect(estimateDelivery(req({ color: 'oak', qty: 400, modelId: 'p1', widthCm: 180, heightCm: 420 }), hingesOnly).inStockQty).toBe(10);
    });
    it('keeps the extra glass of a glass panel', () => {
      const s = withBom({ stock: { glass: 10, board_wpc: 1000, film_oak: 1000, hinges: 1000 } });
      expect(estimateDelivery(req({ color: 'oak', modelId: 'p1', glassPanel: true, qty: 100 }), s).shortages.map((x) => x.material)).toEqual(['glass']);
      expect(estimateDelivery(req({ color: 'oak', modelId: 'p1', qty: 100 }), s).available).toBe(true);
    });
    it('a model without a BOM (or with an empty one) falls back to the default usage', () => {
      const plain = estimateDelivery(req({ color: 'walnut' }), snap());
      expect(estimateDelivery(req({ color: 'walnut', modelId: 'unknown' }), withBom())).toEqual(plain);
      expect(estimateDelivery(req({ color: 'walnut', modelId: 'p1' }), withBom({}, bomFor({ lines: [] })))).toEqual(plain);
    });
    it('uses the product own step minutes when positive, else the snapshot minutes', () => {
      const slow = bomFor({ minutes: { cutting: 240, assembly: 240, finishing: 0, packing: 0 } });
      expect(step(estimateDelivery(req({ modelId: 'p1' }), withBom({}, slow)), 'production')).toBe(2); // touch 1 day + 0.1
      expect(step(estimateDelivery(req({ modelId: 'p1' }), withBom({}, bomFor())), 'production')).toBe(1); // zero minutes: snapshot minutes
    });
    it('a UUID material key works like any other key', () => {
      const id = '3f2a7c1e-0000-4000-8000-000000000001';
      const s = withBom({ stock: { [id]: 0, film_oak: 1000, board_wpc: 1000, hinges: 1000 }, supplierLeadDays: { [id]: 4 } }, bomFor({ lines: [{ key: id, qty: 1, color: null, scalesWithArea: false }] }));
      const r = estimateDelivery(req({ modelId: 'p1' }), s);
      expect(r.shortages).toEqual([{ material: id, missingQty: 1, restockDays: 4 }]);
    });
  });

  describe('production rules', () => {
    it('efficiency slows stations, queue and packing', () => {
      const base = estimateDelivery(req({ qty: 50 }), snap());
      const slow = estimateDelivery(req({ qty: 50 }), snap({ planning: plan({ efficiencyPct: 50 }) }));
      expect(step(base, 'production')).toBe(6);
      expect(step(slow, 'production')).toBe(11);
      expect(step(base, 'quality')).toBe(3);
      expect(step(slow, 'quality')).toBe(5);
      expect(step(estimateDelivery(req(), snap({ openOrdersLoad: 40, planning: plan({ efficiencyPct: 50 }) })), 'queue')).toBe(8); // 40 / (10 x 0.5)
    });
    it('rework adds doors to be made', () => {
      const r = estimateDelivery(req({ qty: 50 }), snap({ planning: plan({ reworkPct: 20 }) }));
      expect(step(r, 'production')).toBe(7); // 60 / 10 + 0.18
      expect(step(r, 'quality')).toBe(3);
    });
    it('set-up minutes and waiting hours add to the touch time', () => {
      expect(step(estimateDelivery(req(), snap({ planning: plan({ setupMinutesPerOrder: 480 }) })), 'production')).toBe(2);
      expect(step(estimateDelivery(req(), snap({ planning: plan({ waitHours: 8 }) })), 'production')).toBe(2);
      expect(step(estimateDelivery(req(), snap({ planning: plan({ waitHours: 8 }), workMinutesPerDay: 240 })), 'production')).toBe(3); // 8 h = 2 short days
    });
    it('work minutes per day shorten or lengthen the touch time', () => {
      const m = { cutting: 100, assembly: 100, finishing: 100, packing: 0 };
      expect(step(estimateDelivery(req(), snap({ minutesPerDoor: m })), 'production')).toBe(1); // 300 / 480 + 0.1
      expect(step(estimateDelivery(req(), snap({ minutesPerDoor: m, workMinutesPerDay: 240 })), 'production')).toBe(2); // 300 / 240 + 0.1
    });
    it('delivery days and the big-order rule come from planning', () => {
      const s = snap({ planning: plan({ deliveryDays: 3, bigOrderDoors: 10, bigOrderDeliveryDays: 4 }) });
      expect(step(estimateDelivery(req({ qty: 10 }), s), 'delivery')).toBe(3);
      expect(step(estimateDelivery(req({ qty: 11 }), s), 'delivery')).toBe(4);
      expect(step(estimateDelivery(req({ qty: 30 }), snap()), 'delivery')).toBe(1);
      expect(step(estimateDelivery(req({ qty: 31 }), snap()), 'delivery')).toBe(2);
    });
    it('the minimum lead time tops up the queue step so the breakdown still sums to the lead time', () => {
      const r = estimateDelivery(req(), snap({ planning: plan({ minLeadDays: 10 }) }));
      expect(r.leadWorkDays).toBe(10);
      expect(step(r, 'queue')).toBe(7);
      expect(r.breakdown.reduce((a, b) => a + b.days, 0)).toBe(10);
      const above = estimateDelivery(req(), snap({ planning: plan({ minLeadDays: 2 }) }));
      expect(above.leadWorkDays).toBe(3);
      expect(step(above, 'queue')).toBe(0);
    });
  });

  describe('lead days and working days', () => {
    it('supplier lead time comes from the per-key map, else the planning default', () => {
      const s = snap({ stock: { film_walnut: 0, glass: 0 }, supplierLeadDays: { film_walnut: 2 }, planning: plan({ defaultSupplierLeadDays: 9 }) });
      const r = estimateDelivery(req({ color: 'walnut', family: 'glass', glassPanel: true }), s);
      const by = Object.fromEntries(r.shortages.map((x) => [x.material, x.restockDays]));
      expect(by['film_walnut']).toBe(2);
      expect(by['glass']).toBe(9);
      expect(step(r, 'materials')).toBe(9);
    });
    it('without planning the old defaultLeadDays still applies', () => {
      const r = estimateDelivery(req({ color: 'walnut' }), snap({ supplierLeadDays: {} }));
      expect(r.shortages[0].restockDays).toBe(5);
    });
    it('addWorkDays honours a custom set of working days', () => {
      expect(addWorkDays(TODAY, 7)).toBe('2026-12-15'); // Sun-Thu weeks
      expect(addWorkDays(TODAY, 7, [0, 1, 2, 3, 4, 5, 6])).toBe('2026-12-13');
      expect(addWorkDays(TODAY, 2, [1])).toBe('2026-12-14'); // only Mondays
      expect(addWorkDays(TODAY, 3, [])).toBe(addWorkDays(TODAY, 3)); // an empty set means the default
    });
    it('the delivery date skips the snapshot working days', () => {
      const def = estimateDelivery(req(), snap({ planning: plan({ minLeadDays: 7 }) }));
      const all = estimateDelivery(req(), snap({ planning: plan({ minLeadDays: 7 }), workingDays: [0, 1, 2, 3, 4, 5, 6] }));
      expect(def.deliveryDate).toBe('2026-12-15');
      expect(all.deliveryDate).toBe('2026-12-13');
    });
  });
});
