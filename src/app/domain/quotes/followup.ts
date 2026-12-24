/**
 * Part 22 (docs/modules/22-quote-followup.md): the follow-up of an open quote (validity, next contact day), the loss reasons and the win/loss report. Pure TS, no Angular.
 * Days are Kuwait calendar days as ISO strings (`yyyy-mm-dd`); the server is the source of truth for «today», the page passes its own.
 */
import { IsoDate, diffDays } from '../shared/dates';
import type { Quote, QuoteStatus } from './quote';

/** the `followUp` list filter of `GET /quotes` (open quotes only) */
export type QuoteFollowUpFilter = 'due' | 'expiring' | 'expired' | 'none';
export const QUOTE_FOLLOW_UPS: QuoteFollowUpFilter[] = ['due', 'expiring', 'expired', 'none'];

/** the codes of the seeded `lost-reason` lookup (an admin may add more; unknown codes fall back to the server's label) */
export const LOST_REASON_CODES = ['price', 'lead-time', 'competitor', 'no-response', 'changed-mind', 'design', 'other'] as const;

export const NOTE_MAX = 300;
/** `nextFollowUp` and `followUpAt` may be at most this many days ahead; the validity at most 180 days after the creation day */
export const FOLLOW_UP_MAX_DAYS = 90;
export const VALIDITY_MAX_DAYS = 180;

/** a message from the contact page: a question with no doors, price or end date, so it neither expires nor gets a quote reminder */
export const isInquiry = (q: Pick<Quote, 'source'>): boolean => q.source === 'contact';

export const isOpenQuote = (s: QuoteStatus): boolean => s === 'new' || s === 'contacted';

/** what the «follow-up» column shows for one quote */
export type FollowUpKind = 'none' | 'today' | 'overdue' | 'upcoming' | 'expiring' | 'expired';
export interface FollowUpBadge { kind: FollowUpKind; /** days late (overdue), days until the follow-up (upcoming) or until the end (expiring) */ days: number }

/**
 * The most urgent thing about an open quote, in this order: expired (past its validity), overdue / due today (the follow-up day), expiring (ends within `expiringDays`),
 * upcoming (a follow-up day in the future), none. A closed quote (converted or lost) has nothing to follow.
 */
export const followUpBadge = (q: Pick<Quote, 'status' | 'validUntil' | 'followUpAt'> & Partial<Pick<Quote, 'source'>>, today: IsoDate, expiringDays = 3): FollowUpBadge => {
  if (!isOpenQuote(q.status)) return { kind: 'none', days: 0 };
  const validUntil = q.source === 'contact' ? undefined : q.validUntil;
  if (validUntil && validUntil < today) return { kind: 'expired', days: diffDays(today, validUntil) };
  if (q.followUpAt) {
    const late = diffDays(today, q.followUpAt);
    if (late > 0) return { kind: 'overdue', days: late };
    if (late === 0) return { kind: 'today', days: 0 };
  }
  if (validUntil) {
    const left = diffDays(validUntil, today);
    if (left <= expiringDays) return { kind: 'expiring', days: left };
  }
  if (q.followUpAt) return { kind: 'upcoming', days: diffDays(q.followUpAt, today) };
  return { kind: 'none', days: 0 };
};

/** the same rules the server checks before a contact is logged (R3): the next follow-up day is today..today+90 and the note at most 300 characters */
export const contactErrors = (nextFollowUp: IsoDate | '', note: string, today: IsoDate): ('nextFollowUp' | 'note')[] => {
  const out: ('nextFollowUp' | 'note')[] = [];
  if (nextFollowUp && (nextFollowUp < today || diffDays(nextFollowUp, today) > FOLLOW_UP_MAX_DAYS)) out.push('nextFollowUp');
  if (note.trim().length > NOTE_MAX) out.push('note');
  return out;
};

/** R4: the new validity must be from the creation day to 180 days after it (an expired quote may be extended) */
export const validityError = (validUntil: IsoDate, createdDay: IsoDate): boolean =>
  !validUntil || validUntil < createdDay || diffDays(validUntil, createdDay) > VALIDITY_MAX_DAYS;

/** R9: a reminder may go while the quote is open and below the limit of the settings */
export const canRemind = (q: Pick<Quote, 'status' | 'remindersSent'> & Partial<Pick<Quote, 'source'>>, max: number): boolean => q.source !== 'contact' && isOpenQuote(q.status) && (q.remindersSent ?? 0) < max;

/* ---------- the win / loss report ---------- */

export interface WinLossTotals {
  created: number; converted: number; lost: number; open: number; expired: number; winRatePct: number; convertedValue: number; lostValue: number; avgDaysToConvert: number;
}
export interface WinLossReason { code: string; ar: string; en: string; count: number; value: number; pct: number }
export interface WinLossSource { source: string; created: number; converted: number; lost: number; winRatePct: number }
export interface WinLossMonth { month: string; created: number; converted: number; lost: number; winRatePct: number }
export interface WinLoss { from: IsoDate; to: IsoDate; totals: WinLossTotals; byReason: WinLossReason[]; bySource: WinLossSource[]; byMonth: WinLossMonth[] }

/** `converted / (converted + lost)` in percent with one decimal; the open quotes do not count and an empty cohort is 0 (spec 22 R14) */
export const winRatePct = (converted: number, lost: number): number => (converted + lost === 0 ? 0 : Math.round((converted / (converted + lost)) * 1000) / 10);

/** the range filter of the report: the last six months by default, at most 731 days */
export const WIN_LOSS_MAX_DAYS = 731;
export const defaultWinLossRange = (today: IsoDate): { from: IsoDate; to: IsoDate } => {
  const d = new Date(today + 'T00:00:00');
  d.setMonth(d.getMonth() - 6);
  return { from: d.toLocaleDateString('sv-SE'), to: today };
};
export const winLossRangeOk = (from: IsoDate, to: IsoDate): boolean => !!from && !!to && from <= to && diffDays(to, from) < WIN_LOSS_MAX_DAYS;

/* ---------- the quote settings (the `quotes` section of the settings document) ---------- */

/** days a new quote holds, days to the first follow-up (and between contacts), the «expiring soon» window and the reminder limit of one quote */
export interface QuoteSettings { validDays: number; followupDays: number; expiringDays: number; reminderMax: number }
export const DEFAULT_QUOTE_SETTINGS: QuoteSettings = { validDays: 14, followupDays: 2, expiringDays: 3, reminderMax: 2 };

/** the rules the server checks (`Settings.QuotesInvalid` failedRules): validity 1..90, follow-up 1..30, expiring 0..14, reminders 0..5, all whole numbers */
export const quoteSettingsErrors = (s: QuoteSettings): ('quoteValidDays' | 'quoteFollowupDays' | 'quoteExpiringDays' | 'quoteReminderMax')[] => {
  const out: ('quoteValidDays' | 'quoteFollowupDays' | 'quoteExpiringDays' | 'quoteReminderMax')[] = [];
  const within = (v: number, lo: number, hi: number): boolean => Number.isInteger(v) && v >= lo && v <= hi;
  if (!within(s.validDays, 1, 90)) out.push('quoteValidDays');
  if (!within(s.followupDays, 1, 30)) out.push('quoteFollowupDays');
  if (!within(s.expiringDays, 0, 14)) out.push('quoteExpiringDays');
  if (!within(s.reminderMax, 0, 5)) out.push('quoteReminderMax');
  return out;
};
