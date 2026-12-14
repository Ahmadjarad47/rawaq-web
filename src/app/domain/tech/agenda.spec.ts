import { describe, expect, it } from 'vitest';
import { Agenda, AgendaItem, agendaSections, agendaWithPending, pendingFor } from './tech';

const item = (id: string, over: Partial<AgendaItem> = {}): AgendaItem => ({
  type: 'job', id, kind: 'delivery', status: 'planned', date: '2026-12-14', window: 'am', teamId: 't', teamName: 'ف', orderId: 'o' + id, orderNo: 'ORD-' + id,
  customerName: 'خالد', address: 'الجابرية', version: '1', ...over,
});
const agenda = (o: Partial<Agenda> = {}): Agenda => ({ date: '2026-12-14', from: '2026-12-07', to: '2026-12-28', today: [], upcoming: [], recent: [], ...o });

describe('agenda (spec 17 R3)', () => {
  it('always shows today and only the other sections that have items', () => {
    expect(agendaSections(agenda()).map((s) => s.key)).toEqual(['today']);
    const full = agenda({ today: [item('1')], upcoming: [item('2')], recent: [item('3')] });
    expect(agendaSections(full).map((s) => s.key)).toEqual(['today', 'upcoming', 'recent']);
    expect(agendaSections(agenda({ recent: [item('3')] })).map((s) => s.key)).toEqual(['today', 'recent']);
  });

  it('lays the queued status moves and visit completions over the items', () => {
    const a = agenda({ today: [item('1'), item('v', { type: 'visit', kind: 'service', status: 'scheduled' })], upcoming: [item('2')] });
    const out = agendaWithPending(a, [
      { kind: 'job-status', target: 'job:1', state: 'pending', payload: { jobId: '1', status: 'on-the-way' } },
      { kind: 'visit-done', target: 'visit:v', state: 'pending', payload: { visitId: 'v', resolutionNote: 'تم', chargeAmount: null } },
      { kind: 'job-status', target: 'job:2', state: 'conflict', payload: { jobId: '2', status: 'done' } },
    ]);
    expect(out.today.map((i) => i.status)).toEqual(['on-the-way', 'done']);
    expect(out.upcoming[0].status).toBe('planned');
    expect(a.today[0].status).toBe('planned');
  });

  it('counts the queued writes of one record', () => {
    const q = [{ kind: 'job-note', target: 'job:1', state: 'pending', payload: {} }, { kind: 'photo', target: 'job:1', state: 'pending', payload: {} }, { kind: 'photo', target: 'job:2', state: 'pending', payload: {} }];
    expect(pendingFor(q, 'job:1')).toBe(2);
    expect(pendingFor(q, 'visit:1')).toBe(0);
  });
});
