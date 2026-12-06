import { DestroyRef, Injectable, NgZone, computed, inject, signal } from '@angular/core';
import { AnalyticsState, StreamEvent, cloneState, conversionRate, reduce, viewsInLast } from '../../../domain/analytics/analytics';
import { ANALYTICS_STREAM, StreamStatus } from '../../../data/ports/analytics.tokens';

/** UI refresh cadence: events are folded into a working copy immediately, the screen is repainted at most this often */
const FLUSH_MS = 1_000;

/**
 * Live web-analytics state for one page (component-provided: the stream opens with the page and closes with it).
 * Bursty SSE traffic never thrashes change detection or the charts: one immutable snapshot per FLUSH_MS.
 */
@Injectable()
export class AnalyticsLive {
  private readonly stream = inject(ANALYTICS_STREAM);
  private readonly zone = inject(NgZone);
  private work: AnalyticsState | null = null;
  private dirty = false;

  readonly status = signal<StreamStatus>('connecting');
  readonly state = signal<AnalyticsState | null>(null);
  /** events received in the last minute (stream health) */
  readonly eventsPerMin = signal(0);
  readonly lastEventAt = signal(0);
  private readonly stamps: number[] = [];

  readonly active = computed(() => this.state()?.active ?? 0);
  readonly conversion = computed(() => { const s = this.state(); return s ? conversionRate(s) : 0; });
  readonly viewsLastMin = computed(() => { const s = this.state(); return s ? viewsInLast(s, 60_000) : 0; });

  constructor() {
    if (typeof window === 'undefined') return; // SSR/prerender: no stream
    // run the socket + timers outside Angular: signals still update the view, without a CD pass per frame
    const stop = this.zone.runOutsideAngular(() => {
      const disconnect = this.stream.connect({
        status: (s) => this.status.set(s),
        event: (e) => this.onEvent(e),
      });
      const timer = setInterval(() => this.flush(), FLUSH_MS);
      return () => { disconnect(); clearInterval(timer); };
    });
    inject(DestroyRef).onDestroy(stop);
  }

  private onEvent(e: StreamEvent): void {
    this.work = reduce(this.work, e);
    this.dirty = true;
    const now = Date.now();
    this.stamps.push(now);
    while (this.stamps.length && this.stamps[0] < now - 60_000) this.stamps.shift();
    if (e.type === 'snapshot') this.flush(); // first paint without waiting
  }

  private flush(): void {
    if (!this.dirty || !this.work) return;
    this.dirty = false;
    this.state.set(cloneState(this.work));
    this.eventsPerMin.set(this.stamps.length);
    this.lastEventAt.set(this.stamps[this.stamps.length - 1] ?? 0);
  }
}
