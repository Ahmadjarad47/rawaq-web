import { describe, expect, it } from 'vitest';
import { MemoryKv, Outbox, OutboxEntry, ReplayError, isTransient } from './outbox';

const fail = (status: number, code?: string, message?: string): ReplayError => ({ status, code, message });

async function queue(): Promise<Outbox> {
  const box = new Outbox(new MemoryKv());
  await box.add({ id: 'k1', kind: 'job-status', target: 'job:a', version: '10', payload: { jobId: 'a', status: 'on-the-way' } });
  await box.add({ id: 'k2', kind: 'job-status', target: 'job:a', version: '10', payload: { jobId: 'a', status: 'done' } });
  await box.add({ id: 'k3', kind: 'job-note', target: 'job:b', payload: { jobId: 'b', text: 'وصلنا' } });
  return box;
}

describe('tech outbox', () => {
  it('keeps the order it was given', async () => {
    const box = await queue();
    expect((await box.list()).map((e) => e.id)).toEqual(['k1', 'k2', 'k3']);
    expect((await box.list()).map((e) => e.seq)).toEqual([1, 2, 3]);
  });

  it('replays in order, removes what succeeded and carries the new version to the next move of the same job', async () => {
    const box = await queue();
    const seen: { id: string; version?: string | null }[] = [];
    const summary = await box.replay(async (e) => {
      seen.push({ id: e.id, version: e.version });
      return e.kind === 'job-status' ? { version: String(Number(e.version) + 1) } : undefined;
    });
    expect(summary).toEqual({ sent: 3, conflicts: 0, rejected: 0, stopped: false });
    expect(seen).toEqual([{ id: 'k1', version: '10' }, { id: 'k2', version: '11' }, { id: 'k3', version: null }]);
    expect(await box.list()).toEqual([]);
  });

  it('stops on a network failure and keeps everything for the next run', async () => {
    const box = await queue();
    const summary = await box.replay(async (e) => { if (e.id === 'k2') throw fail(0); return { version: '11' }; });
    expect(summary.stopped).toBe(true);
    expect(summary.sent).toBe(1);
    const left = await box.list();
    expect(left.map((e) => e.id)).toEqual(['k2', 'k3']);
    expect(left[0].state).toBe('pending');
    expect(left[0].tries).toBe(1);
    expect(left[0].version).toBe('11');
  });

  it('treats a server fault, a timeout and a rate limit as transient', () => {
    expect([0, 401, 408, 429, 500, 503].every(isTransient)).toBe(true);
    expect([400, 403, 404, 409, 412, 422].some(isTransient)).toBe(false);
  });

  it('marks a 412 as a conflict, holds the later entries of that job and goes on with the others', async () => {
    const box = await queue();
    const sent: string[] = [];
    const summary = await box.replay(async (e) => { if (e.id === 'k1') throw fail(412, 'Concurrency.Stale', 'تغيّرت'); sent.push(e.id); });
    expect(summary).toEqual({ sent: 1, conflicts: 1, rejected: 0, stopped: false });
    expect(sent).toEqual(['k3']);
    const [k1, k2] = await box.list();
    expect(k1.state).toBe('conflict');
    expect(k1.error).toBe('تغيّرت');
    expect(k2.state).toBe('pending');
  });

  it('marks another 4xx as rejected with the server code', async () => {
    const box = await queue();
    await box.replay(async (e) => { if (e.id === 'k1') throw fail(409, 'Job.SignatureRequired', 'التوقيع مطلوب'); });
    const k1 = (await box.get('k1')) as OutboxEntry;
    expect(k1.state).toBe('rejected');
    expect(k1.code).toBe('Job.SignatureRequired');
  });

  it('retries a conflict with the fresh version', async () => {
    const box = await queue();
    await box.replay(async (e) => { if (e.id === 'k1') throw fail(412); });
    await box.retry('k1', '42');
    const seen: (string | null | undefined)[] = [];
    await box.replay(async (e) => { seen.push(e.version); return e.kind === 'job-status' ? { version: '43' } : undefined; });
    expect(seen).toEqual(['42', '43']);
    expect(await box.list()).toEqual([]);
  });

  it('re-points the later entries of a survey made offline at its server id', async () => {
    const box = new Outbox(new MemoryKv());
    await box.add({ id: 'c', kind: 'survey-create', target: 'survey:client-1', payload: { draft: { clientId: 'client-1' } } });
    await box.add({ id: 's', kind: 'survey-submit', target: 'survey:client-1', payload: { surveyId: null } });
    expect((await box.pendingCreate('client-1'))?.id).toBe('c');
    const seen: OutboxEntry[] = [];
    await box.replay(async (e) => { seen.push(e); return e.kind === 'survey-create' ? { serverId: 'srv-9', version: '7' } : { version: '8' }; });
    expect(seen[1].target).toBe('survey:srv-9');
    expect((seen[1].payload as { surveyId: string }).surveyId).toBe('srv-9');
    expect(seen[1].version).toBe('7');
  });

  it('a discarded entry is gone', async () => {
    const box = await queue();
    await box.remove('k2');
    expect((await box.list()).map((e) => e.id)).toEqual(['k1', 'k3']);
  });

  it('never writes back an entry that sign-out cleared while it was in flight', async () => {
    const box = await queue();
    // the request fails while the queue is cleared under it (sign-out): the next user must not inherit it
    const summary = await box.replay(async (e) => { if (e.id === 'k1') { for (const x of await box.list()) await box.remove(x.id); throw fail(0); } });
    expect(summary.stopped).toBe(false);
    expect(await box.list()).toEqual([]);
  });
});
