import { Injectable, inject } from '@angular/core';
import {
  AppNotification, DailyTasks, Digest, MessageDetail, MessageQuery, MessageRow, MessageTemplate, SendMessageRequest, SendMessageResult, TemplateSave,
} from '../../domain/messaging/messaging';
import { ApiClient } from './api-client';
import { PagedList } from './http-repository';
import {
  DailyTasksDto, DigestDto, MessageDetailDto, MessageRowDto, NotificationDto, SendMessageDto, TemplateDto,
  dailyTasksFromDto, digestFromDto, messageDetailFromDto, messageRowFromDto, notificationFromDto, sendResultFromDto, templateFromDto,
} from './messaging.mapper';

/** Part 18 (docs/modules/18-messaging.md, docs/http/18-messaging.http): notifications, outbound messages, templates, daily tasks, digest. Every answer goes through `messaging.mapper.ts`. */
@Injectable({ providedIn: 'root' })
export class MessagingApi {
  private readonly api = inject(ApiClient);

  /* ---- notifications ---- */
  async notifications(o: { unread?: boolean; kind?: string; page?: number; pageSize?: number } = {}): Promise<PagedList<AppNotification>> {
    const r = await this.api.get<PagedList<NotificationDto>>('/notifications', { unread: o.unread, kind: o.kind, page: o.page ?? 1, pageSize: o.pageSize ?? 10 });
    return { ...r, items: r.items.map(notificationFromDto) };
  }
  async unreadCount(): Promise<number> { return (await this.api.get<{ count: number }>('/notifications/unread-count')).count; }
  async markRead(id: string): Promise<void> { await this.api.post<void>(`/notifications/${id}/read`); }
  async markAllRead(before?: string): Promise<void> { await this.api.post<void>('/notifications/read-all', before ? { before } : {}); }

  /* ---- outbound messages ---- */
  async messages(q: Partial<MessageQuery>, page: number, pageSize: number): Promise<{ items: MessageRow[]; total: number }> {
    const r = await this.api.get<PagedList<MessageRowDto>>('/messages', {
      status: q.status || undefined, channel: q.channel || undefined, templateCode: q.templateCode || undefined, customerId: q.customerId,
      subjectType: q.subjectType, subjectId: q.subjectId, q: q.q?.trim() || undefined, from: q.from || undefined, to: q.to || undefined, page, pageSize,
    });
    return { items: r.items.map(messageRowFromDto), total: r.total };
  }
  async message(id: string): Promise<MessageDetail> {
    const r = await this.api.request<MessageDetailDto>('GET', `/messages/${id}`);
    return messageDetailFromDto(r.body, r.etag);
  }
  /** 201 `{ id, channel, status, waLink, body, version }` (the version is also the ETag) */
  async send(req: SendMessageRequest): Promise<SendMessageResult> {
    const r = await this.api.request<SendMessageDto>('POST', '/messages', { body: req });
    return sendResultFromDto(r.body, r.etag);
  }
  private async transition(id: string, action: 'sent' | 'cancel' | 'retry', version: string): Promise<MessageDetail> {
    const r = await this.api.request<MessageDetailDto>('POST', `/messages/${id}/${action}`, { ifMatch: version });
    return messageDetailFromDto(r.body, r.etag);
  }
  markSent(id: string, version: string): Promise<MessageDetail> { return this.transition(id, 'sent', version); }
  cancel(id: string, version: string): Promise<MessageDetail> { return this.transition(id, 'cancel', version); }
  retry(id: string, version: string): Promise<MessageDetail> { return this.transition(id, 'retry', version); }

  /* ---- templates ---- */
  async templates(): Promise<MessageTemplate[]> { return (await this.api.get<TemplateDto[]>('/message-templates')).map((d) => templateFromDto(d)); }
  async saveTemplate(code: string, body: TemplateSave, version: string): Promise<MessageTemplate> {
    const r = await this.api.request<TemplateDto>('PUT', `/message-templates/${encodeURIComponent(code)}`, { body, ifMatch: version });
    return templateFromDto(r.body, r.etag);
  }
  /** renders the SAVED template with sample values for the variables that are missing */
  previewTemplate(code: string, lang: 'ar' | 'en', vars?: Record<string, string>): Promise<{ body: string; length: number }> {
    return this.api.post(`/message-templates/${encodeURIComponent(code)}/preview`, { lang, vars });
  }

  /* ---- daily tasks + digest ---- */
  async dailyTasks(): Promise<DailyTasks> { return dailyTasksFromDto(await this.api.get<DailyTasksDto>('/daily-tasks')); }
  runTask(code: string): Promise<{ status: string; summary: string | null }> { return this.api.post(`/daily-tasks/${encodeURIComponent(code)}/run`); }
  async digest(day?: string): Promise<Digest> { return digestFromDto(await this.api.get<DigestDto>('/insights/digest', { day })); }
}
