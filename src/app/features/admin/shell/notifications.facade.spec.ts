import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18n } from '../../../core/i18n/i18n.service';
import { MessagingApi } from '../../../data/http/messaging.api';
import { AppNotification, LiveNotificationFrame } from '../../../domain/messaging/messaging';
import { NotificationBell } from './notification-bell';
import { NotificationsFacade } from './notifications.facade';

const note = (id: string, over: Partial<AppNotification> = {}): AppNotification => ({
  id, kind: 'k', severity: 'info', title: { ar: 'ع' + id, en: 'T' + id }, body: { ar: '', en: '' }, link: null, subjectType: null, subjectId: null, createdAt: '2026-12-01T10:00:00Z', read: false, ...over,
});
const frame = (id: string, eventId = 'ev-' + id): LiveNotificationFrame => ({
  eventId, id, data: { id, kind: 'stock.low', severity: 'warn', title: { ar: 'ع', en: 'Low stock' }, body: { ar: 'ب', en: 'b' }, link: '/admin/stock', createdAt: '2026-12-01T10:00:00Z' },
});

describe('NotificationsFacade', () => {
  const api = {
    unreadCount: vi.fn(), notifications: vi.fn(), markRead: vi.fn(), markAllRead: vi.fn(),
  };
  let f: NotificationsFacade;
  beforeEach(() => {
    Object.values(api).forEach((m) => m.mockReset());
    api.unreadCount.mockResolvedValue(3);
    api.notifications.mockResolvedValue({ items: [note('a'), note('b', { read: true })], page: 1, pageSize: 10, total: 2 });
    api.markRead.mockResolvedValue(undefined); api.markAllRead.mockResolvedValue(undefined);
    TestBed.configureTestingModule({ providers: [{ provide: MessagingApi, useValue: api }] });
    f = TestBed.inject(NotificationsFacade);
  });

  it('init reads the unread count once; the badge caps at 99+', async () => {
    await f.init(); await f.init();
    expect(api.unreadCount).toHaveBeenCalledTimes(1);
    expect(f.count()).toBe(3);
    expect(f.badge()).toBe('3');
    f.count.set(150);
    expect(f.badge()).toBe('99+');
  });

  it('loadList fills the latest 10 (page size 10) and refreshes the count', async () => {
    await f.loadList();
    expect(api.notifications).toHaveBeenCalledWith({ pageSize: 10 });
    expect(f.items().map((n) => n.id)).toEqual(['a', 'b']);
    expect(f.count()).toBe(3);
  });

  it('a live frame goes on top, bumps the count and is returned once; the same eventId or id is ignored', () => {
    f.count.set(1);
    const first = f.receive([frame('n1')]);
    expect(first.map((n) => n.id)).toEqual(['n1']);
    expect(f.items()[0].severity).toBe('warn');
    expect(f.items()[0].read).toBe(false);
    expect(f.count()).toBe(2);
    expect(f.receive([frame('n1')])).toEqual([]);                 // replay of the same event
    expect(f.receive([frame('n1', 'other-event')])).toEqual([]);  // same notification, new event id
    expect(f.receive([frame('n2')]).map((n) => n.id)).toEqual(['n2']);
    expect(f.items().map((n) => n.id)).toEqual(['n2', 'n1']);
    expect(f.count()).toBe(3);
  });

  it('keeps only 10 in the bell however many arrive', () => {
    f.receive(Array.from({ length: 14 }, (_, i) => frame('x' + i)));
    expect(f.items()).toHaveLength(10);
    expect(f.items()[0].id).toBe('x13');
  });

  it('markRead is optimistic (dot off, count down, never below 0) and calls the API once', async () => {
    await f.loadList();
    f.count.set(1);
    await f.markRead(f.items()[0]);
    expect(f.items()[0].read).toBe(true);
    expect(f.count()).toBe(0);
    expect(api.markRead).toHaveBeenCalledWith('a');
    await f.markRead(f.items()[0]); // already read: no second call
    expect(api.markRead).toHaveBeenCalledTimes(1);
  });

  it('markAllRead clears the dots and the badge', async () => {
    await f.loadList();
    await f.markAllRead();
    expect(f.items().every((n) => n.read)).toBe(true);
    expect(api.markAllRead).toHaveBeenCalledTimes(1);
  });

  it('a failed mark-read re-reads the list instead of leaving a wrong dot', async () => {
    await f.loadList();
    api.markRead.mockRejectedValue(new Error('x'));
    api.notifications.mockClear();
    await f.markRead(f.items()[0]);
    expect(api.notifications).toHaveBeenCalled();
  });
});

describe('NotificationBell navigation', () => {
  it('opens an in-app link through the router and marks it read; an absolute link opens a new tab', async () => {
    const navigateByUrl = vi.fn(async () => true);
    const markRead = vi.fn(async () => undefined);
    TestBed.configureTestingModule({ providers: [
      { provide: NotificationsFacade, useValue: { enabled: true, markRead } }, { provide: Router, useValue: { navigateByUrl } }, I18n,
    ] });
    const bell = TestBed.runInInjectionContext(() => new NotificationBell()) as unknown as { open(n: AppNotification): Promise<void> };
    await bell.open(note('1', { link: '/admin/orders?open=7' }));
    expect(navigateByUrl).toHaveBeenCalledWith('/admin/orders?open=7');
    expect(markRead).toHaveBeenCalledTimes(1);
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await bell.open(note('2', { link: 'https://example.com/x' }));
    expect(open).toHaveBeenCalledWith('https://example.com/x', '_blank', 'noopener');
    navigateByUrl.mockClear();
    await bell.open(note('3', { link: null }));
    expect(navigateByUrl).not.toHaveBeenCalled();
    open.mockRestore();
  });
});
