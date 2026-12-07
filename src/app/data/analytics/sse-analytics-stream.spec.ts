import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyState } from '../../domain/analytics/analytics';
import { AnalyticsStream, StreamHandlers, StreamStatus } from '../ports/analytics.tokens';
import { SseAnalyticsStream, backoffMs } from './sse-analytics-stream';

/** minimal EventSource double */
class FakeES {
  static last: FakeES;
  readyState = 0;
  onerror: (() => void) | null = null;
  closed = false;
  private readonly ls = new Map<string, ((m: { data: string }) => void)[]>();
  constructor(readonly url: string) { FakeES.last = this; }
  addEventListener(t: string, fn: (m: { data: string }) => void) { this.ls.set(t, [...(this.ls.get(t) ?? []), fn]); }
  emit(t: string, data: unknown) { this.readyState = 1; for (const fn of this.ls.get(t) ?? []) fn({ data: JSON.stringify(data) }); }
  fail(closed = false) { this.readyState = closed ? 2 : 0; this.onerror?.(); }
  close() { this.closed = true; this.readyState = 2; }
}

const handlers = () => {
  const statuses: StreamStatus[] = [];
  const events: string[] = [];
  const h: StreamHandlers = { status: (s) => statuses.push(s), event: (e) => events.push(e.type) };
  return { h, statuses, events };
};

describe('SseAnalyticsStream', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('EventSource', FakeES); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  const make = (fallback: AnalyticsStream | null) => new SseAnalyticsStream('/api/x', fallback, (u) => new FakeES(u) as unknown as EventSource);

  it('goes live on the first snapshot and forwards events', () => {
    const { h, statuses, events } = handlers();
    make(null).connect(h);
    FakeES.last.emit('snapshot', emptyState(Date.now()));
    FakeES.last.emit('hit', { id: 'x' });
    FakeES.last.emit('pulse', { active: 3 });
    expect(statuses).toEqual(['connecting', 'live']);
    expect(events).toEqual(['snapshot', 'hit', 'pulse']);
  });

  it('falls back to the simulator when the endpoint never answers', () => {
    const fb = { connect: vi.fn(() => () => {}) };
    const { h } = handlers();
    make(fb).connect(h);
    FakeES.last.fail();
    expect(FakeES.last.closed).toBe(true);
    expect(fb.connect).toHaveBeenCalledTimes(1);
  });

  it('falls back after the first-snapshot timeout too', () => {
    const fb = { connect: vi.fn(() => () => {}) };
    make(fb).connect(handlers().h);
    vi.advanceTimersByTime(4_100);
    expect(fb.connect).toHaveBeenCalledTimes(1);
  });

  it('after being live, a drop means reconnecting (no fallback) and a closed stream is reopened', () => {
    const fb = { connect: vi.fn(() => () => {}) };
    const { h, statuses } = handlers();
    make(fb).connect(h);
    const first = FakeES.last;
    first.emit('snapshot', emptyState(Date.now()));
    first.fail(true);
    expect(statuses.at(-1)).toBe('reconnecting');
    vi.advanceTimersByTime(5_100);
    expect(FakeES.last).not.toBe(first);
    FakeES.last.emit('snapshot', emptyState(Date.now()));
    expect(statuses.at(-1)).toBe('live');
    expect(fb.connect).not.toHaveBeenCalled();
  });

  it('a silent (half-open) live stream is detected by the watchdog and reopened', () => {
    const { h, statuses } = handlers();
    make(null).connect(h);
    const first = FakeES.last;
    first.emit('snapshot', emptyState(Date.now()));
    vi.advanceTimersByTime(12_100); // no pulses, no error event
    expect(first.closed).toBe(true);
    expect(FakeES.last).not.toBe(first);
    expect(statuses).toContain('reconnecting');
    first.emit('hit', { id: 'late' }); // frames from the abandoned source are ignored
    FakeES.last.emit('snapshot', emptyState(Date.now()));
    expect(statuses.at(-1)).toBe('live');
  });

  it('disconnect closes the source and stops the fallback', () => {
    const stopFb = vi.fn();
    const fb = { connect: vi.fn(() => stopFb) };
    const stop = make(fb).connect(handlers().h);
    FakeES.last.fail();
    stop();
    expect(stopFb).toHaveBeenCalled();
  });
});

