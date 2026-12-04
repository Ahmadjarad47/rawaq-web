import { materialUsage, DEFAULT_BOM } from './bom';
import { EtaRequest, EtaSnapshot, defaultSnapshot, estimateDelivery, suggestAlternatives } from './eta-engine';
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
