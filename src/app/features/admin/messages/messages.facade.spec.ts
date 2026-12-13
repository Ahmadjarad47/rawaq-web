import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../../data/http/api-client';
import { MessagingApi } from '../../../data/http/messaging.api';
import { MessageDetail, MessageRow, MessageTemplate } from '../../../domain/messaging/messaging';
import { I18n } from '../../../core/i18n/i18n.service';
import { MessagesFacade, TemplatesFacade } from './messages.facade';
import { messagingErrorText } from './messaging.errors';
import { MESSAGES } from './messages.i18n';
import { renderDraft } from '../setup/templates.page';
import { openWhatsApp } from './whatsapp';

const row = (id: string): MessageRow => ({
  id, templateCode: 'general', customerId: 'c', toName: 'Sara', toPhone: '+965', channel: 'manual', status: 'queued', lang: 'ar', preview: 'p', subjectType: null, subjectId: null,
  queuedAt: '2026-12-01T10:00:00Z', queuedByName: null, sentAt: null, waLink: null, version: '1',
});
const tpl = (code: string, version = '1'): MessageTemplate => ({
  code, ownerPart: 18, name: { ar: 'ع', en: 'e' }, bodyAr: 'a', bodyEn: 'b', emailSubjectAr: null, emailSubjectEn: null, whatsappTemplateName: null, variables: ['text'], active: true, version,
});

describe('MessagesFacade', () => {
  const api = { messages: vi.fn(), message: vi.fn(), markSent: vi.fn(), cancel: vi.fn(), retry: vi.fn(), templates: vi.fn(), saveTemplate: vi.fn() };
  beforeEach(() => {
    Object.values(api).forEach((m) => m.mockReset());
    api.messages.mockResolvedValue({ items: [row('m1')], total: 1 });
    TestBed.configureTestingModule({ providers: [{ provide: MessagingApi, useValue: api }] });
  });

  it('openList loads page 1 with the filters; a filter change goes back to page 1', async () => {
    const f = TestBed.inject(MessagesFacade);
    expect(f.loaded()).toBe(false);
    await f.openList();
    expect(f.loaded()).toBe(true);
    expect(api.messages).toHaveBeenLastCalledWith(expect.objectContaining({ status: '' }), 1, 25);
    await f.pager.setPage(2, 25);
    await f.pager.setQuery({ status: 'failed' });
    expect(api.messages).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'failed' }), 1, 25);
    expect(f.pager.rows()[0].id).toBe('m1');
  });

  it('a command sends the row version and re-reads the page', async () => {
    const f = TestBed.inject(MessagesFacade);
    api.markSent.mockResolvedValue({ id: 'm1', status: 'sent' } as MessageDetail);
    await f.openList();
    api.messages.mockClear();
    await f.markSent({ id: 'm1', version: '7' });
    expect(api.markSent).toHaveBeenCalledWith('m1', '7');
    expect(api.messages).toHaveBeenCalledTimes(1);
  });

  it('a 409 invalid transition re-reads the page and rejects with the error', async () => {
    const f = TestBed.inject(MessagesFacade);
    await f.openList();
    api.cancel.mockRejectedValue(new ApiError(409, 'Message.InvalidTransition', 't', 'd'));
    api.messages.mockClear();
    await expect(f.cancel({ id: 'm1', version: '1' })).rejects.toMatchObject({ code: 'Message.InvalidTransition' });
    expect(api.messages).toHaveBeenCalled();
  });

  it('templates: loaded once, saved with If-Match, the answer replaces the stored one; 412 re-reads', async () => {
    api.templates.mockResolvedValue([tpl('general'), tpl('other')]);
    const f = TestBed.inject(TemplatesFacade);
    await f.load(); await f.load();
    expect(api.templates).toHaveBeenCalledTimes(1);
    api.saveTemplate.mockResolvedValue({ ...tpl('general', '2'), bodyAr: 'new' });
    await f.save(f.byCode('general')!, { bodyAr: 'new', bodyEn: 'b', active: true });
    expect(api.saveTemplate).toHaveBeenCalledWith('general', expect.objectContaining({ bodyAr: 'new' }), '1');
    expect(f.byCode('general')!.bodyAr).toBe('new');
    api.saveTemplate.mockRejectedValue(new ApiError(412, 'Http.412', 't', 'd'));
    api.templates.mockClear();
    await expect(f.save(f.byCode('general')!, { bodyAr: 'x', bodyEn: 'b', active: true })).rejects.toBeInstanceOf(ApiError);
    expect(api.templates).toHaveBeenCalledTimes(1);
  });
});

describe('messaging helpers', () => {
  it('messagingErrorText maps problem codes to ar/en text and falls back to the server detail', () => {
    const i18n = TestBed.inject(I18n);
    i18n.add(MESSAGES);
    i18n.lang.set('en');
    expect(messagingErrorText(new ApiError(422, 'Message.InvalidPhone', 't', 'bad'), i18n)).toBe('The phone number is not valid for WhatsApp');
    i18n.lang.set('ar');
    expect(messagingErrorText(new ApiError(409, 'Message.InvalidTransition', 't', ''), i18n)).toContain('لا يمكن');
    expect(messagingErrorText(new ApiError(500, 'X.Y', 'title', 'server detail'), i18n)).toBe('server detail');
  });

  it('renderDraft marks known variables and leaves unknown ones visible', () => {
    expect(renderDraft('Hi {customerName} {foo}', ['customerName'])).toBe('Hi ‹customerName› {foo}');
  });

  it('every ar key has an en twin (and the other way round)', () => {
    expect(Object.keys(MESSAGES.ar).sort()).toEqual(Object.keys(MESSAGES.en).sort());
  });

  it('openWhatsApp opens a string link at once; with a promise it opens the tab first, then points it at the link; no link -> false', async () => {
    const tab = { opener: 'x', location: { href: '' }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    expect(await openWhatsApp('https://wa.me/1')).toBe(true);
    expect(open).toHaveBeenLastCalledWith('https://wa.me/1', '_blank', 'noopener');
    expect(await openWhatsApp(Promise.resolve('https://wa.me/2'))).toBe(true);
    expect(open).toHaveBeenLastCalledWith('about:blank', '_blank');
    expect(tab.location.href).toBe('https://wa.me/2');
    expect(await openWhatsApp(Promise.resolve(null))).toBe(false);
    expect(tab.close).toHaveBeenCalled();
    expect(await openWhatsApp(null)).toBe(false);
    open.mockRestore();
  });
});
