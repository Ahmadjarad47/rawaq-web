/**
 * Web analytics — live state, SSE event contract, pure reducers and a seeded traffic simulator.
 *
 * ZERO runtime imports on purpose: the same file runs in the browser (fallback simulator) and in
 * Node (tools/analytics-sse-server.mjs imports it directly with native type stripping), so it must
 * only use erasable TypeScript (no enums, no parameter properties, `import type` only).
 *
 * SSE contract (GET /api/analytics/stream, text/event-stream) — what the .NET API will emit too:
 *   event: snapshot  data: AnalyticsState   (once on connect / reconnect)
 *   event: hit       data: Hit              (every tracked page view, as it happens)
 *   event: pulse     data: Pulse            (every ~2 s: live gauges)
 */

export const SOURCES = ['google', 'instagram', 'direct', 'whatsapp', 'tiktok', 'referral'] as const;
export const DEVICES = ['mobile', 'desktop', 'tablet'] as const;
/** `unknown`: the API does no geo-IP, so a real visit carries no region */
export const REGIONS = ['capital', 'hawalli', 'farwaniya', 'ahmadi', 'jahra', 'mubarak', 'unknown'] as const;
export const PAGES = ['home', 'doors', 'door', 'configurator', 'projects', 'about', 'contact', 'quote'] as const;
export const FUNNEL = ['visit', 'catalog', 'configurator', 'quote', 'order'] as const;

export type Source = (typeof SOURCES)[number];
export type Device = (typeof DEVICES)[number];
export type Region = (typeof REGIONS)[number];
export type PageKey = (typeof PAGES)[number];
export type FunnelStep = (typeof FUNNEL)[number];

/** one tracked page view */
export interface Hit {
  id: string;
  at: number;
  page: PageKey;
  source: Source;
  device: Device;
  region: Region;
  step: FunnelStep;
  /** first hit of a new session */
  newSession: boolean;
}

/** live gauges, pushed every couple of seconds */
export interface Pulse {
  at: number;
  active: number;
  avgSessionSec: number;
  bounceRate: number;
}

export interface LivePoint { t: number; v: number; }

export interface AnalyticsState {
  at: number;
  /** local calendar day the daily counters belong to (YYYY-MM-DD) */
  day: string;
  active: number;
  /** last ACTIVE_HISTORY pulses of `active` (sparkline) */
  activeHistory: number[];
  avgSessionSec: number;
  bounceRate: number;
  views: number;
  sessions: number;
  /** page views per BUCKET_MS, oldest first, LIVE_BUCKETS long */
  live: LivePoint[];
  hourlyViews: number[];
  hourlySessions: number[];
  sources: Record<Source, number>;
  devices: Record<Device, number>;
  regions: Record<Region, number>;
  pages: Record<PageKey, number>;
  funnel: Record<FunnelStep, number>;
  /** newest first */
  feed: Hit[];
}

export type StreamEvent =
  | { type: 'snapshot'; data: AnalyticsState }
  | { type: 'hit'; data: Hit }
  | { type: 'pulse'; data: Pulse };

export const BUCKET_MS = 5_000;
export const LIVE_BUCKETS = 72; // 6 minutes
export const ACTIVE_HISTORY = 40;
export const FEED_MAX = 14;
export const PULSE_MS = 2_000;

// ───────────────────────────── helpers ─────────────────────────────

const zeros = <K extends string>(keys: readonly K[]): Record<K, number> =>
  Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;

