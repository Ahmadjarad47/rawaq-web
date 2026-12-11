import { MessageStatus } from '../../../domain/messaging/messaging';
import { PillKind } from '../../../shared/ui';

export const MESSAGE_STATUS_KIND: Record<MessageStatus, PillKind> = { queued: 'warn', sent: 'ok', failed: 'bad', cancelled: 'neutral' };

/** "05 Dec 2026, 14:30" in the current language */
export const dateTime = (i18n: { date(v: string | number, o?: Intl.DateTimeFormatOptions): string }, iso: string | null): string =>
  iso ? i18n.date(iso, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
