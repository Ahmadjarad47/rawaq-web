import { ChangeDetectionStrategy, Component, DOCUMENT, PLATFORM_ID, ViewEncapsulation, effect, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { I18n } from '../../../core/i18n/i18n.service';
import { Theme } from '../../../core/theme/theme.service';
import { Reveal, ScrollProgress, SmoothScroll } from '../../../shared/motion';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { AI_MESSAGES } from '../../ai/ai.i18n';
import { SITE_MESSAGES } from '../site.i18n';
import { CONTACT } from '../site.data';
import { SiteIcon } from '../ui/site-icon';

/** Public-site layout: header (nav, language, theme; a full-screen menu on phones), routed page, footer. Styles are global under `.site`. */
@Component({
  selector: 'app-site-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TPipe, SiteIcon, Reveal, ScrollProgress, SmoothScroll],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: './site-shell.html',
  styleUrl: './site-shell.scss',
  host: { '(document:keydown.escape)': 'closeMenu()' },
})
export class SiteShell {
  protected readonly i18n = inject(I18n);
  protected readonly theme = inject(Theme);
  protected readonly contact = CONTACT;
  protected readonly nav = [
    { path: '/', key: 'site.nav.home', exact: true },
    { path: '/doors', key: 'site.nav.doors', exact: false },
    { path: '/configurator', key: 'site.nav.configurator', exact: false },
    { path: '/projects', key: 'site.nav.projects', exact: false },
    { path: '/contact', key: 'site.nav.contact', exact: false },
  ];

  /** phones only: the full-screen menu */
  protected readonly menuOpen = signal(false);

  constructor() {
    const i = inject(I18n);
    i.add(SITE_MESSAGES);
    i.add(AI_MESSAGES);
    const browser = isPlatformBrowser(inject(PLATFORM_ID));
    const doc = inject(DOCUMENT);

    inject(Router).events.pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed()).subscribe(() => this.closeMenu());
    // the page behind an open menu must not scroll
    effect(() => { if (browser) doc.documentElement.classList.toggle('menu-open', this.menuOpen()); });
  }

  protected toggleMenu(): void { this.menuOpen.update((v) => !v); }
  protected closeMenu(): void { this.menuOpen.set(false); }
}
