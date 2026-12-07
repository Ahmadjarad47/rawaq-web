import { Provider, inject } from '@angular/core';
import { DATA_MODE } from '../data.config';
import { ApiClient } from '../http/api-client';
import { ANALYTICS_STREAM, ANALYTICS_STREAM_URL } from '../ports/analytics.tokens';
import { SimulatedAnalyticsStream } from './simulated-analytics-stream';
import { SseAnalyticsStream, TicketProvider } from './sse-analytics-stream';

/** single-use SSE ticket of the `analytics` scope (needs the signed-in user's Bearer token, which the auth interceptor adds) */
export const analyticsTicket = (api: ApiClient): TicketProvider => async () => (await api.post<{ ticket: string; expiresIn: number }>('/events/ticket', { scope: 'analytics' })).ticket;

/**
 * Real-time web analytics: SSE first; mock builds fall back to an in-browser simulator when no endpoint answers (static hosting, no dev server). http builds never simulate: an unreachable stream shows an offline state and retries with backoff.
 * Provided by the page that shows it (the dashboard), so the stream code stays out of the main bundle.
 * http mode: `GET /api/v1/analytics/stream?ticket=` with a fresh ticket for every open/reopen; mock mode: the dev SSE server (`npm run analytics:sse`) or the simulator.
 */
export function provideAnalyticsStream(): Provider[] {
  return [
    {
      provide: ANALYTICS_STREAM,
      useFactory: () => {
        if (DATA_MODE !== 'http') return new SseAnalyticsStream(inject(ANALYTICS_STREAM_URL), new SimulatedAnalyticsStream());
        const api = inject(ApiClient);
        return new SseAnalyticsStream(api.url('/analytics/stream'), null, undefined, analyticsTicket(api));
      },
    },
  ];
}
