import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, PLATFORM_ID, ViewEncapsulation, afterNextRender, effect, inject, signal, viewChild } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { I18n } from '../../../core/i18n/i18n.service';
import { Theme } from '../../../core/theme/theme.service';
import { Reveal, ScrollProgress, SmoothScroll, insetFor } from '../../../shared/motion';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { AI_MESSAGES } from '../../ai/ai.i18n';
import { SITE_MESSAGES } from '../site.i18n';
import { CONTACT } from '../site.data';
import { SiteIcon } from '../ui/site-icon';

/** Public-site layout: header (nav, language, theme), routed page, footer. Styles are global under `.site`. */
@Component({
  selector: 'app-site-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TPipe, SiteIcon, Reveal, ScrollProgress, SmoothScroll],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: './site-shell.html',
  styleUrl: './site-shell.scss',
})
export class SiteShell {
  protected readonly i18n = inject(I18n);
  protected readonly theme = inject(Theme);
  private readonly router = inject(Router);
  protected readonly contact = CONTACT;
  protected readonly nav = [
    { path: '/', key: 'site.nav.home', exact: true, icon: 'villa' },
    { path: '/doors', key: 'site.nav.doors', exact: false, icon: 'door' },
    { path: '/configurator', key: 'site.nav.configurator', exact: false, icon: 'palette' },
    { path: '/projects', key: 'site.nav.projects', exact: false, icon: 'office' },
    { path: '/contact', key: 'site.nav.contact', exact: false, icon: 'phone' },
  ];

  private readonly navEl = viewChild<ElementRef<HTMLElement>>('navEl');
  /** clip-path that exposes the active link's box inside the (full-size) pill element; null = no active link */
  protected readonly indicator = signal<string | null>(null);
  /** slide only on route changes — resize / language / first paint snap into place */
  protected readonly indicatorAnim = signal(false);

  constructor() {
    const i = inject(I18n);
    i.add(SITE_MESSAGES);
    i.add(AI_MESSAGES);
    const destroyRef = inject(DestroyRef);
    const browser = isPlatformBrowser(inject(PLATFORM_ID));

    afterNextRender(() => {
      this.measure(false);
      const nav = this.navEl()?.nativeElement;
      if (nav && typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => this.measure(false));
        ro.observe(nav);
        destroyRef.onDestroy(() => ro.disconnect());
      }
      void document.fonts?.ready.then(() => this.measure(false));
    });
    this.router.events.pipe(filter((e) => browser && e instanceof NavigationEnd), takeUntilDestroyed()).subscribe(() => requestAnimationFrame(() => this.measure(true)));
    effect(() => { i.lang(); if (browser) requestAnimationFrame(() => this.measure(false)); });
  }

  private measure(animate: boolean): void {
    const nav = this.navEl()?.nativeElement;
    const active = nav?.querySelector<HTMLElement>('a.active');
    if (!nav || !active || !nav.offsetWidth) { this.indicatorAnim.set(false); this.indicator.set(null); return; }
    const mobile = getComputedStyle(nav).position === 'fixed';
    this.indicatorAnim.set(animate);
    this.indicator.set(insetFor(
      { left: active.offsetLeft, top: active.offsetTop, width: active.offsetWidth, height: active.offsetHeight },
      { width: nav.offsetWidth, height: nav.offsetHeight }, mobile ? 16 : 99));
  }
}
