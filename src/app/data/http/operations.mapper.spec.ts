import { describe, expect, it } from 'vitest';
import {
  checklistItemFromDto, inspectionFromDto, inspectionToBody, jobFieldsChanged, jobFromDto, jobStatusFromApi, jobStatusToApi, jobToCreateBody, jobToUpdateBody,
  orderStateFromDto, planFromDto, queueRowFromDto, qualityQueueRowFromDto, readyRowFromDto, stationFromDto, stationToBody, teamFromDto, teamToBody,
} from './operations.mapper';
import { inspectionRow, jobRow, loadBody, qualityQueueRow, queueBody, stationRow, teamRow } from './operations.testing';

describe('operations mapper', () => {
  it('a station keeps its uuid, sort order and version (the ETag wins); the body leaves the order out for a new one', () => {
    const s = stationFromDto(stationRow(), '9');
    expect(s).toEqual({ id: 's1', name: 'القص', nameEn: 'Cutting', kind: 'cutting', doorsPerDay: 18, active: true, sortOrder: 0, version: '9' });
    expect(stationToBody({ ...s, nameEn: ' ', name: ' القص ' })).toEqual({ name: 'القص', nameEn: null, kind: 'cutting', doorsPerDay: 18, active: true, sortOrder: 0 });
    expect(stationToBody({ id: 'x', name: 'جديد', kind: 'packing', doorsPerDay: 5, active: true })).toEqual({ name: 'جديد', nameEn: null, kind: 'packing', doorsPerDay: 5, active: true });
  });

  it('the plan is the server load grid + queue as they are: capacity, days, per-station days, rows with the order number and customer', () => {
    const p = planFromDto(loadBody(), queueBody());
    expect(p.capacity).toBe(12);
    expect(p.firstWorkDay).toBe('2026-12-07');
    expect(p.days).toEqual(['2026-12-07', '2026-12-08']);
    expect(p.load.map((l) => [l.station.id, l.days.map((d) => [d.planned, d.capacity, d.over, d.pct])])).toEqual([
      ['s1', [[6.5, 18, false, 36], [20, 18, true, 100]]],
      ['s3', [[6.5, 12, false, 54], [0, 12, false, 0]]],
    ]);
    expect(p.queue[1]).toEqual({ orderId: 'o2', orderNo: 'ORD-2026-00002', customerName: 'فهد', doors: 20, dueDate: '2026-12-08', startDate: '2026-12-07', etaDate: '2026-12-09', lateByDays: 1, progress: 0, stage: 0 });
    expect(queueRowFromDto(queueBody().rows[0]).orderNo).toBe('ORD-2026-00001');
  });

  it('the quality queue and checklist rows map to the SPA shapes (the item code is the checklist id)', () => {
    expect(qualityQueueRowFromDto(qualityQueueRow())).toEqual({ orderId: 'o1', orderNo: 'ORD-2026-00001', customerName: 'منى', doors: 3, dueDate: '2026-12-10', rejects: 1 });
    expect(checklistItemFromDto({ code: 'pvc-seam', ar: 'التحام', en: 'Seams', category: 'finish' })).toEqual({ id: 'pvc-seam', ar: 'التحام', en: 'Seams', category: 'finish' });
  });

  it('an inspection maps its results (itemCode -> itemId), stages and order number; a list row without include has no results', () => {
    const i = inspectionFromDto(inspectionRow());
    expect(i).toMatchObject({ id: 'qi1', orderId: 'o1', orderNo: 'ORD-2026-00001', customerName: 'منى', outcome: 'rework', defectsCount: 1, stageBefore: 2, stageAfter: 1, version: '1', notes: 'خدوش' });
    expect(i.results).toEqual([{ itemId: 'dim-size', pass: true }, { itemId: 'surf-clean', pass: false, note: 'يحتاج معالجة' }]);
    expect(inspectionFromDto(inspectionRow({ results: null })).results).toEqual([]);
  });

  it('the inspection body sends item codes, the chosen outcome and notes only on failed items; never the defect count', () => {
    const body = inspectionToBody({
      id: 'client', orderId: 'o1', date: '2026-12-07', inspector: ' أحمد ', outcome: 'rework', defectsCount: 1,
      results: [{ itemId: 'dim-size', pass: true, note: 'ignored' }, { itemId: 'surf-clean', pass: false, note: ' خدش ' }],
    });
    expect(body).toEqual({
      orderId: 'o1', date: '2026-12-07', inspector: 'أحمد', outcome: 'rework', notes: null,
      results: [{ itemCode: 'dim-size', pass: true, note: null }, { itemCode: 'surf-clean', pass: false, note: 'خدش' }],
    });
  });

  it('the order state the server answers maps its kebab status to the SPA key and the version to a string', () => {
    expect(orderStateFromDto({ id: 'o1', stage: 3, status: 'in-progress', version: 12 })).toEqual({ id: 'o1', stage: 3, status: 'in_progress', version: '12' });
  });

  it('teams keep the member names; the body trims them and drops blanks', () => {
    const t = teamFromDto(teamRow());
    expect(t).toEqual({ id: 't1', name: 'فريق التوصيل أ', nameEn: 'Delivery A', kind: 'delivery', members: ['سالم', 'فهد'], active: true, version: '4' });
    expect(teamToBody({ ...t, members: [' سالم ', '', 'بدر'], nameEn: undefined })).toEqual({ name: 'فريق التوصيل أ', nameEn: null, kind: 'delivery', members: ['سالم', 'بدر'], active: true });
  });

  it('job status maps on_the_way <-> on-the-way, every other value unchanged', () => {
    expect(jobStatusToApi('on_the_way')).toBe('on-the-way');
    expect(jobStatusFromApi('on-the-way')).toBe('on_the_way');
    expect((['planned', 'done', 'failed'] as const).map((s) => jobStatusFromApi(jobStatusToApi(s)))).toEqual(['planned', 'done', 'failed']);
  });

  it('a job carries the order number, customer and version; create and update bodies have the documented fields', () => {
    const j = jobFromDto(jobRow({ status: 'on-the-way', notes: 'بوابة' }), '5');
    expect(j).toEqual({ id: 'j1', orderId: 'o1', orderNo: 'ORD-2026-00001', customerName: 'منى', kind: 'delivery', teamId: 't1', date: '2026-12-08', window: 'am', status: 'on_the_way', address: 'فيلا القرين', notes: 'بوابة', version: '5' });
    expect(jobToCreateBody({ ...j, notes: undefined })).toEqual({ orderId: 'o1', teamId: 't1', kind: 'delivery', date: '2026-12-08', window: 'am', address: 'فيلا القرين', notes: null });
    expect(jobToUpdateBody({ ...j, window: 'pm', address: ' فيلا ' })).toEqual({ teamId: 't1', date: '2026-12-08', window: 'pm', address: 'فيلا', notes: 'بوابة' });
  });

  it('jobFieldsChanged ignores the status and the order (a status-only edit must not PUT)', () => {
    const a = jobFromDto(jobRow());
    expect(jobFieldsChanged(a, { ...a, status: 'done' })).toBe(false);
    expect(jobFieldsChanged(a, { ...a, notes: ' ' })).toBe(false);
    expect(jobFieldsChanged(a, { ...a, date: '2026-12-09' })).toBe(true);
    expect(jobFieldsChanged(a, { ...a, teamId: 't2' })).toBe(true);
  });

  it('a ready-to-schedule row keeps the order number, customer, site and kind', () => {
    expect(readyRowFromDto({ orderId: 'o9', orderNo: 'ORD-2026-00009', customerName: 'سارة', site: 'مزرعة', dueDate: '2026-12-20T00:00:00', stage: 4, kind: 'installation' }))
      .toEqual({ orderId: 'o9', orderNo: 'ORD-2026-00009', customerName: 'سارة', site: 'مزرعة', dueDate: '2026-12-20', kind: 'installation' });
  });
});
