import { IsoDate, addDays, isoDate } from '../shared/dates';
import { Bi, hasWord, normalize } from './text';

export type PeriodKey = 'today' | 'yesterday' | 'this_week' | 'this_month' | 'last_month' | 'last_n_days' | 'this_year';
export interface Period { key: PeriodKey; from: IsoDate; to: IsoDate; label: Bi; days?: number; }

const lastDay = (iso: IsoDate): IsoDate => {
  const y = +iso.slice(0, 4), m = +iso.slice(5, 7);
  return new Date(y, m, 0).toLocaleDateString('sv-SE');
};

/**
 * Finds a period phrase in an English / Arabic question.
 * Weeks start on Sunday (Kuwait). Returns null when the question names no period.
 */
export const parsePeriod = (question: string, today: IsoDate): Period | null => {
  const q = normalize(question);

  // "last 30 days", "past 7 days", "آخر 30 يوم", "اخر ٣٠ يوما"
  const n = /(?:last|past|previous)\s+(\d+)\s+days?/.exec(q) ?? /(?:اخر|الاخيره?|السابقه?)\s*(\d+)\s*(?:يوما?|ايام)/.exec(q) ?? /(\d+)\s*(?:يوما?|ايام)\s*(?:الماضيه?|الاخيره?)/.exec(q);
  if (n) {
    const days = Math.max(1, Math.min(3650, +n[1]));
    return { key: 'last_n_days', days, from: addDays(today, -(days - 1)), to: today, label: { ar: `آخر ${days} يوم`, en: `Last ${days} days` } };
  }
  if (/\b(?:last|past) week\b/.test(q) || q.includes('اخر اسبوع') || q.includes('الاسبوع الماضي')) {
    return { key: 'last_n_days', days: 7, from: addDays(today, -6), to: today, label: { ar: 'آخر 7 أيام', en: 'Last 7 days' } };
  }
  if (q.includes('last month') || q.includes('الشهر الماضي') || q.includes('الشهر السابق') || q.includes('شهر ماضي')) {
    const d = new Date(today + 'T00:00:00');
    const first = new Date(d.getFullYear(), d.getMonth() - 1, 1).toLocaleDateString('sv-SE');
    return { key: 'last_month', from: first, to: lastDay(first), label: { ar: 'الشهر الماضي', en: 'Last month' } };
  }
  if (q.includes('this month') || q.includes('هذا الشهر') || q.includes('الشهر الحالي') || q.includes('الشهر الجاري') || hasWord(q, 'month') || hasWord(q, 'monthly')) {
    return { key: 'this_month', from: today.slice(0, 8) + '01', to: today, label: { ar: 'هذا الشهر', en: 'This month' } };
  }
  if (q.includes('this week') || q.includes('هذا الاسبوع') || q.includes('الاسبوع الحالي') || q.includes('الاسبوع الجاري') || hasWord(q, 'week')) {
    const dow = new Date(today + 'T00:00:00').getDay();
    return { key: 'this_week', from: addDays(today, -dow), to: today, label: { ar: 'هذا الأسبوع', en: 'This week' } };
  }
  if (q.includes('this year') || q.includes('هذه السنه') || q.includes('هذا العام') || q.includes('السنه الحاليه') || q.includes('العام الحالي') || hasWord(q, 'year') || hasWord(q, 'ytd')) {
    return { key: 'this_year', from: today.slice(0, 4) + '-01-01', to: today, label: { ar: 'هذه السنة', en: 'This year' } };
  }
  if (hasWord(q, 'yesterday') || hasWord(q, 'امس') || hasWord(q, 'البارحه')) {
    const y = isoDate(-1, new Date(today + 'T00:00:00'));
    return { key: 'yesterday', from: y, to: y, label: { ar: 'أمس', en: 'Yesterday' } };
  }
  if (hasWord(q, 'today') || hasWord(q, 'اليوم')) {
    return { key: 'today', from: today, to: today, label: { ar: 'اليوم', en: 'Today' } };
  }
  return null;
};

export const inPeriod = (date: IsoDate, p: Period | null): boolean => !p || (date >= p.from && date <= p.to);
