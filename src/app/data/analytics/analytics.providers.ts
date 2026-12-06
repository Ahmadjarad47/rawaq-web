import { Provider, inject } from '@angular/core';
import { ANALYTICS_STREAM, ANALYTICS_STREAM_URL } from '../ports/analytics.tokens';
import { SimulatedAnalyticsStream } from './simulated-analytics-stream';
import { SseAnalyticsStream } from './sse-analytics-stream';

/**
 * Real-time web analytics: SSE first, in-browser simulator when no endpoint answers (static hosting, no dev server).
 * Provided by the page that shows it (the dashboard), so the stream code stays out of the main bundle.
 * When the .NET API ships the same endpoint, nothing here changes (or pass `null` as fallback to disable simulation).
 */
export function provideAnalyticsStream(): Provider[] {
  return [
    { provide: ANALYTICS_STREAM, useFactory: () => new SseAnalyticsStream(inject(ANALYTICS_STREAM_URL), new SimulatedAnalyticsStream()) },
  ];
}
