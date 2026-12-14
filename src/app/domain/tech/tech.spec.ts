import { describe, expect, it } from 'vitest';
import { TechJob, TechVisit, allowedFrom, mapUrlOf, needsSignature, noteValid, overlayJob, overlayVisit, patchAgenda, resolutionValid, statusTone, telUrl } from './tech';

const job: TechJob = {
  id: 'j1', orderId: 'o1', orderNo: 'ORD-1', kind: 'installation', status: 'planned', date: '2026-12-14', window: 'am', address: 'الجابرية قطعة 1', version: '5',
  team: { id: 't', name: 'ف', members: [] }, customer: { name: 'خالد', phone: '99887766' }, doors: [], doorCount: 2, photos: 1, signatureRequired: true, signature: null,
  allowedStatuses: ['on-the-way', 'done', 'failed'], fieldNotes: [{ id: 'n0', text: 'قديم', authorName: 'م', createdAt: '2026-12-13T08:00:00Z', mine: false }],
};

describe('tech domain', () => {
  it('follows the job status graph of part 08', () => {
    expect(allowedFrom('planned')).toEqual(['on-the-way', 'done', 'failed']);
    expect(allowedFrom('on-the-way')).toEqual(['planned', 'done', 'failed']);
    expect(allowedFrom('failed')).toEqual(['planned']);
    expect(allowedFrom('done')).toEqual([]);
  });

  it('lays the queued writes over the job: status, notes first, signature, photos', () => {
    const out = overlayJob(job, [
      { id: 'k1', kind: 'job-status', state: 'pending', payload: { jobId: 'j1', status: 'on-the-way' } },
      { id: 'k2', kind: 'job-note', state: 'pending', payload: { ownerId: 'j1', text: ' وصلنا ', authorName: 'بدر' } },
      { id: 'k3', kind: 'signature', state: 'pending', payload: { ownerType: 'job', ownerId: 'j1', signerName: 'خالد', png: 'data:' } },
      { id: 'k4', kind: 'photo', state: 'pending', payload: {} },
    ], '2026-12-14T09:00:00Z');
    expect(out.status).toBe('on-the-way');
    expect(out.allowedStatuses).toEqual(['planned', 'done', 'failed']);
    expect(out.fieldNotes.map((n) => n.id)).toEqual(['k2', 'n0']);
    expect(out.fieldNotes[0]).toMatchObject({ text: 'وصلنا', mine: true });
    expect(out.signature?.name).toBe('خالد');
    expect(out.photos).toBe(2);
  });

  it('does not lay a status that is in conflict', () => {
    expect(overlayJob(job, [{ id: 'k1', kind: 'job-status', state: 'conflict', payload: { jobId: 'j1', status: 'done' } }]).status).toBe('planned');
  });

  it('a visit queued as done shows done with its resolution', () => {
    const visit = { id: 'v', status: 'scheduled', canComplete: true, photos: 0, signature: null, fieldNotes: [] } as unknown as TechVisit;
    const out = overlayVisit(visit, [{ id: 'k', kind: 'visit-done', state: 'pending', payload: { visitId: 'v', resolutionNote: 'تم', chargeAmount: 5 } }]);
    expect(out).toMatchObject({ status: 'done', canComplete: false, resolutionNote: 'تم', chargeAmount: 5 });
  });

  it('asks for the signature before done only when required, missing and not queued', () => {
    expect(needsSignature(job, false)).toBe(true);
    expect(needsSignature(job, true)).toBe(false);
    expect(needsSignature({ ...job, signatureRequired: false }, false)).toBe(false);
  });

  it('checks a note and a resolution, builds the links and the tones', () => {
    expect(noteValid('  ')).toBe(false);
    expect(noteValid('x'.repeat(501))).toBe(false);
    expect(resolutionValid('ok')).toBe(false);
    expect(resolutionValid('تم الإصلاح')).toBe(true);
    expect(telUrl('+965 9988-7766')).toBe('tel:+96599887766');
    expect(telUrl('')).toBeNull();
    expect(mapUrlOf('السالمية، شارع 1')).toBe('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('السالمية، شارع 1'));
    expect(mapUrlOf('x', 'https://given')).toBe('https://given');
    expect(statusTone('on-the-way')).toBe('info');
    expect(statusTone('scheduled')).toBe('warn');
  });

  it('patches one item of the agenda wherever it sits', () => {
    const item = { id: 'j1', status: 'planned' } as never;
    const a = patchAgenda({ date: 'd', from: 'f', to: 't', today: [], upcoming: [item], recent: [] }, 'j1', { status: 'done' });
    expect(a.upcoming[0]).toMatchObject({ status: 'done' });
  });
});
