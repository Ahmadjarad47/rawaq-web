import { Injectable, inject } from '@angular/core';
import {
  AppNotification, DailyTasks, Digest, MessageDetail, MessageQuery, MessageRow, MessageTemplate, SendMessageRequest, SendMessageResult, TemplateSave,
} from '../../domain/messaging/messaging';
import { ApiClient } from './api-client';
import { PagedList } from './http-repository';

type Ver = string | number;
const ver = (v: Ver | undefined | null): string => String(v ?? '');
const row = (d: MessageRow & { version: Ver }): MessageRow => ({ ...d, version: ver(d.version) });
const detail = (d: MessageDetail & { version: Ver }, etag: string | null): MessageDetail => ({ ...d, version: ver(d.version ?? etag) });
const template = (d: MessageTemplate & { version: Ver }, etag: string | null = null): MessageTemplate => ({
  ...d, emailSubjectAr: d.emailSubjectAr ?? null, emailSubjectEn: d.emailSubjectEn ?? null, whatsappTemplateName: d.whatsappTemplateName ?? null,
  variables: d.variables ?? [], version: ver(d.version ?? etag),
});

/** Part 18 (docs/modules/18-messaging.md): notifications, outbound messages, templates, daily tasks, digest. */
@Injectable({ providedIn: 'root' })
export class MessagingApi {
  private readonly api = inject(ApiClient);

  /* ---- notifications ---- */
  async notifications(o: { unread?: boolean; kind?: string; page?: number; pageSize?: number } = {}): Promise<PagedList<AppNotification>> {
    return this.api.get<PagedList<AppNotification>>('/notifications', { unread: o.unread, kind: o.kind, page: o.page ?? 1, pageSize: o.pageSize ?? 10 });
  }
  async unreadCount(): Promise<number> { return (await this.api.get<{ count: number }>('/notifications/unread-count')).count; }
  async markRead(id: string): Promise<void> { await this.api.post<void>(`/notifications/${id}/read`); }
  async markAllRead(before?: string): Promise<void> { await this.api.post<void>('/notifications/read-all', before ? { before } : {}); }

  /* ---- outbound messages ---- */
  async messages(q: Partial<MessageQuery>, page: number, pageSize: number): Promise<{ items: MessageRow[]; total: number }> {
    const r = await this.api.get<PagedList<MessageRow & { version: Ver }>>('/messages', {
      status: q.status || undefined, channel: q.channel || undefined, templateCode: q.templateCode || undefined, customerId: q.customerId,
      subjectType: q.subjectType, subjectId: q.subjectId, q: q.q?.trim() || undefined, from: q.from || undefined, to: q.to || undefined, page, pageSize,
    });
    return { items: r.items.map(row), total: r.total };
  }
  async message(id: string): Promise<MessageDetail> {
    const r = await this.api.request<MessageDetail & { version: Ver }>('GET', `/messages/${id}`);
    return detail(r.body, r.etag);
  }
  send(req: SendMessageRequest): Promise<SendMessageResult> { return this.api.post<SendMessageResult>('/messages', req); }
  private async transition(id: string, action: 'sent' | 'cancel' | 'retry', version: string): Promise<MessageDetail> {
    const r = await this.api.request<MessageDetail & { version: Ver }>('POST', `/messages/${id}/${action}`, { ifMatch: version });
    return detail(r.body, r.etag);
  }
  markSent(id: string, version: string): Promise<MessageDetail> { return this.transition(id, 'sent', version); }
  cancel(id: string, version: string): Promise<MessageDetail> { return this.transition(id, 'cancel', version); }
  retry(id: string, version: string): Promise<MessageDetail> { return this.transition(id, 'retry', version); }

  /* ---- templates ---- */
  async templates(): Promise<MessageTemplate[]> { return (await this.api.get<(MessageTemplate & { version: Ver })[]>('/message-templates')).map((d) => template(d)); }
  async saveTemplate(code: string, body: TemplateSave, version: string): Promise<MessageTemplate> {
    const r = await this.api.request<MessageTemplate & { version: Ver }>('PUT', `/message-templates/${encodeURIComponent(code)}`, { body, ifMatch: version });
    return template(r.body, r.etag);
  }
  /** renders the SAVED template with sample values for the variables that are missing */
  previewTemplate(code: string, lang: 'ar' | 'en', vars?: Record<string, string>): Promise<{ body: string; length: number }> {
    return this.api.post(`/message-templates/${encodeURIComponent(code)}/preview`, { lang, vars });
  }

  /* ---- daily tasks + digest ---- */
  dailyTasks(): Promise<DailyTasks> { return this.api.get<DailyTasks>('/daily-tasks'); }
  runTask(code: string): Promise<{ status: string; summary: string | null }> { return this.api.post(`/daily-tasks/${encodeURIComponent(code)}/run`); }
  digest(day?: string): Promise<Digest> { return this.api.get<Digest>('/insights/digest', { day }); }
}
