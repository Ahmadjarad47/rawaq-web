import { describe, expect, it } from 'vitest';
import { poLineCount, poNo, poTotal } from '../../domain/purchasing/purchase-order';
import { voucherLineCount, voucherQty } from '../../domain/vouchers/voucher-rules';
import { moveRow, poDetail, poRow, stockRow, voucherDetail, voucherRow } from './inventory.testing';
import {
  moveFromDto, moveToBody, needsPoDetail, needsVoucherDetail, poFromDto, poSummaryFromDto, poToBody, postMoveFromDto, shortagesFromError, stockFromDto,
  stockToCreateBody, stockToUpdateBody, suggestionsFromDto, voucherFromDto, voucherToBody,
} from './inventory.mapper';

describe('inventory mapper: stock', () => {
  it('maps minQty to the SPA min, keeps the material key and the version', () => {
    expect(stockFromDto(stockRow())).toEqual({
      id: 'k1', name: 'بروفايل PVC أبيض', category: 'profile', unit: 'متر', qty: 100, min: 60, cost: 1.4, active: true, supplier: 'الخليج للبلاستيك', materialKey: 'profile_white', version: '3',
    });
    expect(stockFromDto(stockRow({ supplier: null, materialKey: null }))).not.toHaveProperty('supplier');
    // the ETag header wins over the body version
    expect(stockFromDto(stockRow(), '9').version).toBe('9');
  });
  it('the PUT body never carries the quantity; the POST body carries openingQty only when above zero', () => {
    const k = stockFromDto(stockRow());
    const put = stockToUpdateBody(k) as Record<string, unknown>;
    expect(put).not.toHaveProperty('qty');
    expect(put).not.toHaveProperty('openingQty');
    expect(put).toMatchObject({ minQty: 60, supplier: 'الخليج للبلاستيك', materialKey: 'profile_white', active: true });
    expect(stockToCreateBody(k, 40)).toMatchObject({ openingQty: 40, minQty: 60 });
    expect(stockToCreateBody(k, 0)).not.toHaveProperty('openingQty');
    expect(stockToCreateBody({ ...k, supplier: '  ' })).toMatchObject({ supplier: null });
  });
  it('lead days: read as a number (or numeric string), omitted when null, sent as null when unset', () => {
    expect(stockFromDto(stockRow({ leadDays: 12 })).leadDays).toBe(12);
    expect(stockFromDto(stockRow({ leadDays: '7' })).leadDays).toBe(7);
    expect(stockFromDto(stockRow({ leadDays: 0 })).leadDays).toBe(0);
    expect(stockFromDto(stockRow({ leadDays: null }))).not.toHaveProperty('leadDays');
    expect(stockFromDto(stockRow())).not.toHaveProperty('leadDays');
    const k = stockFromDto(stockRow({ leadDays: 9 }));
    expect(stockToUpdateBody(k)).toMatchObject({ leadDays: 9 });
    expect(stockToCreateBody(k, 0)).toMatchObject({ leadDays: 9 });
    expect(stockToUpdateBody({ ...k, leadDays: undefined })).toMatchObject({ leadDays: null });
  });
});

describe('inventory mapper: moves', () => {
  it('maps the ledger row (delta, balance after, source, who)', () => {
    expect(moveFromDto(moveRow())).toMatchObject({
      id: 'm1', itemId: 'k1', kind: 'out', qty: 12, delta: -12, balanceAfter: 88, date: '2026-12-07', ref: 'ISS-0009', source: 'voucher-issue', createdBy: 'owner',
    });
  });
  it('the POST body is the user input only and the answer carries the new balance, version and clamped', () => {
    expect(moveToBody({ itemId: 'k1', kind: 'in', qty: 5, date: '2026-12-07', ref: ' PO-1 ', note: '' })).toEqual({ itemId: 'k1', kind: 'in', qty: 5, date: '2026-12-07', ref: 'PO-1', note: null });
    const r = postMoveFromDto({ move: moveRow(), item: { id: 'k1', qty: 0, level: 'out', version: 7 }, clamped: true });
    expect(r).toMatchObject({ qty: 0, version: '7', clamped: true });
    expect(r.move.id).toBe('m1');
  });
});

