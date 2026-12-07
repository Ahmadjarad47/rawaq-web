import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Subject } from 'rxjs';
import { PAGES } from '../../domain/analytics/analytics';
import { SiteTracker, deviceOf, newSessionId, pageOf, privacyOptOut, sourceOf, stepOf } from './site-tracker';

describe('tracker mapping', () => {
  it('routes map to PAGES; /admin and unknown routes are not tracked', () => {
    expect(pageOf('/')).toBe('home');
    expect(pageOf('')).toBe('home');
    expect(pageOf('/doors')).toBe('doors');
    expect(pageOf('/doors/pvc-plain?color=oak')).toBe('door');
    expect(pageOf('/configurator#top')).toBe('configurator');
    expect(pageOf('/projects')).toBe('projects');
    expect(pageOf('/about')).toBe('about');
    expect(pageOf('/contact/')).toBe('contact');
    expect(pageOf('/quote')).toBe('quote');
    expect(pageOf('/admin')).toBeNull();
    expect(pageOf('/admin/orders?view=board')).toBeNull();
    expect(pageOf('/dev/renders')).toBeNull();
    for (const p of PAGES) expect(['home', 'doors', 'door', 'configurator', 'projects', 'about', 'contact', 'quote']).toContain(p);
  });
  it('funnel steps follow the page', () => {
    expect(stepOf('home')).toBe('visit');
    expect(stepOf('projects')).toBe('visit');
    expect(stepOf('doors')).toBe('catalog');
    expect(stepOf('door')).toBe('catalog');
    expect(stepOf('configurator')).toBe('configurator');
    expect(stepOf('quote')).toBe('quote');
  });
  it('source: utm_source first, then the referrer host; own site / none = direct; other sites = referral', () => {
    expect(sourceOf('?utm_source=Instagram', '', 'rawaq.test')).toBe('instagram');
    expect(sourceOf('?utm_source=ig', 'https://google.com/', 'rawaq.test')).toBe('instagram');
    expect(sourceOf('?utm_source=newsletter', '', 'rawaq.test')).toBe('referral');
    expect(sourceOf('', 'https://www.google.com.kw/search?q=x', 'rawaq.test')).toBe('google');
    expect(sourceOf('', 'https://l.instagram.com/?u=x', 'rawaq.test')).toBe('instagram');
    expect(sourceOf('', 'https://wa.me/965', 'rawaq.test')).toBe('whatsapp');
    expect(sourceOf('', 'https://www.tiktok.com/@x', 'rawaq.test')).toBe('tiktok');
    expect(sourceOf('', 'https://blog.example.org/post', 'rawaq.test')).toBe('referral');
    expect(sourceOf('', 'https://rawaq.test/doors', 'rawaq.test')).toBe('direct');
    expect(sourceOf('', '', 'rawaq.test')).toBe('direct');
    expect(sourceOf('', 'not a url', 'rawaq.test')).toBe('direct');
  });
  it('device from the user agent, else the viewport', () => {
    expect(deviceOf(390, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Mobile/15E148')).toBe('mobile');
    expect(deviceOf(412, 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari')).toBe('mobile');
    expect(deviceOf(820, 'Mozilla/5.0 (iPad; CPU OS 17_0)')).toBe('tablet');
    expect(deviceOf(800, 'Mozilla/5.0 (Linux; Android 13; SM-X700) Chrome/120 Safari')).toBe('tablet');
    expect(deviceOf(1440, 'Mozilla/5.0 (Windows NT 10.0) Chrome/120')).toBe('desktop');
    expect(deviceOf(600, 'Mozilla/5.0 (Windows NT 10.0) Chrome/120')).toBe('mobile');
  });
  it('Do Not Track and Global Privacy Control opt out', () => {
    expect(privacyOptOut({ doNotTrack: '1' })).toBe(true);
    expect(privacyOptOut({ globalPrivacyControl: true })).toBe(true);
    expect(privacyOptOut({ doNotTrack: null })).toBe(false);
    expect(privacyOptOut({ doNotTrack: '0', globalPrivacyControl: false })).toBe(false);
    expect(privacyOptOut(undefined)).toBe(false);
  });
  it('a session id is 22 base64url characters and different every time', () => {
    const a = newSessionId();
    expect(a).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(newSessionId()).not.toBe(a);
  });
});

describe('SiteTracker', () => {
  let events: Subject<unknown>;
  let beacon: ReturnType<typeof vi.fn>;
  const setup = (platform: 'browser' | 'server' = 'browser') => {
    events = new Subject();
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: { events } }, { provide: PLATFORM_ID, useValue: platform }] });
    const t = TestBed.inject(SiteTracker);
    t.start();
    return t;
  };
  const go = (url: string) => events.next(new NavigationEnd(1, url, url));
  const sent = () => beacon.mock.calls.map((c) => ({ url: c[0] as string, body: JSON.parse(c[1] as string) }));

  beforeEach(() => {
    sessionStorage.clear();
    beacon = vi.fn(() => true);
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true, writable: true });
  });
  afterEach(() => {
    Object.defineProperty(navigator, 'doNotTrack', { value: null, configurable: true });
    Reflect.deleteProperty(navigator, 'sendBeacon');
  });

  it('beacons one hit per public navigation: text/plain JSON to /public/analytics/hits with the allowed fields only', () => {
    setup();
    go('/doors/pvc-plain');
    const [h] = sent();
    expect(h.url).toBe('/api/v1/public/analytics/hits');
    expect(typeof beacon.mock.calls[0][1]).toBe('string'); // a string body goes out as text/plain: no CORS preflight
    expect(Object.keys(h.body).sort()).toEqual(['device', 'page', 'sessionId', 'source', 'step']);
    expect(h.body).toMatchObject({ page: 'door', step: 'catalog' });
    expect(h.body.sessionId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(['mobile', 'desktop', 'tablet']).toContain(h.body.device);
    expect(h.body.region).toBeUndefined();
  });

  it('the session id lives in sessionStorage: every hit of the visit carries it, a new visit gets a new one', () => {
    setup();
    go('/');
    go('/doors');
    go('/configurator');
    const ids = sent().map((s) => s.body.sessionId);
    expect(new Set(ids).size).toBe(1);
    expect(sessionStorage.getItem('rawaq.sid')).toBe(ids[0]);
    expect(sent().map((s) => s.body.page)).toEqual(['home', 'doors', 'configurator']);
    expect(sent().map((s) => s.body.step)).toEqual(['visit', 'catalog', 'configurator']);
    TestBed.resetTestingModule();
    sessionStorage.clear();
    beacon.mockClear();
    setup();
    go('/');
    expect(sent()[0].body.sessionId).not.toBe(ids[0]);
  });

  it('the source is decided on the first hit and kept for the session (utm_source of the landing URL)', () => {
    window.history.replaceState({}, '', '/?utm_source=tiktok');
    try {
      setup();
      go('/');
      window.history.replaceState({}, '', '/doors');
      go('/doors');
      expect(sent().map((s) => s.body.source)).toEqual(['tiktok', 'tiktok']);
    } finally { window.history.replaceState({}, '', '/'); }
  });

  it('the admin area, other events and a repeated URL send nothing', () => {
    setup();
    go('/admin');
    go('/admin/orders');
    events.next(new NavigationStart(2, '/doors'));
    expect(beacon).not.toHaveBeenCalled();
    go('/doors');
    go('/doors'); // same URL again (e.g. query-only redirect): one hit
    expect(beacon).toHaveBeenCalledTimes(1);
  });

  it('server render (prerender) is a no-op', () => {
    const t = setup('server');
    go('/');
    t.track('quote');
    expect(beacon).not.toHaveBeenCalled();
  });

  it('Do Not Track is honoured on the client too', () => {
    Object.defineProperty(navigator, 'doNotTrack', { value: '1', configurable: true });
    setup();
    go('/');
    expect(beacon).not.toHaveBeenCalled();
  });

  it('a submitted quote is recorded as a `quote` step on the quote page, with the same session', () => {
    const t = setup();
    go('/configurator');
    t.track('quote');
    const [a, b] = sent();
    expect(b.body).toMatchObject({ page: 'quote', step: 'quote' });
    expect(b.body.sessionId).toBe(a.body.sessionId);
  });

  it('start() is idempotent (one subscription)', () => {
    const t = setup();
    t.start();
    go('/');
    expect(beacon).toHaveBeenCalledTimes(1);
  });
});