describe('SseAnalyticsStream with single-use tickets', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('EventSource', FakeES); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  const flush = () => vi.advanceTimersByTimeAsync(0);
  let n = 0;
  const tickets = () => vi.fn(async () => `t${++n}`);
  const make = (ticket: () => Promise<string>, fallback: AnalyticsStream | null = null) =>
    new SseAnalyticsStream('/api/v1/analytics/stream', fallback, (u) => new FakeES(u) as unknown as EventSource, ticket);

  it('fetches a ticket before the first open and connects with it in the query', async () => {
    n = 0;
    const t = tickets();
    make(t).connect(handlers().h);
    expect(t).toHaveBeenCalledTimes(1);
    await flush();
    expect(FakeES.last.url).toBe('/api/v1/analytics/stream?ticket=t1');
  });

  it('every reconnect (closed stream, watchdog) uses a FRESH ticket, never the consumed one', async () => {
    n = 0;
    const t = tickets();
    const { h } = handlers();
    make(t).connect(h);
    await flush();
    const first = FakeES.last;
    first.emit('snapshot', emptyState(Date.now()));
    first.fail(true); // the browser gave up (e.g. 401 on a used ticket)
    vi.advanceTimersByTime(5_100);
    await flush();
    expect(t).toHaveBeenCalledTimes(2);
    expect(FakeES.last.url).toBe('/api/v1/analytics/stream?ticket=t2');
    FakeES.last.emit('snapshot', emptyState(Date.now()));
    await vi.advanceTimersByTimeAsync(12_100); // silent: the watchdog reopens
    expect(t).toHaveBeenCalledTimes(3);
    expect(FakeES.last.url).toBe('/api/v1/analytics/stream?ticket=t3');
  });

  it('a drop while the browser would retry on its own (not CLOSED) cancels that retry and reopens with a new ticket', async () => {
    n = 0;
    const t = tickets();
    const { h, statuses } = handlers();
    make(t).connect(h);
    await flush();
    const first = FakeES.last;
    first.emit('snapshot', emptyState(Date.now()));
    first.fail(false);
    expect(first.closed).toBe(true);
    expect(statuses.at(-1)).toBe('reconnecting');
    vi.advanceTimersByTime(5_100);
    await flush();
    expect(FakeES.last).not.toBe(first);
    expect(FakeES.last.url).toContain('ticket=t2');
  });

  it('a ticket request that fails before the first snapshot hands over to the simulator', async () => {
    const fb = { connect: vi.fn(() => () => {}) };
    make(() => Promise.reject(new Error('401')), fb).connect(handlers().h);
    await flush();
    expect(fb.connect).toHaveBeenCalledTimes(1);
  });

  it('a ticket request that fails after being live retries later (status reconnecting, no fallback)', async () => {
    n = 0;
    let fail = false;
    const t = vi.fn(async () => { if (fail) throw new Error('down'); return `t${++n}`; });
    const fb = { connect: vi.fn(() => () => {}) };
    const { h, statuses } = handlers();
    make(t, fb).connect(h);
    await flush();
    FakeES.last.emit('snapshot', emptyState(Date.now()));
    fail = true;
    FakeES.last.fail(true);
    await vi.advanceTimersByTimeAsync(5_100); // reopen -> ticket rejected
    expect(statuses.at(-1)).toBe('reconnecting');
    fail = false;
    await vi.advanceTimersByTimeAsync(5_100);
    expect(FakeES.last.url).toContain('ticket=t2');
    expect(fb.connect).not.toHaveBeenCalled();
  });

  it('without a fallback a failing ticket shows offline and retries with growing delays, then recovers', async () => {
    n = 0;
    let fail = true;
    const t = vi.fn(async () => { if (fail) throw new Error('down'); return `t${++n}`; });
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // jitter factor 1.0
    const { h, statuses } = handlers();
    make(t, null).connect(h);
    await flush();
    expect(statuses.at(-1)).toBe('offline');
    expect(t).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000); // 1st retry after 1 s
    expect(t).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1_900); // next delay is 2 s: not yet
    expect(t).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(200);
    expect(t).toHaveBeenCalledTimes(3);
    fail = false;
    await vi.advanceTimersByTimeAsync(4_100);
    expect(FakeES.last.url).toContain('ticket=t1');
    FakeES.last.emit('snapshot', emptyState(Date.now()));
    expect(statuses.at(-1)).toBe('live');
    vi.restoreAllMocks();
  });

  it('stopping while the ticket is in flight never opens a source', async () => {
    let resolve!: (v: string) => void;
    const t = () => new Promise<string>((r) => { resolve = r; });
    const before = FakeES.last;
    const stop = make(t).connect(handlers().h);
    stop();
    resolve('late');
    await flush();
    expect(FakeES.last).toBe(before);
  });
});

describe('backoffMs', () => {
  it('doubles from 1 s, caps at 30 s and applies +-20% jitter', () => {
    const mid = () => 0.5;
    expect([0, 1, 2, 3, 4].map((a) => backoffMs(a, mid))).toEqual([1_000, 2_000, 4_000, 8_000, 16_000]);
    expect(backoffMs(5, mid)).toBe(30_000);
    expect(backoffMs(20, () => 1)).toBe(30_000);
    expect(backoffMs(0, () => 0)).toBeCloseTo(800);
    expect(backoffMs(0, () => 1)).toBeCloseTo(1_200);
  });
});
