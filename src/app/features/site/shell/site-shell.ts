import { Logo } from '../../../shared/ui/logo';
import { ChangeDetectionStrategy, Component, ViewEncapsulation, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { I18n } from '../../../core/i18n/i18n.service';
import { Theme } from '../../../core/theme/theme.service';
import { Reveal, ScrollProgress, SmoothScroll } from '../../../shared/motion';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { AI_MESSAGES } from '../../ai/ai.i18n';
import { SEO_MESSAGES } from '../seo/seo.i18n';
import { SITE_MESSAGES } from '../site.i18n';
import { DATA_MODE } from '../../../data/data.config';
import { contactInfo } from '../site.data';
import { SiteIcon } from '../ui/site-icon';

/** Public-site layout: header (nav, language, theme), routed page, footer; on phones the nav becomes a bottom tab bar. Styles are global under `.site`. */
@Component({
  selector: 'app-site-shell',
  imports: [Logo, RouterOutlet, RouterLink, RouterLinkActive, TPipe, SiteIcon, Reveal, ScrollProgress, SmoothScroll],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: './site-shell.html',
  styleUrl: './site-shell.scss',
})
export class SiteShell {
  protected readonly i18n = inject(I18n);
  protected readonly theme = inject(Theme);
  protected readonly contact = computed(contactInfo);
  /** the mock-data demo build only (as the admin shell): the real site never says «نسخة تجريبية» nor links to the staff system */
  protected readonly demo = DATA_MODE !== 'http';
  private readonly router = inject(Router);
  /** the pages a customer reaches from a message (the review page, part 25) have no bottom tab bar: one task, nothing to wander off to */
  protected readonly focus = toSignal(
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd), startWith(null), map(() => /^\/(review|track)\/./.test(this.router.url))),
    { initialValue: false },
  );
  /** `fab`: the raised centre action of the phone tab bar · `tab`: a shorter label for the tab bar */
  protected readonly nav = [
    { path: '/', key: 'site.nav.home', exact: true, icon: 'villa', fab: false },
    { path: '/doors', key: 'site.nav.doors', exact: false, icon: 'door', fab: false },
    { path: '/configurator', key: 'site.nav.configurator', tab: 'site.tab.configurator', exact: false, icon: 'palette', fab: true },
    { path: '/projects', key: 'site.nav.projects', exact: false, icon: 'office', fab: false },
    { path: '/contact', key: 'site.nav.contact', exact: false, icon: 'phone', fab: false },
  ];

  constructor() {
    const i = inject(I18n);
    i.add(SITE_MESSAGES);
    i.add(SEO_MESSAGES);
    i.add(AI_MESSAGES);
  }
}
