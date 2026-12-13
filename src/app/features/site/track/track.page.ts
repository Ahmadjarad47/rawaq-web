import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, effect, inject, input, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { Seo } from '../../../core/seo/seo.service';
import { DATA_MODE } from '../../../data/data.config';
import { ApiError } from '../../../data/http/api-client';
import { PublicTrackingApi } from '../../../data/http/tracking.api';
import { PublicTracking, TrackingLine, trackingEta, whatsappLink } from '../../../domain/tracking/tracking';
import { FDatePipe, KwdPipe } from '../../../shared/pipes/kwd.pipe';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { SnapshotAdapter } from '../../ai/snapshot.adapter';
import { SiteIcon } from '../ui/site-icon';
import { TRACK_PAGE_MESSAGES } from './track.i18n';

type Load = 'loading' | 'ok' | 'notfound' | 'error' | 'unavailable';
/** live refresh: re-read the page this often while it is on screen (the API answers 304 when nothing moved) */
const REFRESH_MS = 60_000;

/**
 * `/track/:token` (spec 27): the page a customer opens from the tracking message or the lookup, with no sign-in. The order number and first name, the expected delivery day (the part 12 engine, never before
 * the promised day), the dated timeline, the next visit (day, half-day, team), the doors, the payment state and what is left to pay (when the office shows it), after the installation the door pages and the
 * review, and the company phone and WhatsApp. Phone first, never indexed, refreshed every minute while visible. Nothing private is shown.
 */
@Component({
  selector: 'app-track-page',
  imports: [TPipe, FDatePipe, KwdPipe, SiteIcon, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './track.page.html',
  styleUrl: './track.page.scss',
})
export default class TrackPage {
  protected readonly i18n = inject(I18n);
  private readonly api = DATA_MODE === 'http' ? inject(PublicTrackingApi) : null;
  private readonly snapshot = DATA_MODE === 'http' ? inject(SnapshotAdapter) : null;
  private readonly seo = inject(Seo);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  /** route param :token */
  readonly token = input<string>();

  protected readonly state = signal<Load>('loading');
  protected readonly page = signal<PublicTracking | null>(null);
  /** set when a refresh brought a change (announced politely) */
  protected readonly updated = signal(false);
  protected readonly eta = computed(() => {
    const p = this.page();
    if (!p || !this.snapshot?.ready()) return null;
    return trackingEta(p, this.snapshot.snapshot());
  });
  protected readonly company = computed(() => { const p = this.page(); return p ? this.i18n.pick(p.company.nameAr, p.company.nameEn) : ''; });
  protected readonly tel = computed(() => 'tel:' + (this.page()?.contact.phone ?? '').replaceAll(' ', ''));
  protected readonly wa = computed(() => whatsappLink(this.page()?.contact.whatsapp ?? ''));
  /** the day the order reached its current step (delivered / installed headline) */
  protected readonly lastDate = computed(() => { const p = this.page(); return p ? [...p.timeline].reverse().find((s) => s.on && s.status !== 'upcoming')?.on ?? null : null; });

  constructor() {
    this.i18n.add(TRACK_PAGE_MESSAGES);
    effect(() => { this.seo.noindex(this.i18n.t('tp.title')); });
    effect(() => { const t = this.token(); if (t) void this.load(t); });
    if (this.browser && this.api) {
      void this.snapshot?.load();
      const onShow = () => { if (document.visibilityState === 'visible') void this.refresh(); };
      const tick = setInterval(onShow, REFRESH_MS);
      document.addEventListener('visibilitychange', onShow);
      inject(DestroyRef).onDestroy(() => { clearInterval(tick); document.removeEventListener('visibilitychange', onShow); });
    }
  }

  protected async load(token = this.token() ?? ''): Promise<void> {
    if (!this.api) { this.state.set('unavailable'); return; }
    this.state.set('loading');
    try { this.page.set(await this.api.page(token)); this.state.set('ok'); } catch (e) {
      this.state.set(ApiError.from(e).status === 404 ? 'notfound' : 'error');
    }
  }

  /** the live refresh: a quiet re-read; a change is announced, a failure keeps what is on screen */
  private async refresh(): Promise<void> {
    const token = this.token();
    if (!this.api || !token || this.state() !== 'ok') return;
    try {
      const next = await this.api.page(token);
      if (JSON.stringify(next) !== JSON.stringify(this.page())) { this.page.set(next); this.updated.set(true); }
    } catch (e) { if (ApiError.from(e).status === 404) this.state.set('notfound'); }
  }

  protected lineName(l: TrackingLine): string { return this.i18n.pick(l.nameAr, l.nameEn); }
  protected colorName(code: string | null): string {
    if (!code) return '';
    const key = 'color.' + code;
    const t = this.i18n.t(key);
    return t === key ? code : t;
  }
  protected teamName(name: string, en: string | null): string { return this.i18n.pick(name, en || name); }
}
