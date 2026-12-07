import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { EnvironmentProviders, Injectable, PLATFORM_ID, inject, makeEnvironmentProviders, provideAppInitializer } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Device, FunnelStep, PageKey, Source } from '../../domain/analytics/analytics';
import { ApiClient } from '../http/api-client';

/** what the beacon carries (docs/modules/10-analytics.md R2): no region (the API does no geo-IP), no timestamp (server time), nothing that identifies a person */
export interface HitBody { sessionId: string; page: PageKey; source: Source; device: Device; step: FunnelStep }

const SID_KEY = 'rawaq.sid';
const SRC_KEY = 'rawaq.src';

/** 22 random base64url characters (16 bytes); the API wants 16..64 of `[A-Za-z0-9_-]` */
export function newSessionId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** route → PAGES key; `null` for the admin area and for routes that are not public pages (nothing is tracked there) */
export function pageOf(url: string): PageKey | null {
  const path = url.split(/[?#]/)[0].replace(/^\/+|\/+$/g, '');
  if (path === '') return 'home';
  const [first, second] = path.split('/');
  switch (first) {
    case 'doors': return second ? 'door' : 'doors';
    case 'configurator': return 'configurator';
    case 'projects': return 'projects';
    case 'about': return 'about';
    case 'contact': return 'contact';
    case 'quote': return 'quote';
    default: return null;
  }
}

/** funnel step of a page (the same pairing the simulator uses) */
export const stepOf = (page: PageKey): FunnelStep =>
  page === 'doors' || page === 'door' ? 'catalog' : page === 'configurator' ? 'configurator' : page === 'quote' ? 'quote' : 'visit';

const UTM: Record<string, Source> = {
  google: 'google', adwords: 'google', instagram: 'instagram', ig: 'instagram', whatsapp: 'whatsapp', wa: 'whatsapp', tiktok: 'tiktok', direct: 'direct',
};
const HOSTS: [RegExp, Source][] = [
  [/(^|\.)google\./, 'google'], [/(^|\.)instagram\.com$/, 'instagram'], [/(^|\.)(whatsapp\.com|wa\.me)$/, 'whatsapp'], [/(^|\.)tiktok\.com$/, 'tiktok'],
];

/** acquisition source: `utm_source` first, then the referrer's host; no referrer (or our own site) = direct, any other site = referral */
export function sourceOf(search: string, referrer: string, ownHost: string): Source {
  const utm = new URLSearchParams(search).get('utm_source')?.trim().toLowerCase();
  if (utm) return UTM[utm] ?? 'referral';
  if (!referrer) return 'direct';
  let host: string;
  try { host = new URL(referrer).hostname.toLowerCase(); } catch { return 'direct'; }
  if (!host || host === ownHost.toLowerCase()) return 'direct';
  return HOSTS.find(([re]) => re.test(host))?.[1] ?? 'referral';
}

/** device class from the user agent, falling back to the viewport width (the raw user agent is never sent) */
export function deviceOf(width: number, ua: string): Device {
  if (/ipad|tablet|android(?!.*mobile)/i.test(ua)) return 'tablet';
  if (/mobi|iphone|ipod|android/i.test(ua)) return 'mobile';
  return width < 768 ? 'mobile' : 'desktop';
}

/** Do Not Track / Global Privacy Control: honoured here too (the API also drops such hits with a 204) */
export function privacyOptOut(nav: { doNotTrack?: string | null; globalPrivacyControl?: boolean } | undefined, win?: { doNotTrack?: string | null }): boolean {
  return nav?.doNotTrack === '1' || nav?.doNotTrack === 'yes' || win?.doNotTrack === '1' || nav?.globalPrivacyControl === true;
}

/**
 * Public-site page-view tracker. Browser only, never in the admin area (the router's `/admin/**` is not a tracked page), a no-op when the visitor sends DNT/GPC.
 * One `navigator.sendBeacon` (text/plain JSON, no preflight) per navigation to `POST /api/v1/public/analytics/hits`; `track('quote')` records the quote submission.
 */
@Injectable({ providedIn: 'root' })
export class SiteTracker {
  private readonly router = inject(Router);
  private readonly doc = inject(DOCUMENT);
  private readonly api = inject(ApiClient);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private started = false;
  private lastUrl = '';

  start(): void {
    if (!this.browser || this.started) return;
    this.started = true;
    this.router.events.subscribe((e) => {
      if (!(e instanceof NavigationEnd)) return;
      const url = e.urlAfterRedirects || e.url;
      if (url === this.lastUrl) return;
      this.lastUrl = url;
      const page = pageOf(url);
      if (page) this.send(page, stepOf(page));
    });
  }

  /** an explicit funnel event, e.g. the quote request was submitted (`page: 'quote'`) */
  track(step: FunnelStep, page: PageKey = step === 'quote' ? 'quote' : 'home'): void {
    if (!this.browser) return;
    this.send(page, step);
  }

  private send(page: PageKey, step: FunnelStep): void {
    try {
      const win = this.doc.defaultView;
      if (!win || privacyOptOut(win.navigator as { doNotTrack?: string | null; globalPrivacyControl?: boolean }, win as { doNotTrack?: string | null })) return;
      const body: HitBody = { sessionId: this.sessionId(win), page, source: this.source(win), device: deviceOf(win.innerWidth, win.navigator.userAgent), step };
      const url = this.api.url('/public/analytics/hits');
      const text = JSON.stringify(body);
      if (typeof win.navigator.sendBeacon === 'function') { win.navigator.sendBeacon(url, text); return; }
      void win.fetch(url, { method: 'POST', body: text, headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, keepalive: true, credentials: 'omit' }).catch(() => undefined);
    } catch { /* analytics must never break the page */ }
  }

  private sessionId(win: Window): string {
    try {
      const have = win.sessionStorage.getItem(SID_KEY);
      if (have) return have;
      const id = newSessionId();
      win.sessionStorage.setItem(SID_KEY, id);
      return id;
    } catch { return (this.memorySid ??= newSessionId()); }
  }
  private memorySid?: string;

  /** computed on the first hit of the session (the landing referrer / utm) and kept for the rest of it */
  private source(win: Window): Source {
    try {
      const have = win.sessionStorage.getItem(SRC_KEY) as Source | null;
      if (have) return have;
      const s = sourceOf(win.location.search, this.doc.referrer, win.location.hostname);
      win.sessionStorage.setItem(SRC_KEY, s);
      return s;
    } catch { return 'direct'; }
  }
}

/** starts the tracker with the app (http mode only: the demo/share builds have no API to beacon to) */
export function provideSiteTracker(): EnvironmentProviders {
  return makeEnvironmentProviders([provideAppInitializer(() => inject(SiteTracker).start())]);
}
