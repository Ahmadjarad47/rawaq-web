import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../data/http/api-client';
import { AuthService } from './auth/auth.service';
import { LIVE_HANDLERS, LIVE_SOURCE_FACTORY, LIVE_TIMING, LiveEvents, LiveHandlers, LiveSource } from './live-events.service';

class FakeSource implements LiveSource {
  static all: FakeSource[] = [];
  onerror: ((e: Event) => void) | null = null;
  onopen: ((e: Event) => void) | null = null;
  closed = false;
  private readonly listeners = new Map<string, Array<(e: MessageEvent) => void>>();
  constructor(readonly url: string) { FakeSource.all.push(this); }
  addEventListener(t: string, fn: (e: MessageEvent) => void): void { this.listeners.set(t, [...(this.listeners.get(t) ?? []), fn]); }
  close(): void { this.closed = true; }
  emit(type: string, data: unknown, lastEventId = ''): void {
    for (const fn of this.listeners.get(type) ?? []) fn({ data: JSON.stringify(data), lastEventId } as MessageEvent);
  }
  fail(): void { this.onerror?.(new Event('error')); }
}

describe('LiveEvents', () => {
  const loggedIn = signal(true);
  const sessionId = signal<string | null>('s-me');
  const auth = { isLoggedIn: loggedIn, mustChangePassword: signal(false), currentSessionId: sessionId, expireSession: vi.fn() };
  const post = vi.fn();
  const navigate = vi.fn();
  const handlers = { topics: { orders: vi.fn(), quotes: vi.fn(), lookups: vi.fn() }, activity: vi.fn(), notification: vi.fn(), reset: vi.fn() } satisfies LiveHandlers;
  let live: LiveEvents;
  let tickets = 0;

  /** lets the awaited ticket request resolve and the source get created */
  const settle = async (): Promise<void> => { await vi.advanceTimersByTimeAsync(0); };
  const last = (): FakeSource => FakeSource.all[FakeSource.all.length - 1];
  const ids = (call: unknown[]): string[] => (call[0] as Array<{ id: string }>).map((e) => e.id);

  beforeEach(() => {
    vi.useFakeTimers();
    FakeSource.all = [];
    tickets = 0;
    loggedIn.set(true); sessionId.set('s-me');
    auth.expireSession.mockReset(); navigate.mockReset(); post.mockReset();
    Object.values(handlers.topics).forEach((f) => f.mockReset()); handlers.activity.mockReset(); handlers.notification.mockReset(); handlers.reset.mockReset();
    post.mockImplementation(async () => ({ ticket: 't' + ++tickets }));
    TestBed.configureTestingModule({
      providers: [
        LiveEvents,
        { provide: AuthService, useValue: auth },
        { provide: ApiClient, useValue: { post } },
        { provide: Router, useValue: { navigate } },
        { provide: LIVE_HANDLERS, useValue: handlers },
        { provide: LIVE_SOURCE_FACTORY, useValue: (url: string) => new FakeSource(url) },
        { provide: LIVE_TIMING, useValue: { debounceMs: 300, minBackoffMs: 1000, maxBackoffMs: 30000 } },
      ],
    });
    live = TestBed.inject(LiveEvents);
  });
  afterEach(() => { live.stop(); vi.useRealTimers(); });

  it('asks for an events ticket and opens the stream with it', async () => {
    live.start();
    await settle();
    expect(post).toHaveBeenCalledWith('/events/ticket', { scope: 'events' });
    expect(last().url).toBe('/api/v1/events/stream?ticket=t1');
  });

  it('on error closes the source and reconnects with a FRESH ticket and the last event id (backoff 1s, 2s, ... capped at 30s)', async () => {
    live.start();
    await settle();
    const first = last();
    first.emit('change', { topic: 'orders', id: 'o1', action: 'updated' }, '17-1');
    first.emit('ping', {}, '17-2');
    first.fail();
    expect(first.closed).toBe(true);
    await vi.advanceTimersByTimeAsync(999);
    expect(FakeSource.all).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeSource.all).toHaveLength(2);
    expect(last().url).toBe('/api/v1/events/stream?ticket=t2&lastEventId=17-2');

    last().fail(); // no open in between: the backoff doubles
    await vi.advanceTimersByTimeAsync(1999);
    expect(FakeSource.all).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(last().url).toContain('ticket=t3');

    for (let i = 0; i < 8; i++) { last().fail(); await vi.advanceTimersByTimeAsync(30000); }
    const n = FakeSource.all.length;
    last().fail();
    await vi.advanceTimersByTimeAsync(29999);
    expect(FakeSource.all).toHaveLength(n);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeSource.all).toHaveLength(n + 1);
  });

  it('resets the backoff once a connection opens', async () => {
    live.start();
    await settle();
    last().fail();
    await vi.advanceTimersByTimeAsync(1000);
    last().fail();
    await vi.advanceTimersByTimeAsync(2000);
    last().onopen?.(new Event('open'));
    last().fail();
    await vi.advanceTimersByTimeAsync(1000);
    expect(FakeSource.all).toHaveLength(4);
  });

  it('retries the ticket request itself when it fails', async () => {
    post.mockRejectedValueOnce(new Error('offline'));
    live.start();
    await settle();
    expect(FakeSource.all).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect(FakeSource.all).toHaveLength(1);
  });

  it('coalesces a burst of one topic into ONE handler call after the debounce window', async () => {
    live.start();
    await settle();
    const s = last();
    s.emit('change', { topic: 'orders', id: 'a', action: 'updated' }, '1-0');
    await vi.advanceTimersByTimeAsync(200);
    s.emit('change', { topic: 'orders', id: 'b', action: 'created' }, '1-1');
    s.emit('change', { topic: 'quotes', id: 'q', action: 'created' }, '1-2');
    await vi.advanceTimersByTimeAsync(99);
    expect(handlers.topics.orders).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(handlers.topics.orders).toHaveBeenCalledTimes(1);
    expect(ids(handlers.topics.orders.mock.calls[0])).toEqual(['a', 'b']);
    await vi.advanceTimersByTimeAsync(200);
    expect(handlers.topics.quotes).toHaveBeenCalledTimes(1); // each topic has its own window
    s.emit('change', { topic: 'orders', id: 'c', action: 'deleted' });
    await vi.advanceTimersByTimeAsync(300);
    expect(handlers.topics.orders).toHaveBeenCalledTimes(2); // a new window after the first closed
  });

  it('maps topics to their own handler and ignores unknown topics and ping', async () => {
    live.start();
    await settle();
    last().emit('change', { topic: 'lookups', id: 'x', action: 'updated' });
    last().emit('change', { topic: 'made-up', id: 'x', action: 'updated' });
    last().emit('ping', {});
    await vi.advanceTimersByTimeAsync(300);
    expect(handlers.topics.lookups).toHaveBeenCalledTimes(1);
    expect(handlers.topics.orders).not.toHaveBeenCalled();
    expect(handlers.topics.quotes).not.toHaveBeenCalled();
    expect(handlers.reset).not.toHaveBeenCalled();
  });

  it('routes activity frames to the activity handler (debounced, ids kept)', async () => {
    live.start();
    await settle();
    last().emit('activity', { id: 'a1', topic: 'activities', action: 'created' });
    last().emit('activity', { id: 'a2', topic: 'activities', action: 'created' });
    await vi.advanceTimersByTimeAsync(300);
    expect(handlers.activity).toHaveBeenCalledTimes(1);
    expect(ids(handlers.activity.mock.calls[0])).toEqual(['a1', 'a2']);
  });

  it('reset re-reads everything (once per burst)', async () => {
    live.start();
    await settle();
    last().emit('reset', {});
    last().emit('reset', {});
    await vi.advanceTimersByTimeAsync(300);
    expect(handlers.reset).toHaveBeenCalledTimes(1);
  });

  it('session-revoked for my session signs out locally and goes to the login page with a reason', async () => {
    live.start();
    await settle();
    const s = last();
    s.emit('session-revoked', { sessionId: 's-me' });
    await vi.advanceTimersByTimeAsync(0);
    expect(auth.expireSession).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/admin/login'], { queryParams: { reason: 'revoked' } });
    expect(s.closed).toBe(true);
    expect(live.active).toBe(false);
  });

  it('session-revoked with a null session id (all sessions) signs out too', async () => {
    live.start();
    await settle();
    last().emit('session-revoked', { sessionId: null });
    await vi.advanceTimersByTimeAsync(0);
    expect(auth.expireSession).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalled();
  });

  it('session-revoked for another session is ignored', async () => {
    live.start();
    await settle();
    last().emit('session-revoked', { sessionId: 's-other' });
    await vi.advanceTimersByTimeAsync(0);
    expect(auth.expireSession).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(live.active).toBe(true);
  });

  it('follows the session: opens after sign-in, closes (and stops reconnecting) after sign-out', async () => {
    TestBed.tick();
    await settle();
    expect(FakeSource.all).toHaveLength(1);
    const s = last();
    loggedIn.set(false);
    TestBed.tick();
    expect(s.closed).toBe(true);
    expect(live.active).toBe(false);
    s.fail(); // a late error after logout must not reconnect
    await vi.advanceTimersByTimeAsync(60000);
    expect(FakeSource.all).toHaveLength(1);
  });

  it('drops queued updates when stopped', async () => {
    live.start();
    await settle();
    last().emit('change', { topic: 'orders', id: 'a', action: 'updated' });
    live.stop();
    await vi.advanceTimersByTimeAsync(1000);
    expect(handlers.topics.orders).not.toHaveBeenCalled();
  });

  it('notification frames are batched into one handler call (id kept as a string, eventId and data passed through)', async () => {
    live.start();
    await settle();
    last().emit('notification', { eventId: 'e1', topic: 'notifications', id: 'n1', action: 'created', data: { id: 'n1', severity: 'warn' } });
    last().emit('notification', { eventId: 'e2', topic: 'notifications', id: 'n2', action: 'created', data: { id: 'n2', severity: 'info' } });
    await vi.advanceTimersByTimeAsync(300);
    expect(handlers.notification).toHaveBeenCalledTimes(1);
    const events = handlers.notification.mock.calls[0][0] as Array<{ id: string; eventId: string; data: { severity: string } }>;
    expect(events.map((e) => e.id)).toEqual(['n1', 'n2']);
    expect(events[0].eventId).toBe('e1');
    expect(events[0].data.severity).toBe('warn');
  });
});
