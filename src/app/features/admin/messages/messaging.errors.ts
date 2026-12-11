import { I18n } from '../../../core/i18n/i18n.service';
import { ApiError } from '../../../data/http/api-client';
import { setupErrorText } from '../setup/setup.errors';

/** user-facing text of a part-18 failure: the known problem codes get ar/en text, stale/network/forbidden use the shared words, the rest is the server's detail */
export const messagingErrorText = (e: unknown, i18n: I18n): string => {
  const a = ApiError.from(e);
  const k = 'msg.err.' + a.code;
  const t = i18n.t(k);
  if (t !== k) return t;
  if (a.status === 409 && !a.detail) return i18n.t('msg.err.Message.InvalidTransition');
  return setupErrorText(e, i18n);
};
