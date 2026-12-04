import { describe, expect, it } from 'vitest';
import { Inspection, checklistFor, defectsByItem, qualityKpis, rejectCount, stageAfter, suggestOutcome } from './quality';

const insp = (id: string, orderId: string, date: string, outcome: Inspection['outcome'], failed: string[] = []): Inspection => ({
  id, orderId, date, inspector: 'x', outcome, defectsCount: failed.length,
  results: [{ itemId: 'dim-size', pass: !failed.includes('dim-size') }, { itemId: 'surf-clean', pass: !failed.includes('surf-clean') }],
});
describe('quality domain', () => {
  it('builds checklists per door type', () => {
    expect(checklistFor(['PVC']).some((i) => i.id === 'pvc-seam')).toBe(true);
    expect(checklistFor(['PVC']).some((i) => i.id === 'wpc-core')).toBe(false);
    expect(checklistFor(['PVC', 'WPVC', 'PVC']).length).toBe(checklistFor(['PVC']).length + 2);
  });
  it('suggests outcome and next stage', () => {
    expect(suggestOutcome([{ itemId: 'a', pass: true }])).toBe('pass');
    expect(suggestOutcome([{ itemId: 'a', pass: false }])).toBe('rework');
    expect(stageAfter('pass')).toBe(3);
    expect(stageAfter('rework')).toBe(1);
    expect(stageAfter('reject')).toBe(2);
  });
  it('first-pass yield counts only first inspection per order', () => {
    const list = [insp('1', 'A', '2026-01-01', 'rework', ['dim-size']), insp('2', 'A', '2026-01-02', 'pass'), insp('3', 'B', '2026-01-02', 'pass')];
    const k = qualityKpis(list);
    expect(k.firstPassYield).toBe(50);
    expect(k.reworks).toBe(1);
    expect(k.total).toBe(3);
  });
  it('counts rejects and defects', () => {
    const list = [insp('1', 'A', '2026-01-01', 'reject', ['dim-size', 'surf-clean']), insp('2', 'A', '2026-01-02', 'rework', ['dim-size'])];
    expect(rejectCount(list, 'A')).toBe(1);
    const d = defectsByItem(list);
    expect(d[0].item.id).toBe('dim-size');
    expect(d[0].count).toBe(2);
    expect(d[0].pct).toBe(100);
  });
  it('handles empty history', () => {
    expect(qualityKpis([]).firstPassYield).toBe(0);
    expect(defectsByItem([])).toEqual([]);
  });
});
