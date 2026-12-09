import { AnalyticsState, Hit, Pulse, StreamEvent } from '../../domain/analytics/analytics';
import { AnalyticsStream, StreamHandlers } from '../ports/analytics.tokens';

/** how long to wait for the first `snapshot` before deciding there is no endpoint */
const FIRST_SNAPSHOT_MS = 4_000;
/** a closed stream (server down, proxy error page) is reopened with exponential backoff + jitter: 1 s, 2 s, 4 s ... capped at 30 s; a snapshot resets it */
const BACKOFF_BASE_MS = 1_000;
const BACKOFF_MAX_MS = 30_000;
export const backoffMs = (attempt: number, rnd: () => number = Math.random): number =>
  Math.min(BACKOFF_MAX_MS, Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** attempt) * (0.8 + rnd() * 0.4));
/** the server pulses every 2 s: this much silence means a half-open connection (proxy, NAT, sleeping laptop) */
const STALE_MS = 10_000;

/** a fresh single-use stream ticket (POST /events/ticket {scope:'analytics'}); rejects when the API refuses or is unreachable */
export type TicketProvider = () => Promise<string>;

/**
 * Server-Sent Events adapter (`EventSource`).
 * - Never reached the server → hands over to `fallback` (the simulator), status `simulated`; without a fallback (http mode) the status is `offline` and it keeps retrying with backoff.
 * - With a `ticket` provider (the API), EVERY open and reopen first fetches a new single-use ticket and connects to `url?ticket=...`; a failed ticket request counts as a failed
 *   connect (fallback before the first snapshot, otherwise `reconnecting` + retry). A used ticket cannot resume, so after a drop the browser's own retry is cancelled and we reopen with a new one.
 * - Was live and dropped → status `reconnecting`; EventSource retries on its own, and if the browser gives up
 *   (CLOSED, e.g. an HTML error page) we reopen ourselves. A new `snapshot` resyncs everything.
 */
export class SseAnalyticsStream implements AnalyticsStream {
  constructor(
    private readonly url: string,
    private readonly fallback: AnalyticsStream | null,
    private readonly make: (url: string) => EventSource = (u) => new EventSource(u),
    private readonly ticket: TicketProvider | null = null,
  ) {}

  connect(h: StreamHandlers): () => void {
    if (typeof EventSource === 'undefined') return this.fallback?.connect(h) ?? (() => {});
    let es: EventSource | null = null;
    let everLive = false;
    let stopped = false;
    let stopFallback: (() => void) | null = null;
    let firstTimer: ReturnType<typeof setTimeout> | undefined;
    let reopenTimer: ReturnType<typeof setTimeout> | undefined;
    let lastMsg = 0;
    let attempt = 0;
    const scheduleReopen = () => {
      clearTimeout(reopenTimer);
      reopenTimer = setTimeout(open, backoffMs(attempt++));
    };
    // watchdog: a stalled stream never fires `error`, so silence itself is treated as a drop
    const watchdog = setInterval(() => {
      if (!everLive || !es || stopped || Date.now() - lastMsg < STALE_MS) return;
      es.close(); es = null;
      h.status('reconnecting');
      open();
    }, 2_000);

    const giveUp = () => {
      clearTimeout(firstTimer);
      es?.close(); es = null;
      if (stopped || stopFallback) return;
      if (this.fallback) stopFallback = this.fallback.connect(h);
      else { h.status('offline'); scheduleReopen(); }
    };

    let opening = 0;
    const open = () => {
      if (stopped) return;
      h.status(everLive ? 'reconnecting' : 'connecting');
      if (!everLive) { clearTimeout(firstTimer); firstTimer = setTimeout(giveUp, FIRST_SNAPSHOT_MS); }
      const t = this.ticket;
      if (!t) return connectTo(this.url);
      const mine = ++opening;
      t().then(
        (tk) => { if (!stopped && mine === opening) connectTo(this.url + (this.url.includes('?') ? '&' : '?') + 'ticket=' + encodeURIComponent(tk)); },
        () => {
          if (stopped || mine !== opening) return;
          if (!everLive) return giveUp();
          scheduleReopen();
        },
      );
    };

    const connectTo = (url: string) => {
      const src = (es = this.make(url));
      lastMsg = Date.now();
      const on = <T>(type: StreamEvent['type'], fn: (d: T) => void) =>
        src.addEventListener(type, (m) => { if (es !== src) return; lastMsg = Date.now(); try { fn(JSON.parse((m as MessageEvent<string>).data) as T); } catch { /* malformed frame: skip it */ } });
      on<AnalyticsState>('snapshot', (d) => {
        clearTimeout(firstTimer);
        everLive = true;
        attempt = 0;
        h.status('live');
        h.event({ type: 'snapshot', data: d });
      });
      on<Hit>('hit', (d) => h.event({ type: 'hit', data: d }));
      on<Pulse>('pulse', (d) => h.event({ type: 'pulse', data: d }));
      src.onerror = () => {
        if (es !== src) return; // a source we already replaced
        if (!everLive) return giveUp();
        h.status('reconnecting');
        if (this.ticket && src.readyState !== 2) { src.close(); es = null; scheduleReopen(); return; }
        if (src.readyState === 2 /* CLOSED */) {
          es = null;
          scheduleReopen();
        }
      };
    };

    open();

    return () => {
      stopped = true;
      clearTimeout(firstTimer); clearTimeout(reopenTimer); clearInterval(watchdog);
      es?.close();
      stopFallback?.();
    };
  }
}
