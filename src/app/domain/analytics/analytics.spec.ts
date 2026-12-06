import { describe, expect, it } from 'vitest';
import {
  BUCKET_MS, FEED_MAX, Hit, LIVE_BUCKETS, applyHit, applyPulse, bucketOf, cloneState, conversionRate, createSimulator,
  emptyState, funnelRates, reduce, rollTo, viewsInLast,
} from './analytics';

const T0 = new Date(2026, 11, 6, 18, 30, 0).getTime();
const hit = (at: number, over: Partial<Hit> = {}): Hit => ({
  id: 'h' + at, at, page: 'home', source: 'google', device: 'mobile', region: 'hawalli', step: 'visit', newSession: true, ...over,
});

describe('analytics reducers', () => {
  it('empty state has a full live window ending at the current bucket', () => {
    const s = emptyState(T0);
    expect(s.live).toHaveLength(LIVE_BUCKETS);
    expect(s.live.at(-1)!.t).toBe(bucketOf(T0));
    expect(s.live[1].t - s.live[0].t).toBe(BUCKET_MS);
  });

  it('a hit counts everywhere; only a new session counts sessions + acquisition', () => {
    const s = emptyState(T0);
    applyHit(s, hit(T0));
    applyHit(s, hit(T0 + 1000, { newSession: false, page: 'configurator', step: 'configurator', source: 'tiktok' }));
    expect(s.views).toBe(2);
    expect(s.sessions).toBe(1);
    expect(s.sources.google).toBe(1);
    expect(s.sources.tiktok).toBe(0);
    expect(s.pages.configurator).toBe(1);
    expect(s.funnel).toMatchObject({ visit: 1, configurator: 1 });
    expect(s.hourlyViews[18]).toBe(2);
    expect(s.live.at(-1)!.v).toBe(2);
    expect(s.feed[0].page).toBe('configurator'); // newest first
  });

  it('rolls the live window forward and keeps its length', () => {
    const s = emptyState(T0);
    applyHit(s, hit(T0));
    rollTo(s, T0 + 3 * BUCKET_MS);
    expect(s.live).toHaveLength(LIVE_BUCKETS);
    expect(s.live.at(-1)!.t).toBe(bucketOf(T0 + 3 * BUCKET_MS));
    expect(s.live.at(-4)!.v).toBe(1);
    rollTo(s, T0 + 10 * 60_000); // longer than the window: everything old drops out
    expect(s.live.every((p) => p.v === 0)).toBe(true);
  });

  it('resets daily counters at midnight', () => {
    const s = emptyState(T0);
    applyHit(s, hit(T0));
    const tomorrow = new Date(2026, 11, 7, 0, 0, 5).getTime();
    applyHit(s, hit(tomorrow));
    expect(s.day).toBe('2026-12-07');
    expect(s.views).toBe(1);
    expect(s.hourlyViews[0]).toBe(1);
  });

  it('caps the feed and the active history', () => {
    const s = emptyState(T0);
    for (let i = 0; i < FEED_MAX + 5; i++) applyHit(s, hit(T0 + i));
    expect(s.feed).toHaveLength(FEED_MAX);
    for (let i = 0; i < 100; i++) applyPulse(s, { at: T0 + i, active: i, avgSessionSec: 100, bounceRate: 30 });
    expect(s.activeHistory.length).toBeLessThanOrEqual(40);
    expect(s.active).toBe(99);
  });

  it('reduce: ignores events before a snapshot, and a snapshot is copied (not aliased)', () => {
    expect(reduce(null, { type: 'hit', data: hit(T0) })).toBeNull();
    const snap = emptyState(T0);
    const s = reduce(null, { type: 'snapshot', data: snap })!;
    reduce(s, { type: 'hit', data: hit(T0) });
    expect(s.views).toBe(1);
    expect(snap.views).toBe(0);
  });

  it('cloneState gives fresh arrays/records', () => {
    const s = emptyState(T0);
    const c = cloneState(s);
    c.live[0].v = 9; c.sources.google = 9; c.hourlyViews[0] = 9;
    expect(s.live[0].v).toBe(0); expect(s.sources.google).toBe(0); expect(s.hourlyViews[0]).toBe(0);
  });

  it('derived figures', () => {
    const s = emptyState(T0);
    for (let i = 0; i < 10; i++) applyHit(s, hit(T0 - i * 1000));
    applyHit(s, hit(T0, { step: 'quote', newSession: false }));
    expect(conversionRate(s)).toBe(10);
    expect(funnelRates(s.funnel)[0]).toEqual({ step: 'visit', n: 10, pct: 100 });
    expect(funnelRates(s.funnel)[3].pct).toBe(10);
    expect(viewsInLast(s, 60_000)).toBe(11);
  });
});

describe('simulator', () => {
  it('is deterministic for a seed and seeds a non-empty day', () => {
    const a = createSimulator(T0, 7), b = createSimulator(T0, 7);
    expect(a.state).toEqual(b.state);
    expect(a.state.views).toBeGreaterThan(0);
    expect(a.state.sessions).toBeLessThan(a.state.views);
    expect(a.state.hourlyViews.slice(19).every((v) => v === 0)).toBe(true); // nothing in the future
  });

  it('produces plausible hits and pulses that update its state', () => {
    const sim = createSimulator(T0, 3);
    const before = sim.state.views;
    const h = sim.hit(T0 + 1000);
    expect(sim.state.views).toBe(before + 1);
    expect(sim.state.feed[0]).toEqual(h);
    const p = sim.pulse(T0 + 2000);
    expect(p.active).toBeGreaterThan(0);
    expect(sim.state.active).toBe(p.active);
    expect(sim.nextDelay()).toBeGreaterThanOrEqual(0);
  });
});