export const dayKey = (t: number): string => {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

export const bucketOf = (t: number): number => Math.floor(t / BUCKET_MS) * BUCKET_MS;

export function emptyState(now: number): AnalyticsState {
  const end = bucketOf(now);
  return {
    at: now, day: dayKey(now), active: 0, activeHistory: [], avgSessionSec: 0, bounceRate: 0, views: 0, sessions: 0,
    live: Array.from({ length: LIVE_BUCKETS }, (_, i) => ({ t: end - (LIVE_BUCKETS - 1 - i) * BUCKET_MS, v: 0 })),
    hourlyViews: new Array(24).fill(0), hourlySessions: new Array(24).fill(0),
    sources: zeros(SOURCES), devices: zeros(DEVICES), regions: zeros(REGIONS), pages: zeros(PAGES), funnel: zeros(FUNNEL),
    feed: [],
  };
}

/** a copy whose arrays/records are fresh (cheap: everything is small) — used to publish immutable snapshots */
export function cloneState(s: AnalyticsState): AnalyticsState {
  return {
    ...s, activeHistory: [...s.activeHistory], live: s.live.map((p) => ({ ...p })),
    hourlyViews: [...s.hourlyViews], hourlySessions: [...s.hourlySessions],
    sources: { ...s.sources }, devices: { ...s.devices }, regions: { ...s.regions }, pages: { ...s.pages }, funnel: { ...s.funnel },
    feed: [...s.feed],
  };
}

// ───────────────────────────── reducers (mutate the working state, return it) ─────────────────────────────

/** move the live window so its last bucket is `now`'s bucket; reset daily counters on a new day */
export function rollTo(s: AnalyticsState, now: number): AnalyticsState {
  const day = dayKey(now);
  if (day !== s.day) {
    const fresh = emptyState(now);
    fresh.active = s.active; fresh.activeHistory = s.activeHistory; fresh.avgSessionSec = s.avgSessionSec; fresh.bounceRate = s.bounceRate;
    fresh.live = s.live; // the live window is continuous across midnight
    Object.assign(s, fresh);
  }
  const end = bucketOf(now);
  let last = s.live.length ? s.live[s.live.length - 1].t : end - BUCKET_MS;
  if (end - last > LIVE_BUCKETS * BUCKET_MS) last = end - LIVE_BUCKETS * BUCKET_MS; // long gap: don't loop forever
  while (last < end) {
    last += BUCKET_MS;
    s.live.push({ t: last, v: 0 });
  }
  if (s.live.length > LIVE_BUCKETS) s.live.splice(0, s.live.length - LIVE_BUCKETS);
  s.at = Math.max(s.at, now);
  return s;
}

export function applyHit(s: AnalyticsState, h: Hit): AnalyticsState {
  rollTo(s, h.at);
  if (dayKey(h.at) !== s.day) return s; // a late hit from yesterday: ignore for daily totals
  const b = s.live.find((p) => p.t === bucketOf(h.at));
  if (b) b.v++;
  const hour = new Date(h.at).getHours();
  s.views++; s.hourlyViews[hour]++;
  if (h.newSession) { s.sessions++; s.hourlySessions[hour]++; s.sources[h.source]++; s.devices[h.device]++; s.regions[h.region]++; }
  s.pages[h.page]++;
  s.funnel[h.step]++;
  s.feed.unshift(h);
  if (s.feed.length > FEED_MAX) s.feed.length = FEED_MAX;
  return s;
}

export function applyPulse(s: AnalyticsState, p: Pulse): AnalyticsState {
  rollTo(s, p.at);
  s.active = p.active; s.avgSessionSec = p.avgSessionSec; s.bounceRate = p.bounceRate;
  s.activeHistory.push(p.active);
  if (s.activeHistory.length > ACTIVE_HISTORY) s.activeHistory.splice(0, s.activeHistory.length - ACTIVE_HISTORY);
  return s;
}

export function reduce(s: AnalyticsState | null, e: StreamEvent): AnalyticsState | null {
  if (e.type === 'snapshot') return cloneState(e.data);
  if (!s) return s; // events before the first snapshot are meaningless
  return e.type === 'hit' ? applyHit(s, e.data) : applyPulse(s, e.data);
}

// ───────────────────────────── derived figures ─────────────────────────────

/** % of funnel[step] relative to the first step */
export const funnelRates = (f: Record<FunnelStep, number>): { step: FunnelStep; n: number; pct: number }[] =>
  FUNNEL.map((step) => ({ step, n: f[step], pct: f.visit ? Math.round((f[step] / f.visit) * 1000) / 10 : 0 }));

/** quote requests per 100 sessions */
export const conversionRate = (s: AnalyticsState): number =>
  s.sessions ? Math.round(((s.funnel.quote + s.funnel.order) / s.sessions) * 1000) / 10 : 0;

/** page views over the last `ms` of the live window */
export const viewsInLast = (s: AnalyticsState, ms: number): number => {
  const from = bucketOf(s.at) - ms + BUCKET_MS;
  return s.live.reduce((n, p) => (p.t >= from ? n + p.v : n), 0);
};

export const topEntries = <K extends string>(r: Record<K, number>, n = Infinity): { key: K; n: number }[] =>
  (Object.entries(r) as [K, number][]).map(([key, v]) => ({ key, n: v })).sort((a, b) => b.n - a.n).slice(0, n);

// ───────────────────────────── simulator ─────────────────────────────

/** mulberry32 — tiny deterministic PRNG so tests (and the Node server) are reproducible */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pickW = <K extends string>(r: () => number, w: Record<K, number>): K => {
  const e = Object.entries(w) as [K, number][];
  let x = r() * e.reduce((s, [, v]) => s + v, 0);
  for (const [k, v] of e) if ((x -= v) < 0) return k;
  return e[e.length - 1][0];
};

const SOURCE_W: Record<Source, number> = { google: 34, instagram: 24, direct: 18, whatsapp: 12, tiktok: 8, referral: 4 };
const DEVICE_W: Record<Device, number> = { mobile: 68, desktop: 26, tablet: 6 };
const REGION_W: Record<Region, number> = { hawalli: 24, capital: 22, farwaniya: 18, ahmadi: 16, mubarak: 11, jahra: 9, unknown: 0 };
const STEP_W: Record<FunnelStep, number> = { visit: 50, catalog: 28, configurator: 14, quote: 6, order: 2 };
const STEP_PAGES: Record<FunnelStep, PageKey[]> = {
  visit: ['home', 'home', 'home', 'projects', 'about', 'contact'],
  catalog: ['doors', 'door', 'door'],
  configurator: ['configurator'],
  quote: ['quote'],
  order: ['quote'],
};

/** relative traffic by hour of day (Kuwait browsing peaks in the evening) */
export const HOUR_CURVE = [0.25, 0.15, 0.1, 0.08, 0.08, 0.12, 0.25, 0.45, 0.6, 0.7, 0.75, 0.8, 0.7, 0.65, 0.7, 0.75, 0.85, 0.95, 1, 1, 0.95, 0.85, 0.6, 0.4];

export interface Simulator {
  readonly state: AnalyticsState;
  /** advance to `now` and produce a hit (also applied to `state`) */
  hit(now: number): Hit;
  /** advance to `now` and produce a pulse (also applied to `state`) */
  pulse(now: number): Pulse;
  /** expected hits per second right now (for Poisson scheduling) */
  rate(): number;
  /** ms until the next hit, exponential inter-arrival */
  nextDelay(): number;
}

export function createSimulator(now: number, seed = 47): Simulator {
  const r = rng(seed);
  let n = 0;
  const hourFactor = (t: number) => HOUR_CURVE[new Date(t).getHours()];
  const target = (t: number) => Math.round(18 + 52 * hourFactor(t));

  const makeHit = (t: number): Hit => {
    const step = pickW(r, STEP_W);
    const pages = STEP_PAGES[step];
    return {
      id: `h${t.toString(36)}${(n++).toString(36)}`, at: t,
      page: pages[Math.floor(r() * pages.length)], step,
      source: pickW(r, SOURCE_W), device: pickW(r, DEVICE_W), region: pickW(r, REGION_W),
      newSession: step === 'visit' ? r() < 0.62 : r() < 0.12,
    };
  };

  // seed today's history so the dashboard is not empty at first sight
  const s = emptyState(now);
  const nowHour = new Date(now).getHours();
  const minuteFrac = new Date(now).getMinutes() / 60;
  for (let h = 0; h <= nowHour; h++) {
    const share = h === nowHour ? minuteFrac : 1;
    const views = Math.round((140 + 260 * HOUR_CURVE[h]) * share * (0.85 + r() * 0.3));
    s.hourlyViews[h] = views;
    s.hourlySessions[h] = Math.round(views * (0.34 + r() * 0.06));
  }
  s.views = s.hourlyViews.reduce((a, b) => a + b, 0);
  s.sessions = s.hourlySessions.reduce((a, b) => a + b, 0);
  const spread = <K extends string>(rec: Record<K, number>, w: Record<K, number>, total: number) => {
    const sum = (Object.values(w) as number[]).reduce((a, b) => a + b, 0);
    for (const k of Object.keys(w) as K[]) { if (!w[k]) { rec[k] = 0; continue; } rec[k] = Math.round((total * w[k]) / sum * (0.9 + r() * 0.2)); }
  };
  spread(s.sources, SOURCE_W, s.sessions);
  spread(s.devices, DEVICE_W, s.sessions);
  spread(s.regions, REGION_W, s.sessions);
  spread(s.funnel, STEP_W, s.views);
  for (const step of FUNNEL) {
    const pages = STEP_PAGES[step];
    for (const p of pages) s.pages[p] += Math.round(s.funnel[step] / pages.length);
  }
  for (const p of s.live) p.v = Math.round((target(now) / 30) * (BUCKET_MS / 1000) * (0.5 + r()));
  s.active = target(now);
  s.avgSessionSec = 150 + Math.round(r() * 60);
  s.bounceRate = 34 + Math.round(r() * 80) / 10;
  for (let i = 0; i < ACTIVE_HISTORY; i++) s.activeHistory.push(Math.max(1, s.active + Math.round((r() - 0.5) * 8)));
  for (let i = FEED_MAX - 1; i >= 0; i--) s.feed.push(makeHit(now - i * 4000 - Math.round(r() * 3000)));
  s.feed.reverse();

  return {
    state: s,
    rate: () => Math.max(0.2, s.active / 30),
    nextDelay() { return Math.round((-Math.log(1 - r()) / this.rate()) * 1000); },
    hit(t) { const h = makeHit(t); applyHit(s, h); return h; },
    pulse(t) {
      // mean-reverting random walk around the hour's target, with the odd burst (an Instagram story, a WhatsApp share…)
      const burst = r() < 0.03 ? Math.round(6 + r() * 14) : 0;
      const active = Math.max(1, Math.round(s.active + (target(t) - s.active) * 0.08 + (r() - 0.5) * 5 + burst));
      const p: Pulse = {
        at: t, active,
        avgSessionSec: Math.round(Math.min(320, Math.max(90, s.avgSessionSec + (r() - 0.5) * 6))),
        bounceRate: Math.round(Math.min(60, Math.max(22, s.bounceRate + (r() - 0.5) * 0.8)) * 10) / 10,
      };
      applyPulse(s, p);
      return p;
    },
  };
}
