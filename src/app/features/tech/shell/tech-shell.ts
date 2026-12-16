import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, ViewEncapsulation, computed, inject, isDevMode } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationStart, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { I18n } from '../../../core/i18n/i18n.service';
import { Seo } from '../../../core/seo/seo.service';
import { Icon } from '../../../shared/ui/icon';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { TechData } from '../data/tech-data';
import { MESSAGES } from '../tech.i18n';
import { TECH_LOGIN_URL } from '../tech.guard';
import { TechDialog, TechToast } from '../ui/tech-ui';

const MANIFEST = '/manifest-tech.webmanifest';

/**
 * The technician app's own mobile shell (spec 17 section 11): a small header (the app name, the network state, the sync queue), the offline banner, the screen, and a bottom tab bar
 * (my jobs, surveys, profile). No Material, no admin layout. It starts the write queue, links the web manifest and registers the service worker for the `/tech` scope only, so the
 * public site and the admin are not touched. Its stylesheet (not encapsulated, everything under `.tech-app`) carries the few classes the tech screens share.
 */
@Component({
  selector: 'app-tech-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  styleUrl: './tech-shell.scss',
  template: `
    <div class="tech-app" [attr.dir]="i18n.dir()">
      <header class="t-head">
        <a class="t-brand" routerLink="/tech">{{ 'tech.app' | t }}</a>
        <span class="t-grow"></span>
        @if (sync.syncing()) { <span class="t-sync" role="status">{{ 'tech.syncing' | t }}</span> }
        @if (queued() > 0 || problems() > 0) {
          <a class="t-badge" [class.bad]="problems() > 0" routerLink="/tech/profile" [attr.aria-label]="'tech.queue' | t: { n: queued() + problems() }">
            <app-icon name="refresh" [size]="16" />{{ queued() + problems() }}
          </a>
        }
        <span class="t-net" [class.off]="!sync.online()" role="status">
          <app-icon [name]="sync.online() ? 'pulse' : 'cloud-off'" [size]="18" /><small>{{ (sync.online() ? 'tech.online' : 'tech.offline') | t }}</small>
        </span>
      </header>
      @if (!sync.online()) { <div class="t-offline" role="status"><app-icon name="cloud-off" [size]="18" />{{ 'tech.offlineBanner' | t }}</div> }
      <main class="t-main"><router-outlet /></main>
      <nav class="t-tabs" [attr.aria-label]="'tech.app' | t">
        <a routerLink="/tech" [class.on]="agendaOn()"><app-icon name="calendar" [size]="22" /><span>{{ 'tech.tab.agenda' | t }}</span></a>
        <a routerLink="/tech/surveys" routerLinkActive="on"><app-icon name="ruler" [size]="22" /><span>{{ 'tech.tab.surveys' | t }}</span></a>
        <a routerLink="/tech/profile" routerLinkActive="on"><app-icon name="user" [size]="22" /><span>{{ 'tech.tab.profile' | t }}</span>
          @if (problems() > 0) { <i class="dot" aria-hidden="true"></i> }</a>
      </nav>
      @if (toast.message(); as m) { <div class="t-toast" role="status" aria-live="polite">{{ m }}</div> }
      @if (dialog.state(); as d) {
        <div class="t-scrim" (click)="dialog.answer(false)"></div>
        <div class="t-sheet" role="alertdialog" aria-modal="true" [attr.aria-label]="d.text">
          <p>{{ d.text }}</p>
          <div class="t-actions">
            <button type="button" class="t-btn" (click)="dialog.answer(false)">{{ d.no }}</button>
            <button type="button" class="t-btn" [class.danger]="d.danger" [class.primary]="!d.danger" (click)="dialog.answer(true)">{{ d.yes }}</button>
          </div>
        </div>
      }
    </div>`,
})
export default class TechShell {
  protected readonly i18n = inject(I18n);
  protected readonly data = inject(TechData);
  protected readonly sync = this.data.sync;
  protected readonly toast = inject(TechToast);
  protected readonly dialog = inject(TechDialog);
  private readonly router = inject(Router);
  private readonly doc = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly noindex = inject(Seo).noindex();

  protected readonly queued = computed(() => this.sync.pendingCount());
  protected readonly problems = computed(() => this.sync.problems().length);
  private readonly url = toSignal(this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), map((e) => e.urlAfterRedirects)), { initialValue: this.router.url });
  /** my jobs: the agenda, a job and a visit */
  protected readonly agendaOn = computed(() => {
    const u = this.url().split(/[?#]/)[0];
    return u === '/tech' || u.startsWith('/tech/jobs') || u.startsWith('/tech/visits');
  });

  constructor() {
    this.i18n.add(MESSAGES);
    const destroy = inject(DestroyRef);
    this.sync.start(destroy);
    void this.data.loadMe();
    // the access token expired and could not be refreshed: the core refresher sends everybody to the admin sign-in; a technician comes back here instead
    this.router.events.pipe(filter((e): e is NavigationStart => e instanceof NavigationStart), takeUntilDestroyed()).subscribe((e) => {
      if (e.url.startsWith('/admin/login') && this.router.url.startsWith('/tech')) {
        void this.router.navigate([TECH_LOGIN_URL], { queryParams: { returnUrl: this.router.url } });
      }
    });
    if (this.browser) {
      this.linkManifest(destroy);
      this.registerWorker();
    }
  }

  /** the web manifest only while the technician app is open: "add to home screen" installs the app at /tech */
  private linkManifest(destroy: DestroyRef): void {
    const head = this.doc.head;
    if (!head || head.querySelector(`link[rel="manifest"][href="${MANIFEST}"]`)) return;
    const link = this.doc.createElement('link');
    link.rel = 'manifest';
    link.href = MANIFEST;
    head.appendChild(link);
    destroy.onDestroy(() => link.remove());
  }

  /** the Angular service worker for the /tech scope only (production builds); a failure leaves the app working online */
  private registerWorker(): void {
    if (isDevMode() || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/ngsw-worker.js', { scope: '/tech' }).catch(() => undefined);
  }
}
