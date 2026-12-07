import { I18n } from '../../../core/i18n/i18n.service';
import { ApiError } from '../../../data/http/api-client';

/** `failedRules` of a 400 problem+json (sizes: range/order/preset/count, contact: phone/whatsapp/email) */
export const failedRulesOf = (e: unknown): string[] => {
  const b = ApiError.from(e).body as { failedRules?: unknown } | undefined;
  return Array.isArray(b?.failedRules) ? (b.failedRules as unknown[]).map(String) : [];
};

/** `usage:[{source,n}]` of a 409 protected delete (empty when the error is something else) */
export const usageOf = (e: unknown): { source: string; n: number }[] => {
  const a = ApiError.from(e);
  const u = a.status === 409 ? (a.body as { usage?: unknown } | undefined)?.usage : undefined;
  return Array.isArray(u) ? (u as { source: string; n: number }[]) : [];
};

/** user-facing text of an API failure: stale version and network get our own words, everything else is the server's Arabic detail */
export const setupErrorText = (e: unknown, i18n: I18n): string => {
  const a = ApiError.from(e);
  if (a.status === 412) return i18n.t('setup.err.stale');
  if (a.status === 0) return i18n.t('setup.err.network');
  if (a.status === 403) return i18n.t('setup.err.forbidden');
  return a.detail || a.title || a.message;
};

/** the "used in" label of one usage source (`products`, `check-items`, ...); unknown sources fall back to "source n" */
export const usageLabel = (i18n: I18n, source: string, n: number): string => {
  const alias: Record<string, string> = { 'check-items': 'checks', 'site-projects': 'projects', 'stock-items': 'stock', 'inspection-results': 'inspections' };
  const key = 'setup.use.' + (alias[source] ?? source);
  const s = i18n.t(key, { n });
  return s === key ? `${source} ${n}` : s;
};
