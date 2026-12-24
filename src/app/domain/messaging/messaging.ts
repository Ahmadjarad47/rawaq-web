/** Part 18: notifications, outbound customer messages, message templates, daily tasks, the morning digest. Pure types + rules (no Angular). */

export interface Localized { ar: string; en: string }
export type Severity = 'info' | 'warn' | 'bad';

export interface AppNotification {
  id: string; kind: string; severity: Severity; title: Localized; body: Localized; link: string | null;
  subjectType: string | null; subjectId: string | null; createdAt: string; read: boolean;
}
/** the `notification` SSE frame (the server already filtered by permission / target user) */
export interface LiveNotificationFrame { eventId?: string; id: string; data?: Partial<AppNotification> & { id: string } }

export type MessageStatus = 'queued' | 'sent' | 'failed' | 'cancelled';
export type MessageChannel = 'manual' | 'whatsapp' | 'email';
export type MessageLang = 'ar' | 'en';
export const MESSAGE_STATUSES: MessageStatus[] = ['queued', 'sent', 'failed', 'cancelled'];
export const MESSAGE_CHANNELS: MessageChannel[] = ['manual', 'whatsapp', 'email'];

export interface MessageRow {
  id: string; templateCode: string | null; customerId: string | null; toName: string; toPhone: string | null; channel: MessageChannel; status: MessageStatus;
  lang: MessageLang; preview: string; subjectType: string | null; subjectId: string | null; queuedAt: string; queuedByName: string | null; sentAt: string | null;
  /** `https://wa.me/...` for a manual or WhatsApp message (the list answers it too), null for e-mail */
  waLink: string | null; version: string;
}
export interface MessageDetail extends Omit<MessageRow, 'preview' | 'waLink'> {
  toEmail: string | null; body: string; emailSubject: string | null; waLink: string | null; attempts: number; lastError: string | null; sentByName: string | null;
  /** when the sender takes it: a held e-mail or the next attempt; null = at once */
  nextAttemptAt: string | null;
}
export interface MessageQuery {
  status: MessageStatus | ''; channel: MessageChannel | ''; templateCode: string; from: string; to: string; q: string;
  customerId?: string; subjectType?: string; subjectId?: string;
}
export const EMPTY_MESSAGE_QUERY: MessageQuery = { status: '', channel: '', templateCode: '', from: '', to: '', q: '' };

export interface SendMessageRequest {
  templateCode: string; customerId?: string; to?: { name: string; phone?: string; email?: string };
  lang?: MessageLang; vars: Record<string, string>; channel?: 'email'; /** replaces the subject of the template */ emailSubject?: string; subjectType?: string; subjectId?: string;
}
/** `POST /messages` (201): the message, its channel and status, the wa.me link, the rendered text and the version (the ETag, If-Match for "sent") */
export interface SendMessageResult { id: string; channel: MessageChannel; status: MessageStatus; waLink: string | null; body: string; version: string }

export interface MessageTemplate {
  code: string; ownerPart: number; name: Localized; bodyAr: string; bodyEn: string; emailSubjectAr: string | null; emailSubjectEn: string | null;
  whatsappTemplateName: string | null; variables: string[]; active: boolean; version: string;
}
export interface TemplateSave { bodyAr: string; bodyEn: string; emailSubjectAr?: string | null; emailSubjectEn?: string | null; whatsappTemplateName?: string | null; active: boolean }

export type DailyRunStatus = 'running' | 'done' | 'failed';
export interface DailyTaskRun { day: string; status: DailyRunStatus; attempt: number; startedAt: string | null; finishedAt: string | null; summary: string | null; error: string | null }
export interface DailyTask { code: string; name: Localized; lastRuns: DailyTaskRun[] }
export interface DailyTasks { hour: number; nextRunAt: string | null; tasks: DailyTask[] }

export interface DigestBlock { code: string; order: number; title: Localized; lines: Localized[]; link: string | null; severity: Severity }
export interface Digest { day: string; severity: Severity; blocks: DigestBlock[] }

export interface MessagingSettings {
  dailyTasksHour: number; digestEnabled: boolean; digestEmail: boolean; customerMessageLang: MessageLang; whatsappEnabled: boolean; emailEnabled: boolean;
}
export const DEFAULT_MESSAGING: MessagingSettings = { dailyTasksHour: 7, digestEnabled: true, digestEmail: false, customerMessageLang: 'ar', whatsappEnabled: false, emailEnabled: false };

export const TEMPLATE_MAX = 1000;
export const BELL_LIMIT = 10;

/** the unread badge text: capped at 99+, nothing at 0 */
export const badgeText = (n: number): string => (n <= 0 ? '' : n > 99 ? '99+' : String(n));

/** "5 minutes ago" in the given locale (`ar-KW` / `en-GB`); future or unparsable timestamps read as "now" */
export const relativeTime = (iso: string, now: number, locale: string): string => {
  const t = Date.parse(iso);
  const rtf = new Intl.RelativeTimeFormat(locale + '-u-nu-latn', { numeric: 'auto' });
  if (!Number.isFinite(t)) return '';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 45) return rtf.format(0, 'second');
  const steps: [number, Intl.RelativeTimeFormatUnit][] = [[60, 'minute'], [3600, 'hour'], [86400, 'day'], [86400 * 30, 'month'], [86400 * 365, 'year']];
  let unit: Intl.RelativeTimeFormatUnit = 'minute', div = 60;
  for (const [d, u] of steps) { if (s >= d) { unit = u; div = d; } }
  return rtf.format(-Math.round(s / div), unit);
};

/** `{name}` placeholders used by a template text, in order of first use */
export const placeholdersOf = (text: string): string[] => [...new Set([...text.matchAll(/\{([^{}\s]+)\}/g)].map((m) => m[1]))];
/** the placeholders of `text` that the template does not declare (the server's `unknownVariable:x` rule, checked locally before saving) */
export const unknownVariables = (text: string, allowed: readonly string[]): string[] => placeholdersOf(text).filter((v) => !allowed.includes(v));

/** the notification list after a new one arrived: newest first, de-duplicated by id, capped */
export const mergeNotification = (list: AppNotification[], n: AppNotification, cap = BELL_LIMIT): AppNotification[] =>
  [n, ...list.filter((x) => x.id !== n.id)].slice(0, cap);

/** a notification `link` that is an in-app path (`/admin/...`) vs an absolute URL */
export const isInternalLink = (link: string): boolean => link.startsWith('/') && !link.startsWith('//');

/**
 * An in-app link split into the path and its query parameters, for `[routerLink]` + `[queryParams]` (a `routerLink` string with a `?` is encoded as part of the path and never matches a route).
 * `/admin/quotes?followUp=due` becomes `{ path: '/admin/quotes', query: { followUp: 'due' } }`. Part 22 digest and notification links carry a query.
 */
export const splitLink = (link: string): { path: string; query: Record<string, string> } => {
  const [path, rest = ''] = link.split('#')[0].split('?');
  const query: Record<string, string> = {};
  for (const pair of rest.split('&')) {
    if (!pair) continue;
    const [k, v = ''] = pair.split('=');
    try { query[decodeURIComponent(k)] = decodeURIComponent(v); } catch { query[k] = v; }
  }
  return { path, query };
};
