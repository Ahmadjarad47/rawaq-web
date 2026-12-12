import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, Injector, PLATFORM_ID, inject, input, signal } from '@angular/core';
import { I18n, Messages } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { PublicReviewApi } from '../../../data/http/reviews.api';
import { SITE_LIMIT_DEFAULT, Testimonial } from '../../../domain/reviews/reviews';
import { FDatePipe } from '../../../shared/pipes/kwd.pipe';
import { TPipe } from '../../../shared/pipes/t.pipe';

const MESSAGES: Messages = {
  ar: { 'tst.eyebrow': 'آراء عملائنا', 'tst.title': 'ماذا قال من ركّب عندنا', 'tst.sub': 'تقييمات حقيقية من عملاء بعد تركيب أبوابهم، تُنشر بموافقتهم.', 'tst.stars': '{n} من 5' },
  en: { 'tst.eyebrow': 'Customer reviews', 'tst.title': 'What our customers say', 'tst.sub': 'Real reviews from customers after their doors were installed, published with their consent.', 'tst.stars': '{n} of 5' },
};

/**
 * "Customer reviews" of the public site (spec 25 section 11): the approved reviews from `GET /public/reviews`, newest first, as quiet cards (the stars, the words, the short name and the city), no auto-moving carousel.
 * There is no average and no count (R14: hiding a review would make them untrue). With no published review, or when the API cannot be reached, nothing is drawn. It reads in the browser only (the static pages
 * are built without it) and not at all in the demo builds, which have no server.
 */
@Component({
  selector: 'app-testimonials',
  imports: [FDatePipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './testimonials.scss',
  template: `
    @if (list().length) {
      <section class="tst" [class.night]="tone() === 'night'" [class.linen]="tone() === 'linen'" aria-labelledby="tst-title">
        <div class="container">
          <header class="head">
            <span class="eyebrow">{{ 'tst.eyebrow' | t }}</span>
            <h2 id="tst-title">{{ 'tst.title' | t }}</h2>
            <p class="sub">{{ 'tst.sub' | t }}</p>
          </header>
          <ul class="cards">
            @for (r of list(); track $index) {
              <li class="card-s">
                <p class="stars" [attr.aria-label]="'tst.stars' | t: { n: r.rating }"><span aria-hidden="true">{{ '★'.repeat(r.rating) }}<i>{{ '★'.repeat(5 - r.rating) }}</i></span></p>
                @if (r.comment) { <blockquote>{{ r.comment }}</blockquote> }
                <footer>
                  <b>{{ r.displayName }}</b>
                  <small class="muted">@if (r.city) { {{ r.city }} · } {{ r.submittedOn | fdate }}</small>
                </footer>
              </li>
            }
          </ul>
        </div>
      </section>
    }`,
})
export class Testimonials {
  /** how many reviews to ask for (1 to 24, the API clamps it) */
  readonly limit = input(SITE_LIMIT_DEFAULT);
  /** the band's material, to sit between its neighbours on the page */
  readonly tone = input<'linen' | 'night'>('linen');
  protected readonly list = signal<Testimonial[]>([]);
  private readonly injector = inject(Injector);

  constructor() {
    inject(I18n).add(MESSAGES);
    if (DATA_MODE === 'http' && isPlatformBrowser(inject(PLATFORM_ID))) void this.load();
  }

  private async load(): Promise<void> {
    try { this.list.set(await this.injector.get(PublicReviewApi).testimonials(this.limit())); } catch { /* no reviews to show: the section stays out */ }
  }
}
