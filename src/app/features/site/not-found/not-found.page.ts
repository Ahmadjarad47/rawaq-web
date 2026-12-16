import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { Seo } from '../../../core/seo/seo.service';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { SiteIcon } from '../ui/site-icon';

/**
 * The page for an unknown address (the `**` route of the public site): says what happened and offers the
 * three useful ways on (home, the doors, contact) instead of silently landing on the home page. Never indexed.
 */
@Component({
  selector: 'app-not-found-page',
  imports: [RouterLink, TPipe, SiteIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; }
    .page-head .code { display: block; font: 600 clamp(4rem, 3rem + 5vw, 8rem)/1 var(--fd); color: transparent; -webkit-text-stroke: 1px rgba(242, 237, 228, .35); direction: ltr; }
    .ways { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 1rem; }
    .ways a { display: flex; align-items: center; gap: .8rem; padding: 1.1rem 1.2rem; border: 1px solid var(--line); text-decoration: none; color: inherit; min-block-size: 44px;
      transition: border-color var(--d-fast) var(--ease-out), color var(--d-fast) var(--ease-out); }
    .ways a:hover, .ways a:focus-visible { border-color: var(--brass); color: var(--brass); }
    .ways b { display: block; }
  `,
  template: `
    <section class="page-head night glow">
      <div class="container">
        <span class="code" aria-hidden="true">404</span>
        <h1>{{ 'site.404.title' | t }}</h1>
        <p class="muted">{{ 'site.404.sub' | t }}</p>
      </div>
    </section>
    <section class="sec linen">
      <div class="container">
        <ul class="ways">
          <li><a routerLink="/"><app-sicon name="villa" /><b>{{ 'site.nav.home' | t }}</b></a></li>
          <li><a routerLink="/doors"><app-sicon name="door" /><b>{{ 'site.cta.browse' | t }}</b></a></li>
          <li><a routerLink="/contact"><app-sicon name="phone" /><b>{{ 'site.nav.contact' | t }}</b></a></li>
        </ul>
      </div>
    </section>`,
})
export default class NotFoundPage {
  private readonly i18n = inject(I18n);
  private readonly seo = inject(Seo);
  constructor() {
    effect(() => { this.seo.noindex(this.i18n.t('site.404.title')); });
  }
}
