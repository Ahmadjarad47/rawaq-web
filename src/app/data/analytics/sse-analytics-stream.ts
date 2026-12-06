import { AnalyticsState, Hit, Pulse, StreamEvent } from '../../domain/analytics/analytics';
import { AnalyticsStream, StreamHandlers } from '../ports/analytics.tokens';

/** how long to wait for the first `snapshot` before deciding there is no endpoint */
const FIRST_SNAPSHOT_MS = 4_000;
/** a closed stream (server down, proxy error page) is reopened after this delay */
const REOPEN_MS = 5_000;
/** the server pulses every 2 s: this much silence means a half-open connection (proxy, NAT, sleeping laptop) */
const STALE_MS = 10_000;

/**
 * Server-Sent Events adapter (`EventSource`).
 * - Never reached the server → hands over to `fallback` (the simulator), status `simulated`.
 * - Was live and dropped → status `reconnecting`; EventSource retries on its own, and if the browser gives up
 *   (CLOSED, e.g. an HTML error page) we reopen ourselves. A new `snapshot` resyncs everything.
 */
export class SseAnalyticsStream implements AnalyticsStream {
  constructor(
    private readonly url: string,
    private readonly fallback: AnalyticsStream | null,
    private readonly make: (url: string) => EventSource = (u) => new EventSource(u),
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
      else h.status('reconnecting');
    };

    const open = () => {
      if (stopped) return;
      h.status(everLive ? 'reconnecting' : 'connecting');
      const src = (es = this.make(this.url));
      lastMsg = Date.now();
      const on = <T>(type: StreamEvent['type'], fn: (d: T) => void) =>
        src.addEventListener(type, (m) => { if (es !== src) return; lastMsg = Date.now(); try { fn(JSON.parse((m as MessageEvent<string>).data) as T); } catch { /* malformed frame: skip it */ } });
      on<AnalyticsState>('snapshot', (d) => {
        clearTimeout(firstTimer);
        everLive = true;
        h.status('live');
        h.event({ type: 'snapshot', data: d });
      });
      on<Hit>('hit', (d) => h.event({ type: 'hit', data: d }));
      on<Pulse>('pulse', (d) => h.event({ type: 'pulse', data: d }));
      src.onerror = () => {
        if (es !== src) return; // a source we already replaced
        if (!everLive) return giveUp();
        h.status('reconnecting');
        if (src.readyState === 2 /* CLOSED */) {
          es = null;
          clearTimeout(reopenTimer);
          reopenTimer = setTimeout(open, REOPEN_MS);
        }
      };
    };

    open();
    firstTimer = setTimeout(() => { if (!everLive) giveUp(); }, FIRST_SNAPSHOT_MS);

    return () => {
      stopped = true;
      clearTimeout(firstTimer); clearTimeout(reopenTimer); clearInterval(watchdog);
      es?.close();
      stopFallback?.();
    };
  }
}
