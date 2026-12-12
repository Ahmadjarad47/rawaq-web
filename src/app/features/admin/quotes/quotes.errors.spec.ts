import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18n } from '../../../core/i18n/i18n.service';
import { ApiError } from '../../../data/http/api-client';
import { CRM_ERR_MESSAGES } from '../../../data/http/crm.errors';
import { MESSAGES as MESSAGING_MESSAGES } from '../messages/messages.i18n';
import { FOLLOWUP_MESSAGES } from './quotes.followup.i18n';
import { quoteFollowErrorText } from './quotes.errors';

const err = (status: number, code: string, body: object = {}) => new ApiError(status, code, 't', 'تفصيل الخادم', { code, ...body });

describe('quoteFollowErrorText', () => {
  let i18n: I18n;
  beforeEach(() => {
    TestBed.configureTestingModule({});
    i18n = TestBed.inject(I18n);
    i18n.add(CRM_ERR_MESSAGES); i18n.add(MESSAGING_MESSAGES); i18n.add(FOLLOWUP_MESSAGES);
    i18n.lang.set('en');
  });

  it('the new Quote codes have their own words', () => {
    expect(quoteFollowErrorText(err(409, 'Quote.Closed'), i18n)).toContain('closed');
    expect(quoteFollowErrorText(err(409, 'Quote.ReminderLimit'), i18n)).toContain('reminder limit');
    expect(quoteFollowErrorText(err(400, 'Quote.LostReasonRequired'), i18n)).toBe('Pick a loss reason');
    expect(quoteFollowErrorText(err(422, 'Quote.LostReasonUnknown'), i18n)).toContain('unknown or switched off');
  });
  it('a bad follow-up names the rules that failed; unknown rules fall back to the general text', () => {
    expect(quoteFollowErrorText(err(400, 'Quote.FollowUpInvalid', { failedRules: ['nextFollowUp', 'note'] }), i18n)).toBe('The follow-up day is from today up to 90 days · The note is at most 300 characters');
    expect(quoteFollowErrorText(err(400, 'Quote.FollowUpInvalid', { failedRules: ['validUntil'] }), i18n)).toContain('creation day');
    expect(quoteFollowErrorText(err(400, 'Quote.FollowUpInvalid', { failedRules: ['mystery'] }), i18n)).toBe('The follow-up data is not valid');
  });
  it('the reminder failures of part 18 come from the messaging texts, the rest from the CRM texts or the server detail', () => {
    expect(quoteFollowErrorText(err(409, 'Message.TemplateInactive'), i18n)).toBe('This template is turned off');
    expect(quoteFollowErrorText(err(422, 'Message.InvalidPhone'), i18n)).toBe('The phone number is not valid for WhatsApp');
    expect(quoteFollowErrorText(err(409, 'Quote.AlreadyConverted'), i18n)).toContain('already converted');
    expect(quoteFollowErrorText(err(412, 'Concurrency.Stale'), i18n)).toBe(i18n.t('crm.err.stale'));
    expect(quoteFollowErrorText(err(500, 'Boom'), i18n)).toBe('تفصيل الخادم');
  });
});
