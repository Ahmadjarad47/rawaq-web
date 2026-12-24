import { Injectable, inject } from '@angular/core';
import { OrderTracking, PublicTracking, StageMessagePreview, TrackingSendResult } from '../../domain/tracking/tracking';
import { ApiClient } from './api-client';
import { botTrap } from './bot-trap';

type WithVersion<T> = Omit<T, 'version'> & { version: number | string };
const withVersion = (body: WithVersion<OrderTracking>, etag: string | null): OrderTracking => ({ ...body, version: etag ?? String(body.version) });

/**
 * Order tracking for the office (docs/modules/27-order-tracking.md): `orders.view` reads the link and its messages, `orders.edit` sends the link (a queued message whose wa.me link the send dialog opens),
 * switches it off or makes a new one (both with `If-Match` on the ORDER version, which they move).
 */
@Injectable({ providedIn: 'root' })
export class TrackingApi {
  private readonly api = inject(ApiClient);

  async state(orderId: string): Promise<OrderTracking> {
    const r = await this.api.request<WithVersion<OrderTracking>>('GET', `/orders/${encodeURIComponent(orderId)}/tracking`);
    return withVersion(r.body, r.etag);
  }
  /** R19: `verb` regenerate (a new link, the old one stops) or revoke (the link stops) */
  async change(orderId: string, verb: 'regenerate' | 'revoke', orderVersion: string): Promise<OrderTracking> {
    const r = await this.api.request<WithVersion<OrderTracking>>('POST', `/orders/${encodeURIComponent(orderId)}/tracking/${verb}`, { ifMatch: orderVersion });
    return withVersion(r.body, r.etag);
  }
  /** what the customer would be told if the order moved to `stage` now (`orders.edit`); sends nothing */
  stageMessage(orderId: string, stage: number): Promise<StageMessagePreview> { return this.api.get<StageMessagePreview>(`/orders/${encodeURIComponent(orderId)}/tracking/stage-message/${stage}`); }
  /** R18: queues the link message (twice on one day = the same message, `duplicate`) */
  send(orderId: string): Promise<TrackingSendResult> { return this.api.post<TrackingSendResult>(`/orders/${encodeURIComponent(orderId)}/tracking/send`); }
}

/** the anonymous tracking page and lookup (`/public/track`): nothing private comes back; the page revalidates with its ETag (304 when nothing moved), the lookup is rate limited (429) */
@Injectable({ providedIn: 'root' })
export class PublicTrackingApi {
  private readonly api = inject(ApiClient);

  /** 404 for an unknown or switched-off link */
  page(token: string): Promise<PublicTracking> { return this.api.getRevalidated<PublicTracking>(`/public/track/${encodeURIComponent(token)}`); }
  /** 200 `{ token }` on a match; 404 for any miss (the answer takes the same time); 400 with failedRules; the e-mail is kept for the tracking messages when we have none; `website` is the bot trap (botTrap(): empty unless a bot filled the hidden field) */
  async lookup(orderNo: string, phone: string, email: string): Promise<string> {
    const r = await this.api.post<{ token: string }>('/public/track/lookup', { orderNo: orderNo.trim(), phone: phone.trim(), email: email.trim(), website: botTrap() });
    return r.token;
  }
}
