import { isPlatformBrowser } from '@angular/common';
import { DestroyRef, Injectable, InjectionToken, PLATFORM_ID, effect, inject, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { DATA_MODE } from '../data/data.config';
import { API_BASE_URL, ApiClient } from '../data/http/api-client';
import type { LiveNotificationFrame } from '../domain/messaging/messaging';
import { AuthService } from './auth/auth.service';

/** one `change` frame of GET /events/stream (spec 00 section 4.5) */
export interface LiveChange { eventId?: string; topic: string; id: string; action: 'created' | 'updated' | 'deleted'; version?: number; at?: string }
/** one `activity` frame: the new activity row's id (the row itself is fetched) */
export interface LiveActivity { eventId?: string; id: string; data?: unknown }

/** What the app does with the stream; provided by the admin route (features know the facades, core does not). Handlers get the events of one debounce window. */
export interface LiveHandlers {
  topics: Record<string, (events: LiveChange[]) => Promise<void> | void>;
  activity: (events: LiveActivity[]) => Promise<void> | void;
  /** part 18: `notification` frames (already filtered by the server per user / permission) */
  notification?: (events: LiveNotificationFrame[]) => Promise<void> | void;
  /** the server lost our place in the stream (too old / malformed id): re-read everything that is loaded */
  reset: () => Promise<void> | void;
}
export const LIVE_HANDLERS = new InjectionToken<LiveHandlers>('LIVE_HANDLERS');

/** the subset of EventSource this service uses (tests substitute a fake) */
export interface LiveSource {
  addEventListener(type: string, fn: (e: MessageEvent) => void): void;
  onerror: ((e: Event) => void) | null;
  onopen: ((e: Event) => void) | null;
  close(): void;
}
export const LIVE_SOURCE_FACTORY = new InjectionToken<(url: string) => LiveSource>('LIVE_SOURCE_FACTORY', {
  providedIn: 'root',
  factory: () => (url: string) => new EventSource(url) as LiveSource,
});
export interface LiveTiming { debounceMs: number; minBackoffMs: number; maxBackoffMs: number }
export const LIVE_TIMING = new InjectionToken<LiveTiming>('LIVE_TIMING', {
  providedIn: 'root',
  factory: () => ({ debounceMs: 300, minBackoffMs: 1000, maxBackoffMs: 30000 }),
});

const TYPES = ['change', 'activity', 'notification', 'session-revoked', 'reset', 'ping'] as const;
type FrameType = (typeof TYPES)[number];
const HTTP = DATA_MODE === 'http';

/**
 * Real-time change propagation: opens the SSE stream while an admin is signed in (http builds, browser only) and turns frames into facade refreshes.
 * Tickets are single use, so EventSource's own reconnect would get 401: on every error/close the source is closed and a NEW one is opened with a
 * fresh ticket and the last event id seen (backoff 1s -> 30s). Frames of one topic inside a debounce window collapse into one handler call.
 */
/** provided by the admin route (next to LIVE_HANDLERS and the Toast), started by the admin shell */
@Injectable()
export class LiveEvents {
  private readonly auth = inject(AuthService);
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly base = inject(API_BASE_URL).replace(/\/$/, '');
  private readonly factory = inject(LIVE_SOURCE_FACTORY);
  private readonly timing = inject(LIVE_TIMING);
  private readonly handlers = inject(LIVE_HANDLERS, { optional: true });
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  private running = false;
  private source: LiveSource | null = null;
  private lastEventId = '';
  private backoff = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private epoch = 0;
  private readonly queues = new Map<string, { timer: ReturnType<typeof setTimeout>; events: unknown[] }>();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
    // follow the session: start after sign-in, stop after sign-out (idempotent, so a /auth/me reload does not reconnect)
    effect(() => {
      const signedIn = this.auth.isLoggedIn() && !this.auth.mustChangePassword();
      untracked(() => (signedIn ? this.start() : this.stop()));
    });
  }

  get active(): boolean { return this.running; }

  start(): void {
    if (!HTTP || !this.browser || this.running || !this.handlers) return;
    this.running = true;
    this.backoff = 0;
    void this.connect();
  }

  stop(): void {
    this.running = false;
    this.epoch++;
    clearTimeout(this.retryTimer);
    this.closeSource();
    this.queues.forEach((q) => clearTimeout(q.timer));
    this.queues.clear();
    this.lastEventId = '';
  }

  private closeSource(): void {
    const s = this.source;
    this.source = null;
    if (s) { s.onerror = null; s.onopen = null; s.close(); }
  }

  private async connect(): Promise<void> {
    const epoch = this.epoch;
    let ticket: string;
    try {
      ticket = (await this.api.post<{ ticket: string }>('/events/ticket', { scope: 'events' })).ticket;
    } catch {
      if (epoch === this.epoch && this.running) this.scheduleReconnect();
      return;
    }
    if (epoch !== this.epoch || !this.running) return;
    const qs = `ticket=${encodeURIComponent(ticket)}` + (this.lastEventId ? `&lastEventId=${encodeURIComponent(this.lastEventId)}` : '');
    const es = this.factory(`${this.base}/events/stream?${qs}`);
    this.source = es;
    es.onopen = () => { this.backoff = 0; };
    es.onerror = () => {
      // EventSource would retry with the SAME (spent) ticket: drop it and start over with a fresh one
      this.closeSource();
      if (this.running && epoch === this.epoch) this.scheduleReconnect();
    };
    for (const t of TYPES) es.addEventListener(t, (e) => this.onFrame(t, e));
  }

  private scheduleReconnect(): void {
    const { minBackoffMs, maxBackoffMs } = this.timing;
    this.backoff = this.backoff ? Math.min(this.backoff * 2, maxBackoffMs) : minBackoffMs;
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => { if (this.running) void this.connect(); }, this.backoff);
  }

  private onFrame(type: FrameType, e: MessageEvent): void {
    if (e.lastEventId) this.lastEventId = e.lastEventId;
    let data: Record<string, unknown> = {};
    try { data = e.data ? (JSON.parse(e.data as string) as Record<string, unknown>) : {}; } catch { return; } // malformed frame: ignore
    switch (type) {
      case 'change': {
        const topic = String(data['topic']);
        this.enqueue('t:' + topic, data as unknown as LiveChange, (ev) => this.handlers?.topics[topic]?.(ev as LiveChange[]));
        break;
      }
      case 'activity':
        this.enqueue('activity', { ...data, id: String(data['id']) } as LiveActivity, (ev) => this.handlers?.activity(ev as LiveActivity[]));
        break;
      case 'notification':
        this.enqueue('notification', { ...data, id: String(data['id']) } as LiveNotificationFrame, (ev) => this.handlers?.notification?.(ev as LiveNotificationFrame[]));
        break;
      case 'session-revoked': void this.onRevoked((data['sessionId'] as string | null | undefined) ?? null); break;
      case 'reset': this.enqueue('reset', data, () => this.handlers?.reset()); break;
      default: break; // ping: keep-alive only
    }
  }

  /** coalesces a burst: the first frame opens a window, later frames join it, the handler runs once when it closes */
  private enqueue(key: string, ev: unknown, run: (events: unknown[]) => Promise<void> | void): void {
    const q = this.queues.get(key);
    if (q) { q.events.push(ev); return; }
    const entry = {
      events: [ev],
      timer: setTimeout(() => {
        this.queues.delete(key);
        Promise.resolve().then(() => run(entry.events)).catch((err) => console.warn('[rawaq] live update failed', key, err));
      }, this.timing.debounceMs),
    };
    this.queues.set(key, entry);
  }

  private async onRevoked(sessionId: string | null): Promise<void> {
    if (sessionId !== null && sessionId !== this.auth.currentSessionId()) return; // somebody else's session
    this.stop();
    this.auth.expireSession();
    await this.router.navigate(['/admin/login'], { queryParams: { reason: 'revoked' } });
  }
}