describe('inventory mapper: vouchers', () => {
  it('a list row has no lines but the order number and the server totals', () => {
    const v = voucherFromDto(voucherRow());
    expect(v).toMatchObject({ id: 'v1', no: 'ISS-0009', orderId: 'o1', orderNo: 'ORD-2026-00004', status: 'draft', version: '5' });
    expect(v.lines).toEqual([]);
    expect([voucherLineCount(v), voucherQty(v)]).toEqual([2, 52]);
    expect(needsVoucherDetail(v)).toBe(true);
    expect(v).not.toHaveProperty('issuedBy');
  });
  it('the detail keeps the line names/units/costs for the print sheet', () => {
    const v = voucherFromDto(voucherDetail({ status: 'issued', issuedBy: 'مستودع' }), '6');
    expect(v).toMatchObject({ status: 'issued', issuedBy: 'مستودع', note: 'صرف', version: '6' });
    expect(v.lines[1]).toEqual({ itemId: 'k2', qty: 40, itemName: 'بروفايل PVC رمادي', unit: 'متر', cost: 1.55 });
    expect(needsVoucherDetail(v)).toBe(false);
    expect(voucherQty(v)).toBe(52);
  });
  it('the body sends ids and quantities only; issueNow/issuedBy only on request', () => {
    const v = voucherFromDto(voucherDetail());
    expect(voucherToBody(v)).toEqual({ orderId: 'o1', date: '2026-12-07', note: 'صرف', lines: [{ itemId: 'k1', qty: 12 }, { itemId: 'k2', qty: 40 }] });
    expect(voucherToBody({ ...v, orderId: undefined }, { issueNow: true, issuedBy: 'مستودع' })).toMatchObject({ orderId: null, issueNow: true, issuedBy: 'مستودع' });
  });
  it('reads the shortages of a 422 from the problem body, top level or under extensions', () => {
    const s = { itemId: 'k1', itemName: 'بروفايل', need: 200, have: 100, short: 100 };
    expect(shortagesFromError({ code: 'Voucher.Shortage', shortages: [s] })).toEqual([s]);
    expect(shortagesFromError({ extensions: { shortages: [s] } })).toEqual([s]);
    expect(shortagesFromError({})).toEqual([]);
  });
});

describe('inventory mapper: purchase orders', () => {
  it('a list row shows its number and the server total/line count until the lines are read', () => {
    const p = poFromDto(poRow());
    expect(p).toMatchObject({ id: 'po1', no: 'PO-0003', supplier: 'ديكور بلس', date: '2026-12-07', expectedDate: '2026-12-14', status: 'draft', version: '2' });
    expect(poNo(p)).toBe('PO-0003');
    expect([poTotal(p), poLineCount(p)]).toEqual([1160.5, 2]);
    expect(needsPoDetail(p)).toBe(true);
  });
  it('the detail sums its own lines and the header ETag wins', () => {
    const p = poFromDto(poDetail({ notes: 'مستعجل' }), '8');
    expect(p).toMatchObject({ notes: 'مستعجل', version: '8' });
    expect(p.lines[0]).toEqual({ itemId: 'k1', qty: 300, unitCost: 2.9, itemName: 'بروفايل PVC أبيض', unit: 'متر' });
    expect(poTotal(p)).toBeCloseTo(1160, 5);
    expect(needsPoDetail(p)).toBe(false);
    expect(poNo({ id: 'PO-0001' })).toBe('PO-0001'); // mock orders keep their number as the id
  });
  it('the body carries the editable fields only', () => {
    expect(poToBody(poFromDto(poDetail()))).toEqual({
      supplier: 'ديكور بلس', date: '2026-12-07', expectedDate: '2026-12-14', notes: null,
      lines: [{ itemId: 'k1', qty: 300, unitCost: 2.9 }, { itemId: 'k2', qty: 145, unitCost: 2 }],
    });
  });
  it('summary fills missing statuses with zero; suggestions keep supplier, reason and total', () => {
    expect(poSummaryFromDto({ openCount: 2, openValue: 90, byStatus: { draft: 1, sent: 1 } })).toEqual({ openCount: 2, openValue: 90, byStatus: { draft: 1, sent: 1, received: 0, cancelled: 0 } });
    const s = suggestionsFromDto([{ supplier: '', total: 10, lines: [{ itemId: 'k4', itemName: 'فيلم', unit: 'متر', qty: 300, unitCost: 2.9, reason: 'bom' }] }]);
    expect(s[0]).toMatchObject({ supplier: '', total: 10 });
    expect(s[0].lines[0].reason).toBe('bom');
  });
});
