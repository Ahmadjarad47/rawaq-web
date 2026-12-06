import { InjectionToken } from '@angular/core';
import { StreamEvent } from '../../domain/analytics/analytics';

/**
 * connecting  – opening the EventSource
 * live        – receiving from the server over SSE
 * reconnecting– the stream dropped, EventSource is retrying (last numbers stay on screen)
 * simulated   – no SSE endpoint reachable: an in-browser simulator speaks the same protocol
 */
export type StreamStatus = 'connecting' | 'live' | 'reconnecting' | 'simulated';

export interface StreamHandlers {
  event(e: StreamEvent): void;
  status(s: StreamStatus): void;
}

/** a live analytics feed; `connect` returns the disconnect function */
export interface AnalyticsStream {
  connect(h: StreamHandlers): () => void;
}

export const ANALYTICS_STREAM = new InjectionToken<AnalyticsStream>('ANALYTICS_STREAM');
/** SSE endpoint (relative → same origin; `ng serve` proxies /api to tools/analytics-sse-server.mjs) */
export const ANALYTICS_STREAM_URL = new InjectionToken<string>('ANALYTICS_STREAM_URL', { factory: () => '/api/analytics/stream' });
