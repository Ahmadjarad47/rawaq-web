import { I18n } from '../../../core/i18n/i18n.service';
import { ApiError } from '../../../data/http/api-client';
import { crmErrorText } from '../../../data/http/crm.errors';
import { failedRulesOf } from '../setup/setup.errors';
import { messagingErrorText } from '../messages/messaging.errors';

/**
 * user-facing text of a failure of a quote follow-up command (part 22): the new `Quote.*` codes have their own words, a bad follow-up date names the failed rule,
 * the message codes of the reminder (`Message.*`) come from the messaging texts, everything else from the CRM / quotes texts.
 */
export const quoteFollowErrorText = (e: unknown, i18n: I18n): string => {
  const a = ApiError.from(e);
  const key = 'qfu.errc.' + a.code;
  if (a.code === 'Quote.FollowUpInvalid') {
    const rules = failedRulesOf(e).map((r) => i18n.t('qfu.err.' + r)).filter((t, i) => t !== 'qfu.err.' + failedRulesOf(e)[i]);
    return rules.length ? rules.join(' · ') : i18n.t(key);
  }
  const t = i18n.t(key);
  if (t !== key) return t;
  if (a.code.startsWith('Message.') || a.code.startsWith('MessageTemplate.')) return messagingErrorText(e, i18n);
  return crmErrorText(e, i18n);
};
