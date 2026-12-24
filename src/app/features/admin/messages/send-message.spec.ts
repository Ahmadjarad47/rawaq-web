import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { ApiError } from '../../../data/http/api-client';
import { MessagingApi } from '../../../data/http/messaging.api';
import { MessageDetail } from '../../../domain/messaging/messaging';
import { SendMessage, SendMessageData } from './send-message';

const detail = { id: 'm1', status: 'queued', channel: 'manual', toName: 'Sara', body: 'مرحبا سارة', waLink: 'https://wa.me/1', version: '2', lang: 'ar' } as unknown as MessageDetail;
type Dialog = { text: { set(v: string): void }; subject: { set(v: string): void }; cancel(m: MessageDetail): Promise<void>; error(): string; message(): MessageDetail | null; create(): Promise<void>; markSent(m: MessageDetail): Promise<void>; close(): void };

describe('SendMessage dialog', () => {
  const api = { send: vi.fn(), message: vi.fn(), markSent: vi.fn(), cancel: vi.fn() };
  const close = vi.fn();
  const toast = { show: vi.fn() };
  const make = (data: SendMessageData): Dialog => {
    TestBed.configureTestingModule({ providers: [
      { provide: MAT_DIALOG_DATA, useValue: data }, { provide: MatDialogRef, useValue: { close } }, { provide: MessagingApi, useValue: api }, { provide: Toast, useValue: toast }, I18n,
    ] });
    return TestBed.runInInjectionContext(() => new SendMessage()) as unknown as Dialog;
  };
  beforeEach(() => {
    Object.values(api).forEach((m) => m.mockReset()); close.mockReset(); toast.show.mockReset();
    api.send.mockResolvedValue({ id: 'm1', channel: 'manual', status: 'queued', waLink: 'https://wa.me/1' });
    api.message.mockResolvedValue(detail);
  });

  it('asks for the text first (nothing is created without it), then creates the message from the template + vars and loads the rendered text', async () => {
    const d = make({ templateCode: 'general', customerId: 'c1', textVar: 'text', vars: { customerName: 'Sara' }, subjectType: 'customer', subjectId: 'c1' });
    await d.create();
    expect(api.send).not.toHaveBeenCalled();
    expect(d.error()).not.toBe('');
    d.text.set('  your door is ready ');
    await d.create();
    expect(api.send).toHaveBeenCalledWith({ templateCode: 'general', customerId: 'c1', vars: { customerName: 'Sara', text: 'your door is ready' }, subjectType: 'customer', subjectId: 'c1' });
    expect(api.message).toHaveBeenCalledWith('m1');
    expect(d.message()?.body).toBe('مرحبا سارة');
  });

  it('an e-mail asks the server for the e-mail channel with the typed subject, and can be cancelled before it leaves', async () => {
    api.message.mockResolvedValue({ ...detail, channel: 'email', waLink: null });
    api.cancel.mockResolvedValue({ ...detail, channel: 'email', status: 'cancelled' });
    const d = make({ templateCode: 'general', customerId: 'c1', textVar: 'text', channel: 'email' });
    d.text.set('hi'); d.subject.set(' Handles ');
    await d.create();
    expect(api.send).toHaveBeenCalledWith({ templateCode: 'general', customerId: 'c1', vars: { text: 'hi' }, channel: 'email', emailSubject: 'Handles' });
    await d.cancel(d.message()!);
    expect(api.cancel).toHaveBeenCalledWith('m1', '2');
    expect(close).toHaveBeenCalledWith({ id: 'm1', status: 'cancelled' });
  });

  it('a template that needs no typing creates the message at once', async () => {
    make({ templateCode: 'quote.sent', to: { name: 'X', phone: '+965' }, vars: { no: 'Q-1' } });
    await vi.waitFor(() => expect(api.send).toHaveBeenCalledTimes(1));
    expect(api.send.mock.calls[0][0]).toMatchObject({ templateCode: 'quote.sent', to: { name: 'X', phone: '+965' } });
  });

  it('"Mark sent" sends the version read with the message and closes with the result', async () => {
    const d = make({ templateCode: 'general', customerId: 'c1', textVar: 'text' });
    d.text.set('hi');
    await d.create();
    api.markSent.mockResolvedValue({ ...detail, status: 'sent' });
    await d.markSent(d.message()!);
    expect(api.markSent).toHaveBeenCalledWith('m1', '2');
    expect(close).toHaveBeenCalledWith({ id: 'm1', status: 'sent' });
  });

  it('closing before "Mark sent" leaves the message queued and still reports it', async () => {
    const d = make({ templateCode: 'general', customerId: 'c1', textVar: 'text' });
    d.text.set('hi');
    await d.create();
    d.close();
    expect(close).toHaveBeenCalledWith({ id: 'm1', status: 'queued' });
  });

  it('a server error (invalid phone) is shown and nothing is created', async () => {
    api.send.mockRejectedValue(new ApiError(422, 'Message.InvalidPhone', 't', 'bad phone'));
    const d = make({ templateCode: 'general', customerId: 'c1', textVar: 'text' });
    d.text.set('hi');
    await d.create();
    expect(d.error()).not.toBe('');
    expect(d.message()).toBeNull();
  });
});
