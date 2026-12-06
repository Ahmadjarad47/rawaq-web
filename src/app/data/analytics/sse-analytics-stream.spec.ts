import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyState } from '../../domain/analytics/analytics';
import { AnalyticsStream, StreamHandlers, StreamStatus } from '../ports/analytics.tokens';
import { SseAnalyticsStream } from './sse-analytics-stream';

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
