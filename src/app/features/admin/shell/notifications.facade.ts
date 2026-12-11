import { Injectable, computed, inject, signal } from '@angular/core';
import { DATA_MODE } from '../../../data/data.config';
import { MessagingApi } from '../../../data/http/messaging.api';
import { AppNotification, BELL_LIMIT, LiveNotificationFrame, badgeText, mergeNotification } from '../../../domain/messaging/messaging';

const HTTP = DATA_MODE === 'http';
const SEEN_CAP = 200;

/** The bell: unread count + the latest 10. The count comes from GET /notifications/unread-count, the list from GET /notifications; SSE `notification` frames keep both live. */
@Injectable({ providedIn: 'root' })
export class NotificationsFacade {
  private readonly api = inject(MessagingApi);
  /** false in the offline demo builds (no API): the bell is hidden */
  readonly enabled = HTTP;
  readonly count = signal(0);
  readonly items = signal<AppNotification[]>([]);
  readonly loading = signal(false);
  readonly badge = computed(() => badgeText(this.count()));
  private readonly seen = new Set<string>();
  private started = false;

  /** first load after sign-in (idempotent) */
  async init(): Promise<void> {
    if (!this.enabled || this.started) return;
    this.started = true;
    await this.refreshCount();
  }
  async refreshCount(): Promise<void> { try { this.count.set(await this.api.unreadCount()); } catch { /* the next event / open refreshes it */ } }
  async loadList(): Promise<void> {
    if (!this.enabled) return;
    this.loading.set(true);
    try {
      this.items.set((await this.api.notifications({ pageSize: BELL_LIMIT })).items);
      await this.refreshCount();
    } catch { /* keep the list we have */ } finally { this.loading.set(false); }
  }
  /** live frames; returns the ones that were new (to toast). Deduped by eventId and by notification id. */
  receive(frames: LiveNotificationFrame[]): AppNotification[] {
    const fresh: AppNotification[] = [];
    for (const f of frames) {
      const key = f.eventId ?? f.id;
      if (this.seen.has(key) || this.seen.has(f.id)) continue;
      this.seen.add(key); this.seen.add(f.id);
      if (this.seen.size > SEEN_CAP * 2) [...this.seen].slice(0, SEEN_CAP).forEach((k) => this.seen.delete(k));
      const d = f.data;
      if (!d) continue;
      const n: AppNotification = {
        id: f.id, kind: d.kind ?? '', severity: d.severity ?? 'info', title: d.title ?? { ar: '', en: '' }, body: d.body ?? { ar: '', en: '' },
        link: d.link ?? null, subjectType: d.subjectType ?? null, subjectId: d.subjectId ?? null, createdAt: d.createdAt ?? new Date().toISOString(), read: false,
      };
      this.items.update((l) => mergeNotification(l, n));
      this.count.update((c) => c + 1);
      fresh.push(n);
    }
    return fresh;
  }
  async markRead(n: AppNotification): Promise<void> {
    if (n.read) return;
    this.items.update((l) => l.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
    this.count.update((c) => Math.max(0, c - 1));
    try { await this.api.markRead(n.id); } catch { await this.loadList(); }
  }
  async markAllRead(): Promise<void> {
    this.items.update((l) => l.map((x) => ({ ...x, read: true })));
    this.count.set(0);
    try { await this.api.markAllRead(); await this.refreshCount(); } catch { await this.loadList(); }
  }
}
