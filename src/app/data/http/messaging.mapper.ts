import {
  AppNotification, DailyTask, DailyTaskRun, DailyTasks, Digest, DigestBlock, MessageChannel, MessageDetail, MessageLang, MessageRow, MessageStatus, MessageTemplate, SendMessageResult, Severity,
} from '../../domain/messaging/messaging';

/**
 * Wire shapes of part 18 as the API really answers (docs/http/18-messaging.http and the DTO records of the backend): enums are lower-case words, versions are numbers (and the ETag),
 * nullable columns are `null`, not missing. Every mapper tolerates a missing optional field so an older server does not crash a screen.
 */
type Ver = string | number;
const ver = (v: Ver | undefined | null): string => String(v ?? '');
const text = (v: { ar?: string; en?: string } | null | undefined): { ar: string; en: string } => ({ ar: v?.ar ?? '', en: v?.en ?? '' });

export interface NotificationDto {
  id: string; kind: string; severity: Severity; title: { ar: string; en: string }; body: { ar: string; en: string }; link?: string | null;
  subjectType?: string | null; subjectId?: string | null; createdAt: string; read: boolean;
}
/** also the `data` of a live `notification` frame (with `read` false) */
export const notificationFromDto = (d: NotificationDto): AppNotification => ({
  id: d.id, kind: d.kind, severity: d.severity ?? 'info', title: text(d.title), body: text(d.body), link: d.link ?? null,
  subjectType: d.subjectType ?? null, subjectId: d.subjectId ?? null, createdAt: d.createdAt, read: !!d.read,
});

/** a row of `GET /messages`: `templateCode` is null for a message with no template, `waLink` is there for manual and WhatsApp messages */
export interface MessageRowDto {
  id: string; templateCode?: string | null; customerId?: string | null; toName: string; toPhone?: string | null; channel: MessageChannel; status: MessageStatus; lang: MessageLang;
  preview: string; subjectType?: string | null; subjectId?: string | null; queuedAt: string; queuedByName?: string | null; sentAt?: string | null; waLink?: string | null; version: Ver;
}
export const messageRowFromDto = (d: MessageRowDto): MessageRow => ({
  id: d.id, templateCode: d.templateCode ?? null, customerId: d.customerId ?? null, toName: d.toName, toPhone: d.toPhone ?? null, channel: d.channel, status: d.status, lang: d.lang,
  preview: d.preview, subjectType: d.subjectType ?? null, subjectId: d.subjectId ?? null, queuedAt: d.queuedAt, queuedByName: d.queuedByName ?? null, sentAt: d.sentAt ?? null,
  waLink: d.waLink ?? null, version: ver(d.version),
});

/** `GET /messages/{id}` and the answer of sent / cancel / retry; the ETag is the version when the body has none */
export interface MessageDetailDto {
  id: string; templateCode?: string | null; customerId?: string | null; toName: string; toPhone?: string | null; toEmail?: string | null; channel: MessageChannel; status: MessageStatus; lang: MessageLang;
  body: string; emailSubject?: string | null; waLink?: string | null; subjectType?: string | null; subjectId?: string | null; attempts: number; lastError?: string | null; queuedAt: string;
  queuedByName?: string | null; sentAt?: string | null; sentByName?: string | null; version?: Ver; nextAttemptAt?: string | null;
}
export const messageDetailFromDto = (d: MessageDetailDto, etag: string | null = null): MessageDetail => ({
  id: d.id, templateCode: d.templateCode ?? null, customerId: d.customerId ?? null, toName: d.toName, toPhone: d.toPhone ?? null, toEmail: d.toEmail ?? null, channel: d.channel, status: d.status,
  lang: d.lang, body: d.body, emailSubject: d.emailSubject ?? null, waLink: d.waLink ?? null, subjectType: d.subjectType ?? null, subjectId: d.subjectId ?? null, attempts: d.attempts ?? 0,
  lastError: d.lastError ?? null, queuedAt: d.queuedAt, queuedByName: d.queuedByName ?? null, sentAt: d.sentAt ?? null, sentByName: d.sentByName ?? null, version: ver(d.version ?? etag), nextAttemptAt: d.nextAttemptAt ?? null,
});

/** `POST /messages` answers 201 `{ id, channel, status, waLink, body, version }` with the ETag */
export interface SendMessageDto { id: string; channel: MessageChannel; status: MessageStatus; waLink?: string | null; body?: string; version?: Ver }
export const sendResultFromDto = (d: SendMessageDto, etag: string | null = null): SendMessageResult => ({
  id: d.id, channel: d.channel, status: d.status, waLink: d.waLink ?? null, body: d.body ?? '', version: ver(d.version ?? etag),
});

export interface TemplateDto {
  code: string; ownerPart: number; name: { ar: string; en: string }; bodyAr: string; bodyEn: string; emailSubjectAr?: string | null; emailSubjectEn?: string | null;
  whatsappTemplateName?: string | null; variables?: string[] | null; active: boolean; version?: Ver;
}
export const templateFromDto = (d: TemplateDto, etag: string | null = null): MessageTemplate => ({
  code: d.code, ownerPart: d.ownerPart, name: text(d.name), bodyAr: d.bodyAr, bodyEn: d.bodyEn, emailSubjectAr: d.emailSubjectAr ?? null, emailSubjectEn: d.emailSubjectEn ?? null,
  whatsappTemplateName: d.whatsappTemplateName ?? null, variables: d.variables ?? [], active: d.active, version: ver(d.version ?? etag),
});

/** `GET /daily-tasks`: `nextRunAt` and every run's `startedAt` are always set by this server; the types stay nullable for the empty cases */
export interface DailyTasksDto {
  hour: number; nextRunAt?: string | null;
  tasks?: { code: string; name: { ar: string; en: string }; lastRuns?: (Omit<DailyTaskRun, 'summary' | 'error' | 'startedAt' | 'finishedAt'> & { startedAt?: string | null; finishedAt?: string | null; summary?: string | null; error?: string | null })[] }[];
}
export const dailyTasksFromDto = (d: DailyTasksDto): DailyTasks => ({
  hour: d.hour, nextRunAt: d.nextRunAt ?? null,
  tasks: (d.tasks ?? []).map((t): DailyTask => ({
    code: t.code, name: text(t.name),
    lastRuns: (t.lastRuns ?? []).map((r): DailyTaskRun => ({
      day: r.day, status: r.status, attempt: r.attempt, startedAt: r.startedAt ?? null, finishedAt: r.finishedAt ?? null, summary: r.summary ?? null, error: r.error ?? null,
    })),
  })),
});

export interface DigestDto { day: string; severity: Severity; blocks?: (Omit<DigestBlock, 'lines' | 'link'> & { lines?: { ar: string; en: string }[]; link?: string | null })[] }
export const digestFromDto = (d: DigestDto): Digest => ({
  day: d.day, severity: d.severity ?? 'info',
  blocks: (d.blocks ?? []).map((b): DigestBlock => ({ code: b.code, order: b.order, title: text(b.title), lines: (b.lines ?? []).map(text), link: b.link ?? null, severity: b.severity ?? 'info' })),
});
